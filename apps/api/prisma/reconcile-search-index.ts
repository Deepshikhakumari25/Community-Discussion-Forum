import { PrismaService } from '../src/prisma.service';
import { SearchIndexService } from '../src/search/search-index.service';

async function main() {
  const prisma = new PrismaService();
  const search = new SearchIndexService(prisma);
  try {
    await prisma.$connect();
    const result = await search.reconcile();
    const sample = await prisma.post.findFirst({
      where: { deletedAt: null },
      select: { id: true, title: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!sample) {
      console.log(`Search reconciliation complete: indexed=${result.indexed}, removed=${result.removed}, sampleMatch=not-available`);
      return;
    }
    const matches = await search.search(sample.title, 1);
    if (!matches) throw new Error('Meilisearch returned no result for an existing post title');
    const matched = matches.ids.includes(sample.id);
    console.log(`Search reconciliation complete: indexed=${result.indexed}, removed=${result.removed}, sampleMatch=${matched}`);
    if (!matched) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Meilisearch reconciliation failed.');
  console.error(error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
