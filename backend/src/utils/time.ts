import { env } from '../config/env.js';

export function formatInTimezone(
  date: Date | string,
  timeZone = env.DEFAULT_TIMEZONE
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

export function isSameDayInTimezone(
  a: Date,
  b: Date,
  timeZone = env.DEFAULT_TIMEZONE
): boolean {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return fmt.format(a) === fmt.format(b);
}

export function getMinutesUntil(target: Date, from = new Date()): number {
  return Math.round((target.getTime() - from.getTime()) / 60000);
}
