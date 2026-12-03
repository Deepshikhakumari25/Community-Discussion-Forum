import { Prisma, PrismaClient } from '@forum/shared/prisma';

export function localDateKey(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function processDailyDigest(
  prisma: PrismaClient,
  now = new Date(),
  timeZone = process.env.DAILY_DIGEST_TIMEZONE ?? 'UTC',
) {
  const digestDate = localDateKey(now, timeZone);
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true },
  });
  let notificationsCreated = 0;

  for (const { id: userId } of users) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        await tx.dailyDigest.create({ data: { userId, digestDate } });
        const unreadCount = await tx.notification.count({
          where: {
            recipientId: userId,
            readAt: null,
            createdAt: { gte: cutoff },
            type: { not: 'SYSTEM' },
          },
        });
        if (unreadCount === 0) return false;

        await tx.notification.create({
          data: {
            recipientId: userId,
            type: 'SYSTEM',
            title: 'Your daily community digest',
            body: `You have ${unreadCount} unread community notification${unreadCount === 1 ? '' : 's'} from the last day.`,
            link: '/notifications',
          },
        });
        return true;
      });
      if (created) notificationsCreated += 1;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        continue;
      }
      throw error;
    }
  }

  return { digestDate, usersProcessed: users.length, notificationsCreated };
}
