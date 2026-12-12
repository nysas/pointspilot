import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import type { Config } from '../config';
import type { ChatFinishReason } from '../../types';
import { tools } from './tool-spec';
import { streamWithRetry } from './retry';
import { parseToolInput, ProviderTimeout } from './types';
import type { ModelMessage, Provider, Usage } from './types';

function toMessage(turn: ModelMessage): ChatCompletionMessageParam {
  switch (turn.role) {
    case 'user':
      return { role: 'user', content: turn.text };
    case 'tool':
      return { role: 'tool', tool_call_id: turn.id, content: JSON.stringify(turn.output) };
    case 'assistant':
      return {
        role: 'assistant',
        content: turn.text || null,
        tool_calls: turn.calls?.map(({ id, name, input }) => ({
          id,
          type: 'function',
          function: { name, arguments: JSON.stringify(input ?? null) },
        })),
      };
  }
}

export function openAIProvider(config: Config): Provider {
  const endpoints = {
    openai: config.OPENAI_BASE_URL,
    gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    groq: 'https://api.groq.com/openai/v1',
    ollama: config.OLLAMA_BASE_URL,
  };
  const name = config.provider;
  if (name === 'anthropic' || name === 'mock') throw new Error('Expected an OpenAI-compatible provider');
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: endpoints[name],
    maxRetries: 0,
    timeout: config.LLM_TIMEOUT_MS,
  });

  return {
    name,
    model: config.model,
    stream(request) {
      return streamWithRetry(
        request.signal,
        config.LLM_TIMEOUT_MS,
        async function* (signal) {
          try {
            const stream = await client.chat.completions.create(
              {
                model: config.model,
                stream: true,
                stream_options: name === 'ollama' ? undefined : { include_usage: true },
                ...(name === 'ollama' || name === 'gemini'
                  ? { max_tokens: request.maxOutputTokens }
                  : { max_completion_tokens: request.maxOutputTokens }),
                messages: [{ role: 'system', content: request.system }, ...request.messages.map(toMessage)],
                ...(name === 'gemini' && config.model.startsWith('gemini-2.5-')
                  ? { reasoning_effort: 'none' as const }
                  : {}),
                tool_choice: 'auto',
                tools: tools.map(({ name, description, parameters }) => ({
                  type: 'function',
                  function: { name, description, parameters },
                })),
              },
              { signal },
            );
            const fragments = new Map<number, { id: string; name: string; json: string }>();
            let finishReason: ChatFinishReason = 'stop';
            let usage: Usage | undefined;
            let finished = false;
            for await (const chunk of stream) {
              if (chunk.usage)
                usage = {
                  inputTokens: chunk.usage.prompt_tokens,
                  outputTokens: chunk.usage.completion_tokens,
                };
              const choice = chunk.choices[0];
              if (!choice) continue;
              if (choice.delta.content) {
                yield { type: 'token', text: choice.delta.content };
              }
              if (choice.delta.refusal || choice.finish_reason === 'content_filter') finishReason = 'refusal';
              else if (choice.finish_reason === 'length' && finishReason !== 'refusal')
                finishReason = 'max_tokens';
              if (choice.finish_reason) finished = true;
              for (const fragment of choice.delta.tool_calls ?? []) {
                const call = fragments.get(fragment.index) ?? { id: '', name: '', json: '' };
                call.id = fragment.id ?? call.id;
                call.name += fragment.function?.name ?? '';
                call.json += fragment.function?.arguments ?? '';
                fragments.set(fragment.index, call);
              }
            }
            signal.throwIfAborted();
            if (!finished) throw new Error('Provider stream ended before its finish event');
            const calls =
              finishReason === 'stop'
                ? [...fragments.entries()]
                    .sort(([a], [b]) => a - b)
                    .map(([, call]) => ({ id: call.id, name: call.name, input: parseToolInput(call.json) }))
                : [];
            yield { type: 'complete', calls, usage, finishReason };
          } catch (error) {
            if (error instanceof OpenAI.APIConnectionTimeoutError) throw new ProviderTimeout();
            throw error;
          }
        },
        request.onRetry,
      );
    },
  };
}
