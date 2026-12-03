import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { startBackgroundQueueMonitor, stopBackgroundQueueMonitor } from './jobs/queueMonitorJob.js';
import { socketHub } from './sockets/socketHub.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);

socketHub.init(server);

server.listen(env.BACKEND_PORT, () => {
  logger.info(`QueueLess AI backend listening on http://localhost:${env.BACKEND_PORT}`, {
    demoMode: env.DEMO_MODE,
    llmProvider: env.LLM_PROVIDER,
    timezone: env.DEFAULT_TIMEZONE
  });
  startBackgroundQueueMonitor();
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  stopBackgroundQueueMonitor();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
