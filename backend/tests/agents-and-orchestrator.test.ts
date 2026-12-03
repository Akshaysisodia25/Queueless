import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { centralOrchestrator } from '../src/agents/orchestrator/orchestrator.js';
import { serviceDiscoveryAgent } from '../src/agents/discovery/serviceDiscoveryAgent.js';
import { availabilityAgent } from '../src/agents/availability/availabilityAgent.js';
import { GooglePlacesLiveAdapter } from '../src/providers/googlePlacesAdapter.js';
import { env } from '../src/config/env.js';
import { resetTestDb, ScriptedMockLLMClient, testPrisma } from './setup.js';

describe('Specialized Agents & Central AI Orchestrator', () => {
  let aaravId: string;

  beforeAll(async () => {
    await resetTestDb();
    const user = await testPrisma.user.findUniqueOrThrow({
      where: { email: 'aarav@queueless.demo' }
    });
    aaravId = user.id;
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  it('2 & 3. Natural-language service extraction and provider discovery', async () => {
    const result = await serviceDiscoveryAgent.execute({
      query: 'dermatologist skin clinic',
      locationText: 'Indiranagar, Bengaluru'
    });

    expect(result.resolvedCategory).toBe('HOSPITAL_CLINIC');
    expect(result.resolvedCoordinates).not.toBeNull();
    expect(result.providers.length).toBeGreaterThanOrEqual(3);
    expect(result.providers[0].name).toContain('Bengaluru Skin & Dermatology Centre');
  });

  it('4 & 5. Availability retrieval and deterministic ranking by minimum waiting time', async () => {
    const discovery = await serviceDiscoveryAgent.execute({
      query: 'dermatology',
      locationText: 'Indiranagar, Bengaluru'
    });

    const comparison = await availabilityAgent.compareAndRankOptions({
      providers: discovery.providers,
      serviceKeyword: 'dermatology',
      weights: { waitTime: 0.7, distance: 0.15, timingSuitability: 0.1, rating: 0.05 }
    });

    expect(comparison.rankedOptions.length).toBeGreaterThanOrEqual(3);
    // Bengaluru Skin & Dermatology Centre has 2 counters and 2 waiting -> shortest wait (~12m) & closest
    expect(comparison.rankedOptions[0].providerName).toContain('Bengaluru Skin & Dermatology Centre');
    expect(comparison.rankedOptions[0].score).toBeGreaterThanOrEqual(comparison.rankedOptions[1].score);
  });

  it('6. Missing location clarification via orchestrator', async () => {
    const noLocUser = await testPrisma.user.create({
      data: {
        name: 'No Loc User',
        email: 'noloc@queueless.demo',
        passwordHash: 'hash'
      }
    });

    const mockLLM = new ScriptedMockLLMClient(async () => ({
      content: 'Could you share which city or neighborhood you are looking in?',
      model: 'mock',
      toolCalls: []
    }));

    const res = await centralOrchestrator.run({
      userId: noLocUser.id,
      userRole: 'USER',
      message: 'Find a clinic near me',
      llmClient: mockLLM
    });

    expect(res.status).toBe('AWAITING_CLARIFICATION');
    expect(res.reply).toContain('which city or neighborhood');
  });

  it('7. Handles providers with no available appointment slots cleanly', async () => {
    const provider = await testPrisma.provider.findFirstOrThrow({
      where: { name: { contains: 'Malleshwaram Health' } },
      include: { services: true }
    });

    // Mark all slots FULL for this test
    await testPrisma.appointmentSlot.updateMany({
      where: { providerId: provider.id },
      data: { status: 'FULL' }
    });

    const avail = await availabilityAgent.getProviderAvailability({
      providerId: provider.id,
      serviceId: provider.services[0].id
    });
    expect(avail.supported).toBe(true);
    expect(avail.slots).toHaveLength(0);
  });

  it('23. Handles external Google Places provider API failure gracefully', async () => {
    const origKey = env.GOOGLE_MAPS_API_KEY;
    (env as any).GOOGLE_MAPS_API_KEY = 'fake-test-key';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 502
    } as Response);

    const liveAdapter = new GooglePlacesLiveAdapter();
    await expect(
      liveAdapter.discoverProviders({ query: 'dermatologist', latitude: 12.97, longitude: 77.59 })
    ).rejects.toThrow(/Google Places API failed/);

    fetchSpy.mockRestore();
    (env as any).GOOGLE_MAPS_API_KEY = origKey;
  });

  it('24. Handles LLM timeout and invalid tool arguments safely', async () => {
    // 24a: Invalid tool arguments
    const badArgsLLM = new ScriptedMockLLMClient(async (_msgs, idx) => {
      if (idx === 0) {
        return {
          content: null,
          model: 'mock',
          toolCalls: [
            {
              id: 'bad_call_1',
              name: 'request_booking_confirmation',
              argumentsRaw: '{"providerId": "not-a-uuid"}'
            }
          ]
        };
      }
      return {
        content: 'Invalid parameters were rejected; please pick a valid provider.',
        model: 'mock',
        toolCalls: []
      };
    });

    const badRes = await centralOrchestrator.run({
      userId: aaravId,
      userRole: 'USER',
      message: 'Book slot',
      llmClient: badArgsLLM
    });
    expect(badRes.toolTrace[0].status).toBe('REJECTED');

    // 24b: LLM timeout
    const timeoutLLM = new ScriptedMockLLMClient(async () => {
      throw new Error('Request timed out after 25000ms');
    });

    await expect(
      centralOrchestrator.run({
        userId: aaravId,
        userRole: 'USER',
        message: 'Find a clinic',
        llmClient: timeoutLLM
      })
    ).rejects.toThrow(/timed out/);
  });
});
