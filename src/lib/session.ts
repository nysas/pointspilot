import { randomId, storage } from './storage';

const KEY = 'pp.session.v1';
let cached: string | null = null;

/** A random per-browser ID sent as x-session-id. The server uses it for rate limiting only. */
export function sessionId(): string {
  if (cached) return cached;
  const stored = storage.get(KEY, (v) => (typeof v === 'string' && /^[\w-]{6,64}$/.test(v) ? v : null));
  cached = stored ?? randomId('ses');
  if (!stored) storage.set(KEY, cached);
  return cached;
}
