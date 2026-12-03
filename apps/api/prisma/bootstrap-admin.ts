import { PrismaClient } from '@forum/shared/prisma';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    throw new Error('Provide the email of an existing active user to promote.');
  }

  const admin = await prisma.$transaction(
    async (tx) => {
      const activeAdmins = await tx.user.count({
        where: { role: 'ADMIN', isActive: true },
      });
      if (activeAdmins > 0) {
        throw new Error('An active administrator already exists; refusing bootstrap.');
      }

      const user = await tx.user.findUnique({
        where: { email },
        select: { id: true, username: true, isActive: true },
      });
      if (!user || !user.isActive) {
        throw new Error('No active account exists for the supplied email.');
      }

      return tx.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN' },
        select: { username: true },
      });
    },
    { isolationLevel: 'Serializable' },
  );

  console.log(`Granted ADMIN role to @${admin.username}.`);
}

main()
  .catch((error: unknown) => {
    console.error(
      `Admin bootstrap failed: ${error instanceof Error ? error.message : 'Unexpected error'}`,
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
