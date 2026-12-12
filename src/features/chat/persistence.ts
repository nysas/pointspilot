/** Chat history survives reloads (FR-08). Stored data is untrusted and validated on load. */
import { z } from 'zod';
import {
  ApiErrorCodeSchema,
  ChatMetricsSchema,
  ChatPartSchema,
  LIMITS,
  RedemptionReceiptSchema,
} from '../../lib/schemas';
import { redactSensitive } from '../../lib/privacy';
import { randomId, storage } from '../../lib/storage';
import { initialChatState, type ChatState } from './chatReducer';

const KEY = 'pp.chat.v1';
const MAX_MESSAGES = 60;
const DRAFT_KEY = 'pp.draft.v1';

export const loadDraft = (): string =>
  storage.get(DRAFT_KEY, (raw) =>
    typeof raw === 'string' ? redactSensitive(raw).slice(0, LIMITS.messageChars * 2) : null,
  ) ?? '';

export function saveDraft(text: string): void {
  if (text.trim()) storage.set(DRAFT_KEY, redactSensitive(text));
  else storage.remove(DRAFT_KEY);
}

const StoredMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  parts: z.array(ChatPartSchema),
  createdAt: z.string(),
  contextRewardId: z.string().nullable().optional(),
  status: z.enum(['streaming', 'done', 'stopped', 'error']),
  steps: z.unknown().transform((): [] => []),
  meta: z
    .object({
      requestId: z.string(),
      promptVersion: z.string(),
      provider: z.string(),
      model: z.string(),
      metrics: ChatMetricsSchema,
    })
    .optional(),
  error: z.object({ code: ApiErrorCodeSchema, message: z.string(), retryable: z.boolean() }).optional(),
});

const StoredStateSchema = z.object({
  chatId: z.string(),
  messages: z.array(StoredMessageSchema),
  memory: z.array(z.string()),
  contextRewardId: z.string().nullable(),
  redeemed: z.record(z.string(), z.union([RedemptionReceiptSchema, z.string()])),
});

export const newChatId = (): string => randomId('chat');

export function loadChat(): ChatState {
  const stored = storage.get(KEY, (raw) => {
    const r = StoredStateSchema.safeParse(raw);
    return r.success ? r.data : null;
  });
  if (!stored) return initialChatState(newChatId());
  const cleaned = cleanHistory({ ...stored, streamingId: null });
  return {
    ...cleaned,
    // A reply that was mid-stream when the page closed is kept as stopped.
    messages: cleaned.messages.map((m) =>
      m.status === 'streaming' ? { ...m, status: 'stopped' as const } : m,
    ),
  };
}

function cleanHistory(state: ChatState): ChatState {
  const messages = state.messages.slice(-MAX_MESSAGES).map((message) => ({
    ...message,
    steps: [],
    error: message.error && { ...message.error, message: redactSensitive(message.error.message) },
    parts: message.parts.map((part) => {
      switch (part.type) {
        case 'text':
          return { ...part, text: redactSensitive(part.text) };
        case 'reward_cards':
          return {
            ...part,
            constraints: part.constraints && {
              ...part.constraints,
              deadline: part.constraints.deadline && redactSensitive(part.constraints.deadline).slice(0, 40),
              preferences: part.constraints.preferences.map((value) =>
                redactSensitive(value).slice(0, LIMITS.preferenceChars),
              ),
            },
            reasons: Object.fromEntries(
              Object.entries(part.reasons).map(([id, reason]) => [
                id,
                redactSensitive(reason).slice(0, LIMITS.reasonChars * 2),
              ]),
            ),
          };
        case 'comparison':
          return {
            ...part,
            rows: part.rows.map(({ label, values }) => ({
              label: redactSensitive(label).slice(0, 40),
              values: values.map((value) => redactSensitive(value).slice(0, LIMITS.cellChars * 2)),
            })),
          };
        default:
          return part;
      }
    }),
  }));
  return { ...state, messages, memory: state.memory.map(redactSensitive) };
}

export function saveChat(s: ChatState): void {
  const { streamingId: _streaming, ...rest } = cleanHistory(s);
  storage.set(KEY, rest);
}

export function clearChat(): void {
  storage.remove(KEY);
  storage.remove(DRAFT_KEY);
}
