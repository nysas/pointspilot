import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '../config';
import { streamWithRetry } from './retry';
import { tools } from './tool-spec';
import { ProviderTimeout } from './types';
import type { ModelMessage, Provider, ToolCall } from './types';

const cache = { type: 'ephemeral' } as const;

type Message = Anthropic.Beta.Messages.BetaMessageParam;

export function anthropicProvider(config: Config): Provider {
  const client = new Anthropic({ apiKey: config.apiKey, timeout: config.LLM_TIMEOUT_MS, maxRetries: 0 });
  // Preserve signed thinking blocks when continuing a tool turn.
  const nativeTurns = new WeakMap<ToolCall[], Anthropic.Beta.Messages.BetaContentBlock[]>();

  function toMessages(history: ModelMessage[]): Message[] {
    const messages: Message[] = [];
    for (const turn of history) {
      if (turn.role !== 'tool') {
        const content = turn.role === 'assistant' && turn.calls ? nativeTurns.get(turn.calls) : undefined;
        messages.push({ role: turn.role, content: content ?? turn.text });
        continue;
      }
      const result = {
        type: 'tool_result' as const,
        tool_use_id: turn.id,
        content: JSON.stringify(turn.output),
        is_error: !turn.ok,
      };
      const previous = messages.at(-1);
      if (previous?.role === 'user' && Array.isArray(previous.content)) previous.content.push(result);
      else messages.push({ role: 'user', content: [result] });
    }
    return messages;
  }

  return {
    name: 'anthropic',
    model: config.model,
    stream(request) {
      return streamWithRetry(
        request.signal,
        config.LLM_TIMEOUT_MS,
        async function* (signal) {
          try {
            const prefix = request.systemCachePrefix;
            const stableSystem = prefix && request.system.startsWith(prefix) ? prefix : request.system;
            const dynamicSystem = request.system.slice(stableSystem.length);
            const stream = client.beta.messages.stream(
              {
                model: config.model,
                system: [
                  { type: 'text', text: stableSystem, cache_control: cache },
                  ...(dynamicSystem ? [{ type: 'text' as const, text: dynamicSystem }] : []),
                ],
                messages: toMessages(request.messages),
                max_tokens: request.maxOutputTokens,
                output_config: { effort: config.ANTHROPIC_EFFORT },
                tool_choice: { type: 'auto' },
                tools: tools.map(({ name, description, parameters }, index) => ({
                  name,
                  description,
                  input_schema: parameters,
                  ...(index === tools.length - 1 ? { cache_control: cache } : {}),
                })),
                betas: ['server-side-fallback-2026-07-01'],
                fallbacks: 'default',
              },
              { signal },
            );

            for await (const event of stream) {
              if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
                yield { type: 'token', text: event.delta.text };
              }
            }
            const message = await stream.finalMessage();
            const finishReason =
              message.stop_reason === 'refusal'
                ? 'refusal'
                : message.stop_reason === 'max_tokens'
                  ? 'max_tokens'
                  : 'stop';
            const calls =
              finishReason === 'stop'
                ? message.content.flatMap((block) =>
                    block.type === 'tool_use' ? [{ id: block.id, name: block.name, input: block.input }] : [],
                  )
                : [];
            if (calls.length) nativeTurns.set(calls, message.content);
            yield {
              type: 'complete',
              calls,
              finishReason,
              usage: {
                inputTokens:
                  message.usage.input_tokens +
                  (message.usage.cache_read_input_tokens ?? 0) +
                  (message.usage.cache_creation_input_tokens ?? 0),
                outputTokens: message.usage.output_tokens,
              },
            };
          } catch (error) {
            if (error instanceof Anthropic.APIConnectionTimeoutError) throw new ProviderTimeout();
            throw error;
          }
        },
        request.onRetry,
      );
    },
  };
}
