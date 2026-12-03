import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  LLM_PROVIDER: z.enum(['openai', 'ollama']).default('openai'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
  OLLAMA_BASE_URL: z.string().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().default('llama3.2:latest'),
  GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM: z.string().default('QueueLess AI <noreply@queueless.local>'),
  INTERNAL_AUTOMATION_SECRET: z.string().min(12, 'INTERNAL_AUTOMATION_SECRET is required'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  BACKEND_PORT: z.coerce.number().int().positive().default(4000),
  DEMO_MODE: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  N8N_WEBHOOK_URL: z.string().optional().default(''),
  QUEUE_MONITOR_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
  ENABLE_INTERNAL_SCHEDULER: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true')
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed. Check your .env file.');
}

export const env = parsed.data;
