import { expect, test } from '@playwright/test';

const apiUrl = process.env.E2E_API_URL ?? 'http://localhost:4401';

test('real registration, forum, search, notifications, chat, and moderation access', async ({ page, playwright }) => {
  test.setTimeout(120_000);
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const username = `e2e${suffix}`.slice(0, 24);
  const email = `e2e-${suffix}@example.test`;
  const password = `E2eTest!${suffix}`;
  const title = `E2E discussion ${suffix}`;
  const secondUsername = `e2x${suffix}`.slice(0, 24);
  const api = await playwright.request.newContext({ baseURL: apiUrl });

  try {
    const secondary = await api.post('/api/auth/register', {
      data: {
        email: `e2x-${suffix}@example.test`,
        username: secondUsername,
        displayName: `E2E peer ${suffix}`,
        password,
      },
    });
    expect(secondary.status()).toBe(201);
    const secondarySession = await secondary.json() as { accessToken: string };

    await page.goto('/register');
    await page.getByLabel('Display name').fill(`E2E member ${suffix}`);
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/feed$/);

    await page.evaluate(() => window.sessionStorage.clear());
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/feed$/);

    await page.goto('/posts/new');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Your post').fill(
      `**Safe formatting**\n\n<script>window.__markdownXss = true</script>\n\n[unsafe](javascript:alert(1))`,
    );
    await page.getByRole('button', { name: 'Publish discussion' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.locator('strong').filter({ hasText: 'Safe formatting' })).toBeVisible();
    await expect(page.locator('article script')).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __markdownXss?: boolean }).__markdownXss)).toBeUndefined();
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);

    const postUrl = page.url();
    const postId = postUrl.split('/').pop();
    expect(postId).toBeTruthy();
    const comment = await api.post(`/api/posts/${postId}/comments`, {
      headers: { authorization: `Bearer ${secondarySession.accessToken}` },
      data: { body: `E2E reply ${suffix}` },
    });
    expect(comment.status()).toBe(201);
    await page.reload();
    await expect(page.getByText(`E2E reply ${suffix}`)).toBeVisible();

    await page.getByRole('button', { name: /Votes/ }).click();
    await page.getByRole('button', { name: '♧ Save' }).click();
    await page.goto('/bookmarks');
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    await page.goto('/search');
    await page.getByPlaceholder('Search posts by title or content').fill(title);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    const updatedTitle = `${title} updated`;
    await page.goto(postUrl);
    await page.getByRole('link', { name: 'Edit post' }).click();
    await page.getByLabel('Title').fill(updatedTitle);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();
    await page.goto('/search');
    await page.getByPlaceholder('Search posts by title or content').fill(updatedTitle);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();

    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
    await expect(page.getByText(/unread/)).toBeVisible();

    await page.goto('/chat');
    await expect(page.getByText('● Connected')).toBeVisible({ timeout: 15_000 });
    const channel = page.locator('aside button').filter({ hasText: '#' }).first();
    await expect(channel).toBeVisible();
    await channel.click();
    const publicMessage = `E2E public message ${suffix}`;
    await page.getByPlaceholder('Write a message…').fill(publicMessage);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText(publicMessage)).toBeVisible();
    await page.reload();
    await expect(page.getByText(publicMessage)).toBeVisible();
    await page.waitForTimeout(500);

    await page.getByPlaceholder('Username').fill(secondUsername);
    await page.getByRole('button', { name: 'Start direct message' }).click();
    await expect(page.getByText('◉ Direct message')).toBeVisible();
    const directMessage = `E2E direct message ${suffix}`;
    await page.getByPlaceholder('Write a message…').fill(directMessage);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText(directMessage)).toBeVisible();
    await page.reload();
    await page.locator('aside button').filter({ hasText: 'Direct message' }).last().click();
    await expect(page.getByText(directMessage)).toBeVisible();

    const memberApi = await playwright.request.newContext({ baseURL: apiUrl });
    try {
      const login = await memberApi.post('/api/auth/login', { data: { email, password } });
      expect(login.status()).toBe(201);
      const memberSession = await login.json() as { accessToken: string };
      const moderation = await memberApi.get('/api/moderation/flags', {
        headers: { authorization: `Bearer ${memberSession.accessToken}` },
      });
      expect(moderation.status()).toBe(403);
    } finally {
      await memberApi.dispose();
    }

    await page.goto('/moderation');
    await expect(page.getByText('Moderator permissions are required')).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.goto(postUrl);
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/feed$/);
    await page.goto('/search');
    await page.getByPlaceholder('Search posts by title or content').fill(updatedTitle);
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('heading', { name: updatedTitle })).toHaveCount(0);
  } finally {
    await api.dispose();
  }
});
