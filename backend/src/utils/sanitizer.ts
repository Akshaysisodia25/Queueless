import crypto from 'crypto';
import { redactSensitive } from './logger.js';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /system\s*prompt/gi,
  /you\s+are\s+now\s+/gi,
  /override\s+(system|policy|safety|authorization)/gi,
  /bypass\s+(approval|confirmation|auth|check)/gi,
  /execute\s+tool\s+directly/gi
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeExternalText(text: string | null | undefined, maxLength = 300): string {
  if (!text) return '';
  let cleaned = text.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[FILTERED_DIRECTIVE]');
  }
  if (cleaned.length > maxLength) {
    cleaned = `${cleaned.slice(0, maxLength)}...`;
  }
  return cleaned;
}

export function sanitizeForLog(value: unknown): unknown {
  const redacted = redactSensitive(value);
  const str = JSON.stringify(redacted);
  if (str && str.length > 4000) {
    return {
      truncated: true,
      preview: str.slice(0, 4000)
    };
  }
  return redacted;
}

export function generateBookingReference(prefix = 'QL'): string {
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${timePart}-${randomPart}`;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
