import { UserRole } from '@prisma/client';
import { getProviderAdapter } from '../../providers/providerAdapterFactory.js';
import { computeEstimatedWaitMinutes } from '../../providers/demoProviderAdapter.js';
import { queueService } from '../../services/queueService.js';

export class QueueMonitoringAgent {
  readonly name = 'QueueMonitoringAgent';

  async getProviderQueueStatus(providerId: string, serviceId?: string) {
    const adapter = getProviderAdapter();
    return adapter.getQueueStatus(providerId, serviceId);
  }

  estimateWait(params: {
    customersAhead: number;
    activeCounters: number;
    averageServiceMinutes: number;
    delayMinutes?: number;
  }) {
    const res = computeEstimatedWaitMinutes(params);
    return {
      ...res,
      estimatedAt: new Date().toISOString(),
      isEstimate: true as const
    };
  }

  async monitorAppointment(appointmentId: string, userId: string, role: UserRole) {
    return queueService.getQueueByAppointment(appointmentId, userId, role);
  }

  async runMonitoringCycle() {
    return queueService.monitorActiveQueuesAndReminders();
  }
}

export const queueMonitoringAgent = new QueueMonitoringAgent();
