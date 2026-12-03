import { PrismaClient } from '@prisma/client';
import { seedDemoDatabase } from './seed-data.js';

const prisma = new PrismaClient();

async function main() {
  console.log('Resetting QueueLess AI demo environment to clean baseline...');
  const result = await seedDemoDatabase(prisma);
  console.log('Demo reset completed:', result);
}

main()
  .catch((err) => {
    console.error('Demo reset failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
