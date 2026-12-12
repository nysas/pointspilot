import { setTimeout as delay } from 'node:timers/promises';
import { ProviderTimeout } from './types';
import type { ModelEvent } from './types';

export async function* streamWithRetry(
  requestSignal: AbortSignal,
  timeoutMs: number,
  stream: (signal: AbortSignal) => AsyncIterable<ModelEvent>,
  onRetry?: () => void,
): AsyncIterable<ModelEvent> {
  for (let attempt = 0; attempt < 3; attempt++) {
    requestSignal.throwIfAborted();
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([requestSignal, deadline]);
    let emitted = false;
    try {
      for await (const event of stream(signal)) {
        signal.throwIfAborted();
        emitted = true;
        yield event;
      }
      signal.throwIfAborted();
      return;
    } catch (error) {
      requestSignal.throwIfAborted();
      const timeout = deadline.aborted || error instanceof ProviderTimeout;
      const status = error instanceof Error && 'status' in error ? error.status : undefined;
      const retryable = timeout || status === 429 || (typeof status === 'number' && status >= 500);
      if (emitted || attempt === 2 || !retryable) {
        if (timeout) throw new ProviderTimeout();
        throw error;
      }
      const headers = error instanceof Error && 'headers' in error ? error.headers : undefined;
      const retryAfter = headers instanceof Headers ? headers.get('retry-after') : null;
      const seconds = retryAfter === null ? NaN : Number(retryAfter);
      const wait =
        retryAfter === null
          ? 0
          : Number.isFinite(seconds)
            ? seconds * 1000
            : Date.parse(retryAfter) - Date.now();
      // Large Retry-After values are bounded by the request's overall abort signal.
      await delay(
        Math.min(2_147_483_647, Math.max(200 * 2 ** attempt + Math.random() * 100, wait || 0)),
        undefined,
        {
          signal: requestSignal,
        },
      );
      onRetry?.();
    }
  }
}
