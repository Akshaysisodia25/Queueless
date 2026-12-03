import { PrismaClient } from '@prisma/client';
import { seedDemoDatabase } from './seed-data.js';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding QueueLess AI Bengaluru demo database...');
  const result = await seedDemoDatabase(prisma);
  console.log('Seed completed:', result);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
