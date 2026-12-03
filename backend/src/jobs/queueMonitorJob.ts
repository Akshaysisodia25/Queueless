import { env } from '../config/env.js';
import { notificationService } from '../services/notificationService.js';
import { queueService } from '../services/queueService.js';
import { logger } from '../utils/logger.js';

let intervalHandle: NodeJS.Timeout | null = null;
let isRunningCycle = false;

export async function runSingleMonitoringTick() {
  if (isRunningCycle) return null;
  isRunningCycle = true;
  try {
    const queueRes = await queueService.monitorActiveQueuesAndReminders();
    const notifRes = await notificationService.processPendingNotifications(30);
    return { queueRes, notificationsProcessed: notifRes.length };
  } catch (err) {
    logger.error('Background queue monitor tick failed', {
      error: err instanceof Error ? err.message : String(err)
    });
    return null;
  } finally {
    isRunningCycle = false;
  }
}

export function startBackgroundQueueMonitor() {
  if (!env.ENABLE_INTERNAL_SCHEDULER || env.NODE_ENV === 'test') {
    logger.info('Internal queue monitor scheduler disabled (using external n8n or test mode)');
    return;
  }
  if (intervalHandle) return;

  logger.info('Starting background queue monitor job', {
    intervalMs: env.QUEUE_MONITOR_INTERVAL_MS
  });

  intervalHandle = setInterval(() => {
    void runSingleMonitoringTick();
  }, env.QUEUE_MONITOR_INTERVAL_MS);
  intervalHandle.unref();
}

export function stopBackgroundQueueMonitor() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
