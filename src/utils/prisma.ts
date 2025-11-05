import { PrismaClient } from '@prisma/client';
import { env } from '../config.js';
import { logger } from './logger.js';

export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error']
});

prisma.$on('error', (e) => {
  logger.error({ err: e }, 'Database error');
});
