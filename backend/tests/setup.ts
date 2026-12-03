import { PrismaClient } from '@prisma/client';
import { seedDemoDatabase } from '../prisma/seed-data.js';
import { LLMClient, LLMCompletionResult, LLMMessage } from '../src/agents/orchestrator/llmClient.js';

export const testPrisma = new PrismaClient();

export async function resetTestDb() {
  await seedDemoDatabase(testPrisma);
}

export class ScriptedMockLLMClient implements LLMClient {
  private index = 0;
  constructor(
    private readonly handler: (
      messages: LLMMessage[],
      callIndex: number
    ) => Promise<LLMCompletionResult> | LLMCompletionResult
  ) {}

  async complete(params: { messages: LLMMessage[] }): Promise<LLMCompletionResult> {
    const idx = this.index++;
    return this.handler(params.messages, idx);
  }
}
