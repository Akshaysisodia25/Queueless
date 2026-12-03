import OpenAI from 'openai';
import { env } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';

export interface LLMToolCall {
  id: string;
  name: string;
  argumentsRaw: string;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

export interface LLMCompletionResult {
  content: string | null;
  toolCalls: LLMToolCall[];
  model: string;
}

export interface LLMClient {
  complete(params: {
    messages: LLMMessage[];
    tools: Array<{
      type: 'function';
      function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
      };
    }>;
    timeoutMs?: number;
  }): Promise<LLMCompletionResult>;
}

export class OpenAICompatibleLLMClient implements LLMClient {
  private getClientAndModel(): { client: OpenAI; model: string } {
    if (env.LLM_PROVIDER === 'ollama') {
      return {
        client: new OpenAI({
          apiKey: 'ollama',
          baseURL: `${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/v1`,
          timeout: 30000
        }),
        model: env.OLLAMA_MODEL
      };
    }

    if (!env.OPENAI_API_KEY) {
      throw new ServiceUnavailableError(
        'OpenAI API key is not configured. Set OPENAI_API_KEY in .env or switch LLM_PROVIDER=ollama with a tool-capable local model.',
        'LLM_NOT_CONFIGURED'
      );
    }

    return {
      client: new OpenAI({
        apiKey: env.OPENAI_API_KEY,
        timeout: 30000
      }),
      model: env.OPENAI_MODEL
    };
  }

  async complete(params: {
    messages: LLMMessage[];
    tools: Array<{
      type: 'function';
      function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
      };
    }>;
    timeoutMs?: number;
  }): Promise<LLMCompletionResult> {
    const { client, model } = this.getClientAndModel();

    const response = await client.chat.completions.create(
      {
        model,
        messages: params.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
        tools: params.tools as OpenAI.Chat.Completions.ChatCompletionTool[],
        tool_choice: 'auto',
        temperature: 0.2
      },
      {
        timeout: params.timeoutMs ?? 25000
      }
    );

    const choice = response.choices[0];
    if (!choice?.message) {
      throw new ServiceUnavailableError('LLM returned an empty response', 'LLM_EMPTY_RESPONSE');
    }

    const toolCalls: LLMToolCall[] = (choice.message.tool_calls ?? []).map((tc) => ({
      id: tc.id,
      name: tc.function.name,
      argumentsRaw: tc.function.arguments
    }));

    return {
      content: choice.message.content ?? null,
      toolCalls,
      model
    };
  }
}

export const defaultLLMClient = new OpenAICompatibleLLMClient();
