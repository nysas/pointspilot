import { setTimeout as delay } from 'node:timers/promises';
import type { Config } from '../config';
import { estimateTokens } from './types';
import type { Provider } from './types';
import { decide } from './mock/intent';
import { estimateModelInput } from './tool-spec';

export function mockProvider(config: Config): Provider {
  return {
    name: 'mock',
    model: config.model,
    async *stream(request) {
      request.signal.throwIfAborted();
      const decision = decide(request);
      const calls = (decision.tools ?? []).map((tool, index) => ({
        ...tool,
        id: `mock_${request.messages.length}_${index}`,
      }));
      const response = decision.text ?? '';
      for (const text of response.match(/\S+\s*|\s+/gu) ?? []) {
        if (config.MOCK_TOKEN_DELAY_MS)
          await delay(config.MOCK_TOKEN_DELAY_MS, undefined, { signal: request.signal });
        request.signal.throwIfAborted();
        yield { type: 'token', text };
      }
      yield {
        type: 'complete',
        calls,
        finishReason: decision.refusal ? 'refusal' : 'stop',
        usage: {
          inputTokens: estimateModelInput(request.system, request.messages),
          outputTokens: estimateTokens(response + (calls.length ? JSON.stringify(calls) : '')),
        },
      };
    },
  };
}
