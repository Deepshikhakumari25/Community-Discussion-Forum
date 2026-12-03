import { PrismaClient, RoomType } from '@forum/shared/prisma';

const prisma = new PrismaClient();

async function main() {
  const categories = [
    { name: 'General', slug: 'general', description: 'Community-wide discussions' },
    { name: 'Technology', slug: 'technology', description: 'Software, hardware, and the web' },
    { name: 'Ideas', slug: 'ideas', description: 'Share ideas and get feedback' },
  ];

  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name, description: category.description },
      create: category,
    });
  }

  await prisma.room.upsert({
    where: { slug: 'general-chat' },
    update: {},
    create: {
      name: 'General chat',
      slug: 'general-chat',
      type: RoomType.CHANNEL,
      isPrivate: false,
    },
  });
}

main()
  .catch((error: unknown) => {
    console.error('Database seed failed', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
