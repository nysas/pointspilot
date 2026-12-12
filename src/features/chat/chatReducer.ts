/**
 * Chat state as a pure reducer, so streaming behaviour can be unit-tested without a network.
 * Stream events arrive in order (token | tool_call | tool_result | part)* then done | error.
 */
import { LIMITS } from '../../lib/schemas';
import type {
  ApiErrorCode,
  ChatMessage,
  ChatMetrics,
  ChatPart,
  RedemptionReceipt,
  ChatStreamEvent,
  ToolName,
} from '../../types';

export interface ToolStep {
  id: string;
  name: ToolName;
  input: unknown;
  ok?: boolean;
  output?: unknown;
  error?: string;
  ms?: number;
}

export type MessageStatus = 'streaming' | 'done' | 'stopped' | 'error';

export interface UiMessage extends ChatMessage {
  status: MessageStatus;
  contextRewardId?: string | null;
  steps: ToolStep[];
  meta?: { requestId: string; promptVersion: string; provider: string; model: string; metrics: ChatMetrics };
  error?: { code: ApiErrorCode; message: string; retryable: boolean };
}

export interface ChatState {
  chatId: string;
  messages: UiMessage[];
  /** ID of the assistant message currently streaming, if any. */
  streamingId: string | null;
  /** Preferences the concierge remembered in this chat (bonus). */
  memory: string[];
  /** Reward the chat was opened about (FR-03). */
  contextRewardId: string | null;
  /** Older stored conversations can still hold a reference without transaction figures. */
  redeemed: Record<string, RedemptionReceipt | string>;
}

export type ChatAction =
  | { type: 'send'; user: UiMessage; assistantId: string; now: string }
  | { type: 'event'; id: string; event: ChatStreamEvent }
  | { type: 'stopped'; id: string }
  | { type: 'failed'; id: string; code: ApiErrorCode; message: string; retryable: boolean }
  | { type: 'retry'; assistantId: string; now: string }
  | { type: 'reset'; chatId: string; contextRewardId?: string | null }
  | { type: 'setContext'; rewardId: string | null }
  | { type: 'redeemed'; key: string; receipt: RedemptionReceipt };

export const initialChatState = (chatId: string): ChatState => ({
  chatId,
  messages: [],
  streamingId: null,
  memory: [],
  contextRewardId: null,
  redeemed: {},
});

const emptyAssistant = (id: string, now: string): UiMessage => ({
  id,
  role: 'assistant',
  parts: [],
  createdAt: now,
  status: 'streaming',
  steps: [],
});

/** Appends streamed text to the trailing text part, or starts a new one after a rich part. */
export function appendText(parts: ChatPart[], text: string): ChatPart[] {
  const last = parts.at(-1);
  if (last?.type === 'text') return [...parts.slice(0, -1), { type: 'text', text: last.text + text }];
  return [...parts, { type: 'text', text }];
}

function applyEvent(m: UiMessage, e: ChatStreamEvent): UiMessage {
  switch (e.type) {
    case 'token':
      return { ...m, parts: appendText(m.parts, e.text) };
    case 'part':
      return { ...m, parts: [...m.parts, e.part] };
    case 'tool_call':
      return { ...m, steps: [...m.steps, { id: e.id, name: e.name, input: e.input }] };
    case 'tool_result':
      return {
        ...m,
        steps: m.steps.map((s) =>
          s.id === e.id ? { ...s, ok: e.ok, output: e.output, error: e.error, ms: e.ms } : s,
        ),
      };
    case 'done':
      return {
        ...m,
        status: e.finishReason === 'aborted' ? 'stopped' : 'done',
        meta: {
          requestId: e.requestId,
          promptVersion: e.promptVersion,
          provider: e.provider,
          model: e.model,
          metrics: e.metrics,
        },
      };
    case 'error':
      return { ...m, status: 'error', error: { code: e.code, message: e.message, retryable: e.retryable } };
  }
}

const update = (s: ChatState, id: string, fn: (m: UiMessage) => UiMessage): UiMessage[] =>
  s.messages.map((m) => (m.id === id ? fn(m) : m));

export function chatReducer(s: ChatState, a: ChatAction): ChatState {
  switch (a.type) {
    case 'send':
      return {
        ...s,
        messages: [...s.messages, a.user, emptyAssistant(a.assistantId, a.now)],
        streamingId: a.assistantId,
      };

    case 'event': {
      if (!s.messages.some((m) => m.id === a.id)) return s;
      const messages = update(s, a.id, (m) => applyEvent(m, a.event));
      const finished = a.event.type === 'done' || a.event.type === 'error';
      return {
        ...s,
        messages,
        streamingId: finished && s.streamingId === a.id ? null : s.streamingId,
        memory: a.event.type === 'done' ? a.event.memory : s.memory,
      };
    }

    case 'stopped':
      return {
        ...s,
        // The partial reply is kept (brief §5.2).
        messages: update(s, a.id, (m) => (m.status === 'streaming' ? { ...m, status: 'stopped' } : m)),
        streamingId: s.streamingId === a.id ? null : s.streamingId,
      };

    case 'failed':
      return {
        ...s,
        messages: update(s, a.id, (m) => ({
          ...m,
          status: 'error',
          error: { code: a.code, message: a.message, retryable: a.retryable },
        })),
        streamingId: s.streamingId === a.id ? null : s.streamingId,
      };

    case 'retry': {
      if (!s.messages.some((message) => message.role === 'user')) return s;
      const last = s.messages.at(-1);
      const keepPartial = last?.role === 'assistant' && last.parts.length > 0;
      const base =
        last?.role !== 'assistant'
          ? s.messages
          : keepPartial
            ? [...s.messages.slice(0, -1), { ...last, status: 'stopped' as const, error: undefined }]
            : s.messages.slice(0, -1);
      return { ...s, messages: [...base, emptyAssistant(a.assistantId, a.now)], streamingId: a.assistantId };
    }

    case 'reset':
      return { ...initialChatState(a.chatId), contextRewardId: a.contextRewardId ?? null };

    case 'setContext':
      return { ...s, contextRewardId: a.rewardId };

    case 'redeemed':
      return { ...s, redeemed: { ...s.redeemed, [a.key]: { ...a.receipt } } };
  }
}

/** History sent to the server: completed turns only, without empty or failed assistant replies. */
export function toRequestMessages(
  messages: UiMessage[],
): { role: 'user' | 'assistant'; parts: ChatPart[] }[] {
  return messages
    .filter((m) => m.role === 'user' || (m.parts.length > 0 && m.status !== 'streaming'))
    .map((m) => {
      if (m.role === 'user') {
        const text = messageText(m).slice(0, LIMITS.messageChars);
        return { role: m.role, parts: text ? [{ type: 'text' as const, text }] : [] };
      }
      const parts = m.parts
        .filter((p) => p.type !== 'text' || p.text.trim().length > 0)
        .slice(-LIMITS.historyParts);
      return { role: m.role, parts };
    })
    .filter((m) => m.parts.length > 0);
}

/** Plain text of a message, for copy and for the screen-reader announcement. */
export function messageText(m: Pick<ChatMessage, 'parts'>): string {
  return m.parts
    .filter((p): p is Extract<ChatPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('')
    .trim();
}
