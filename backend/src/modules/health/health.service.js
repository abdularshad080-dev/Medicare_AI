import { prisma } from '../../lib/prisma.js';

export async function checkDatabase() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    console.error('Database check failed:', error.message);
    return false;
  }
}
