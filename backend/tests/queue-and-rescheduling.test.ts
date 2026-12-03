import http from 'http';
import { io as ioClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { computeEstimatedWaitMinutes } from '../src/providers/demoProviderAdapter.js';
import { DemoProviderAdapter } from '../src/providers/demoProviderAdapter.js';
import { notificationService } from '../src/services/notificationService.js';
import { queueService } from '../src/services/queueService.js';
import { reschedulingService } from '../src/services/reschedulingService.js';
import { socketHub } from '../src/sockets/socketHub.js';
import { resetTestDb, testPrisma } from './setup.js';

describe('Queue Monitoring, Real-Time Updates, Notifications & Safe Rescheduling', () => {
  const app = createApp();
  let server: http.Server;
  let port: number;
  let aaravToken: string;
  let aaravId: string;
  let adminId: string;

  beforeAll(async () => {
    await resetTestDb();
    server = http.createServer(app);
    socketHub.init(server);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 4998;
        resolve();
      });
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'aarav@queueless.demo',
      password: 'DemoUser@123'
    });
    aaravToken = loginRes.body.data.accessToken;
    aaravId = loginRes.body.data.user.id;

    const admin = await testPrisma.user.findUniqueOrThrow({
      where: { email: 'admin.clinic@queueless.demo' }
    });
    adminId = admin.id;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await testPrisma.$disconnect();
  });

  it('14 & 15. Computes explainable wait time and handles zero active counters safely', () => {
    const normal = computeEstimatedWaitMinutes({
      customersAhead: 5,
      activeCounters: 2,
      averageServiceMinutes: 15,
      delayMinutes: 10
    });
    // ceil(5/2) * 15 + 10 = 3*15 + 10 = 55
    expect(normal.estimatedWaitMinutes).toBe(55);

    const zeroCounters = computeEstimatedWaitMinutes({
      customersAhead: 5,
      activeCounters: 0,
      averageServiceMinutes: 15
    });
    expect(zeroCounters.estimatedWaitMinutes).toBeNull();
    expect(zeroCounters.note.toLowerCase()).toContain('unavailable');
  });

  it('18. Deduplicates identical notifications by deduplicationKey', async () => {
    const first = await notificationService.createAndDispatch({
      userId: aaravId,
      channel: 'IN_APP',
      title: 'Deduplicated Test',
      content: 'First delivery',
      deduplicationKey: 'dedup-key-test-1'
    });
    const second = await notificationService.createAndDispatch({
      userId: aaravId,
      channel: 'IN_APP',
      title: 'Deduplicated Test',
      content: 'Duplicate delivery',
      deduplicationKey: 'dedup-key-test-1'
    });

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
  });

  it('16, 17, 19 & 21. Real-time queue update, delay detection, alternative discovery, and confirmation request when auto-reschedule is disabled', async () => {
    // Book at Jayanagar Care & Skin Hospital (which has higher wait: 1 counter, 5 waiting)
    const jayanagar = await testPrisma.provider.findFirstOrThrow({
      where: { name: { contains: 'Jayanagar Care' } },
      include: { services: true, queues: true }
    });
    const svc = jayanagar.services[0];
    const queue = jayanagar.queues.find((q) => q.serviceId === svc.id)!;
    const slot = await testPrisma.appointmentSlot.findFirstOrThrow({
      where: { providerId: jayanagar.id, serviceId: svc.id, status: 'AVAILABLE' }
    });

    const adapter = new DemoProviderAdapter();
    const booking = await adapter.bookSlot({
      userId: aaravId,
      providerId: jayanagar.id,
      serviceId: svc.id,
      slotId: slot.id,
      idempotencyKey: `delay-test-${Date.now()}`
    });

    // Connect Socket.IO client & listen for queue.updated
    const socket = ioClient(`http://localhost:${port}`, {
      auth: { token: aaravToken },
      transports: ['websocket']
    });
    await new Promise<void>((resolve) => socket.on('connect', () => resolve()));

    const queueEventPromise = new Promise<any>((resolve) => {
      socket.on('queue.updated', (data) => {
        if (data.appointmentId === booking.appointmentId) resolve(data);
      });
    });

    // Trigger delay simulation as Provider Admin
    const simResult = await queueService.simulateDelay(
      queue.id,
      adminId,
      'PROVIDER_ADMIN',
      30,
      'Emergency dermatology case'
    );

    const emittedQueueUpdate = await queueEventPromise;
    expect(emittedQueueUpdate.delayMinutes).toBeGreaterThanOrEqual(30);
    socket.disconnect();

    expect(simResult.delayActions.some((a) => a.action === 'APPROVAL_REQUESTED')).toBe(true);

    // Check alternative discovery
    const alts = await reschedulingService.findAlternativeSlots({
      appointmentId: booking.appointmentId,
      userId: aaravId
    });
    expect(alts.alternatives.length).toBeGreaterThan(0);
    expect(alts.alternatives[0].waitSavingsMinutes).toBeGreaterThan(15);

    // Verify Rescheduling outside approved constraints (sameProviderOnly = true) blocks cross-provider auto-reschedule
    const constraintCheck = reschedulingService.evaluateAutoRescheduleConstraints({
      userPref: {
        autoRescheduleEnabled: true,
        reschedulingConstraints: { sameProviderOnly: true, maxDistanceKm: 20, minWaitImprovementMinutes: 10 },
        timezone: 'Asia/Kolkata'
      },
      currentProviderId: jayanagar.id,
      currentSlotStart: slot.startTime,
      candidate: alts.alternatives.find((a) => !a.isSameProvider)!
    });
    expect(constraintCheck.allowed).toBe(false);
  });

  it('20. Executes authorized automatic rescheduling within strict user constraints', async () => {
    await testPrisma.userPreference.update({
      where: { userId: aaravId },
      data: {
        autoRescheduleEnabled: true,
        reschedulingConstraints: {
          maxDistanceKm: 25,
          sameProviderOnly: false,
          minWaitImprovementMinutes: 15,
          preferredTimeWindow: 'any'
        }
      }
    });

    const koramangala = await testPrisma.provider.findFirstOrThrow({
      where: { name: { contains: 'Koramangala Multi-Specialty' } },
      include: { services: true, queues: true }
    });
    const dermSvc = koramangala.services.find((s) => s.name.includes('Dermatology'))!;
    const queue = koramangala.queues.find((q) => q.serviceId === dermSvc.id)!;
    const slot = await testPrisma.appointmentSlot.findFirstOrThrow({
      where: { providerId: koramangala.id, serviceId: dermSvc.id, status: 'AVAILABLE' }
    });

    const adapter = new DemoProviderAdapter();
    const booking = await adapter.bookSlot({
      userId: aaravId,
      providerId: koramangala.id,
      serviceId: dermSvc.id,
      slotId: slot.id,
      idempotencyKey: `auto-resched-test-${Date.now()}`
    });

    const sim = await queueService.simulateDelay(
      queue.id,
      adminId,
      'PROVIDER_ADMIN',
      35,
      'Doctor delay at Koramangala'
    );

    const autoAction = sim.delayActions.find((a) => a.appointmentId === booking.appointmentId);
    expect(autoAction?.action).toBe('AUTO_RESCHEDULED');

    const prevAppt = await testPrisma.appointment.findUniqueOrThrow({
      where: { id: booking.appointmentId }
    });
    expect(prevAppt.status).toBe('RESCHEDULED');

    const replacement = await testPrisma.appointment.findUniqueOrThrow({
      where: { id: autoAction!.replacementAppointmentId! }
    });
    expect(replacement.status).toBe('CONFIRMED');
  });

  it('22. Failed replacement booking preserves the original appointment untouched', async () => {
    const adapter = new DemoProviderAdapter();
    const provider = await testPrisma.provider.findFirstOrThrow({
      where: { name: { contains: 'Indiranagar Precision Diagnostics' } },
      include: { services: true }
    });
    const svc = provider.services[0];
    const [slot1, fullSlot] = await testPrisma.appointmentSlot.findMany({
      where: { providerId: provider.id, serviceId: svc.id },
      take: 2
    });

    // Make fullSlot unavailable
    await testPrisma.appointmentSlot.update({
      where: { id: fullSlot.id },
      data: { status: 'FULL', bookedCount: fullSlot.capacity }
    });

    const booking = await adapter.bookSlot({
      userId: aaravId,
      providerId: provider.id,
      serviceId: svc.id,
      slotId: slot1.id,
      idempotencyKey: `preserve-orig-${Date.now()}`
    });

    await expect(
      adapter.rescheduleBooking({
        previousAppointmentId: booking.appointmentId,
        userId: aaravId,
        newSlotId: fullSlot.id,
        reason: 'Attempt move to full slot'
      })
    ).rejects.toThrow(/unavailable or full/i);

    const originalAfter = await testPrisma.appointment.findUniqueOrThrow({
      where: { id: booking.appointmentId }
    });
    expect(originalAfter.status).toBe('CONFIRMED');
  });
});
