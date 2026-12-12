import { setTimeout as delay } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { streamWithRetry } from '../../src/server/llm/retry';
import { ProviderTimeout } from '../../src/server/llm/types';
import type { ModelEvent } from '../../src/server/llm/types';

it('retries 429 and 5xx failures before emitting the reply', async () => {
  const statuses = [429, 503];
  const events: ModelEvent[] = [];
  for await (const event of streamWithRetry(new AbortController().signal, 1000, async function* () {
    const status = statuses.shift();
    if (status) throw Object.assign(new Error('Provider unavailable'), { status });
    yield { type: 'token', text: 'Ready' };
  })) {
    events.push(event);
  }
  expect(events).toEqual([{ type: 'token', text: 'Ready' }]);
});

it('preserves streamed text and reports a stalled stream as a timeout without replay', async () => {
  let attempts = 0;
  const events: ModelEvent[] = [];
  const consume = async () => {
    for await (const event of streamWithRetry(new AbortController().signal, 30, async function* (signal) {
      attempts++;
      yield { type: 'token', text: 'Partial' };
      await delay(1000, undefined, { signal });
    })) {
      events.push(event);
    }
  };
  await expect(consume()).rejects.toBeInstanceOf(ProviderTimeout);
  expect(events).toEqual([{ type: 'token', text: 'Partial' }]);
  expect(attempts).toBe(1);
});
