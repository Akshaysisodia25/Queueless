import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bookingAgent } from '../src/agents/booking/bookingAgent.js';
import { approvalService } from '../src/services/approvalService.js';
import { DemoProviderAdapter } from '../src/providers/demoProviderAdapter.js';
import { resetTestDb, testPrisma } from './setup.js';

describe('Booking Agent, Concurrency, Idempotency & Approvals', () => {
  let aaravId: string;
  let providerId: string;
  let serviceId: string;
  let slotId: string;

  beforeAll(async () => {
    await resetTestDb();
    const user = await testPrisma.user.findUniqueOrThrow({
      where: { email: 'aarav@queueless.demo' }
    });
    aaravId = user.id;

    const provider = await testPrisma.provider.findFirstOrThrow({
      where: { name: { contains: 'Bengaluru Skin & Dermatology Centre' } },
      include: { services: true }
    });
    providerId = provider.id;
    serviceId = provider.services[0].id;
    const slot = await testPrisma.appointmentSlot.findFirstOrThrow({
      where: { providerId, serviceId, status: 'AVAILABLE', startTime: { gt: new Date() } },
      orderBy: { startTime: 'asc' }
    });
    slotId = slot.id;
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('9. Rejects booking without valid user confirmation approval', async () => {
    await expect(
      bookingAgent.executeBooking({
        userId: aaravId,
        providerId,
        serviceId,
        slotId,
        approvalRequestId: ''
      })
    ).rejects.toThrow(/Explicit user approvalRequestId is required/);
  });

  it('12. Rejects expired approval request', async () => {
    const expiredApproval = await approvalService.createApprovalRequest({
      userId: aaravId,
      providerId,
      slotId,
      actionType: 'BOOK_APPOINTMENT',
      actionParameters: { providerId, serviceId, slotId },
      summary: 'Expired booking test',
      ttlMinutes: -5
    });

    await expect(approvalService.approveAndExecute(expiredApproval.id, aaravId)).rejects.toThrow(
      /expired/i
    );
  });

  it('8 & 11. Executes booking after valid confirmation and prevents duplicate retry booking', async () => {
    const approval = await bookingAgent.requestConfirmation({
      userId: aaravId,
      providerId,
      serviceId,
      slotId
    });

    const approvedOutcome = await approvalService.approveAndExecute(approval.id, aaravId);
    const result = approvedOutcome.result as any;
    expect(result.bookingReference).toMatch(/^QL-/);
    expect(result.tokenNumber).toBeTruthy();

    // Retrying same approval must be rejected
    await expect(approvalService.approveAndExecute(approval.id, aaravId)).rejects.toThrow(
      /already been used/i
    );

    // Retrying adapter with same idempotencyKey returns existing booking without creating a second record
    const adapter = new DemoProviderAdapter();
    const retry = await adapter.bookSlot({
      userId: aaravId,
      providerId,
      serviceId,
      slotId,
      idempotencyKey: `approval-${approval.id}`
    });
    expect(retry.alreadyExisted).toBe(true);
    expect(retry.appointmentId).toBe(result.appointmentId);
  });

  it('10. Prevents double booking under concurrent attempts for a capacity-1 slot', async () => {
    const singleSlot = await testPrisma.appointmentSlot.create({
      data: {
        providerId,
        serviceId,
        startTime: new Date(Date.now() + 5 * 60 * 60 * 1000),
        endTime: new Date(Date.now() + 5.5 * 60 * 60 * 1000),
        capacity: 1,
        bookedCount: 0,
        status: 'AVAILABLE'
      }
    });

    const user2 = await testPrisma.user.create({
      data: {
        name: 'Concurrent User',
        email: 'concurrent@queueless.demo',
        passwordHash: 'hash'
      }
    });

    const adapter = new DemoProviderAdapter();
    const results = await Promise.allSettled([
      adapter.bookSlot({
        userId: aaravId,
        providerId,
        serviceId,
        slotId: singleSlot.id,
        idempotencyKey: `conc-1-${Date.now()}`
      }),
      adapter.bookSlot({
        userId: user2.id,
        providerId,
        serviceId,
        slotId: singleSlot.id,
        idempotencyKey: `conc-2-${Date.now()}`
      })
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});
