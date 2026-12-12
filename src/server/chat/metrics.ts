import { createHash } from 'node:crypto';
import type { ChatFinishReason, ChatMetrics, LlmCallRecord } from '../../types';
import type { Config } from '../config';
import type { Provider } from '../llm/types';
import type { Store } from '../store';
import { PROMPT_VERSION } from './context';

export function chatLogger(
  config: Config,
  fields: Record<string, unknown>,
  level: 'info' | 'error' = 'info',
) {
  if (config.LOG_LEVEL === 'silent') return;
  if (level === 'info' && ['warn', 'error'].includes(config.LOG_LEVEL)) return;
  const output = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    promptVersion: PROMPT_VERSION,
    ...fields,
  });
  if (level === 'error') console.error(output);
  else console.log(output);
}

export const elapsedMs = (startedMs: number) => Math.max(0, Math.round(performance.now() - startedMs));

export function createCall(
  requestId: string,
  memoryKey: string,
  startedAt: Date,
  provider: Provider,
): LlmCallRecord {
  return {
    requestId,
    chatId: createHash('sha256').update(memoryKey).digest('hex').slice(0, 24),
    startedAt: startedAt.toISOString(),
    promptVersion: PROMPT_VERSION,
    provider: provider.name,
    model: provider.model,
    status: 'ok',
    ttftMs: null,
    firstTokenMs: null,
    firstContentMs: null,
    totalMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    rounds: 0,
    toolCalls: [],
    validationRetries: 0,
  };
}

export function finishCall(
  config: Config,
  store: Store,
  call: LlmCallRecord,
  finishReason: ChatFinishReason,
  startedMs: number,
  aborted: boolean,
): ChatMetrics {
  if (aborted) call.status = 'aborted';
  call.tokenSource ??= 'estimated';
  call.totalMs = elapsedMs(startedMs);
  if (config.observability) store.record(call);

  const { chatId: _chatId, ...fields } = call;
  const {
    ttftMs,
    firstTokenMs,
    firstContentMs,
    totalMs,
    inputTokens,
    outputTokens,
    tokenSource,
    retryAttempts = 0,
  } = call;
  const totalTokens = inputTokens + outputTokens;
  chatLogger(
    config,
    { event: 'chat_complete', ...fields, finishReason, totalTokens },
    call.status === 'error' ? 'error' : 'info',
  );
  return {
    ttftMs,
    firstTokenMs,
    firstContentMs,
    totalMs,
    inputTokens,
    outputTokens,
    totalTokens,
    tokenSource,
    retryAttempts,
  };
}
