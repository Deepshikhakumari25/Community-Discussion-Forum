import { validate } from 'class-validator';
import { ResolveFlagDto } from '../src/moderation/dto/flag.dto';

describe('ResolveFlagDto', () => {
  it.each(['APPROVED', 'REJECTED'])('accepts a moderator decision: %s', async (status) => {
    const input = Object.assign(new ResolveFlagDto(), { status });
    await expect(validate(input)).resolves.toHaveLength(0);
  });

  it('rejects leaving a report pending as a resolution decision', async () => {
    const input = Object.assign(new ResolveFlagDto(), { status: 'PENDING' });
    const errors = await validate(input);
    expect(errors.map(({ property }) => property)).toContain('status');
  });
});
