/**
 * Owns the concierge conversation for the whole app, so a reply keeps streaming while the user
 * opens a reward or confirms a redemption, and "Ask the concierge about this" can seed a chat.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError } from '../../lib/api';
import { LIMITS } from '../../lib/schemas';
import type { RedemptionReceipt } from '../../types';
import { buildChatRequest } from './request';
import { randomId } from '../../lib/storage';
import { chatReducer, type ChatState, type UiMessage } from './chatReducer';
import { clearChat, loadChat, newChatId, saveChat } from './persistence';
import { streamChat, type DebugFailure } from './streamChat';
import { useLatest } from '../../lib/hooks';

interface ChatApi {
  state: ChatState;
  isStreaming: boolean;
  send: (text: string, contextRewardId?: string | null) => boolean;
  queueIntent: (text: string, contextRewardId?: string) => void;
  stop: () => void;
  retry: () => void;
  newChat: (contextRewardId?: string | null) => void;
  setContext: (rewardId: string | null) => void;
  markRedeemed: (key: string, receipt: RedemptionReceipt) => void;
  /** Dev-only switch that makes the next reply fail, to show error handling. */
  debugFail: DebugFailure | null;
  setDebugFail: (f: DebugFailure | null) => void;
}

const ChatContext = createContext<ChatApi | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(chatReducer, undefined, loadChat);
  const [debugFail, setDebugFail] = useState<DebugFailure | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useLatest(state);
  const debugRef = useLatest(debugFail);
  const intents = useRef<{ text: string; contextRewardId?: string }[]>([]);

  useEffect(() => {
    // Persist after streaming settles; during a stream, save at most every 400 ms.
    const id = window.setTimeout(() => saveChat(state), state.streamingId ? 400 : 0);
    return () => window.clearTimeout(id);
  }, [state]);

  useEffect(() => () => abortRef.current?.abort(), []);

  /** Streams one reply. `messages` is the history to send, ending with the user's message. */
  const run = useCallback(
    async (assistantId: string, messages: UiMessage[], contextRewardId: string | null) => {
      const s = stateRef.current;
      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;
      const fail = debugRef.current;
      if (fail) setDebugFail(null);
      const request = buildChatRequest(s.chatId, messages, contextRewardId);
      try {
        for await (const event of streamChat(request, { signal: controller.signal, debugFail: fail })) {
          const terminal = event.type === 'done' || event.type === 'error';
          if (terminal && abortRef.current === controller) abortRef.current = null;
          dispatch({ type: 'event', id: assistantId, event });
          if (event.type === 'done' && import.meta.env.DEV) {
            const m = event.metrics;
            console.info(
              `[concierge] ${event.requestId} ${event.promptVersion} ${event.provider}/${event.model} ttft=${m.ttftMs ?? '–'}ms total=${m.totalMs}ms tokens=${m.inputTokens}+${m.outputTokens}`,
            );
          }
          if (terminal) break;
        }
        if (controller.signal.aborted) dispatch({ type: 'stopped', id: assistantId });
      } catch (err) {
        if (abortRef.current === controller) abortRef.current = null;
        if (controller.signal.aborted) {
          dispatch({ type: 'stopped', id: assistantId });
          return;
        }
        const e =
          err instanceof ApiError
            ? err
            : new ApiError(
                0,
                'internal',
                'Something went wrong while the concierge was replying. Try again.',
              );
        const message =
          e.code === 'rate_limited' && e.retryAfterMs
            ? `You're sending messages quickly. Try again in ${Math.ceil(e.retryAfterMs / 1000)} seconds.`
            : e.status === 400 || e.code === 'bad_request'
              ? 'This message and its chat context could not be sent. Shorten your message, or start a New chat and ask again.'
              : e.message;
        dispatch({
          type: 'failed',
          id: assistantId,
          code: e.code,
          message,
          retryable: e.retryable || e.code === 'rate_limited',
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [stateRef, debugRef],
  );

  const send = useCallback(
    (text: string, contextRewardId = stateRef.current.contextRewardId): boolean => {
      const trimmed = text.trim().slice(0, LIMITS.messageChars);
      if (!trimmed || stateRef.current.streamingId || abortRef.current) return false;
      const now = new Date().toISOString();
      const assistantId = randomId('msg');
      const user: UiMessage = {
        id: randomId('msg'),
        role: 'user',
        contextRewardId,
        parts: [{ type: 'text', text: trimmed }],
        createdAt: now,
        status: 'done',
        steps: [],
      };
      dispatch({ type: 'send', user, assistantId, now });
      if (contextRewardId !== stateRef.current.contextRewardId)
        dispatch({ type: 'setContext', rewardId: contextRewardId });
      void run(assistantId, [...stateRef.current.messages, user], contextRewardId);
      return true;
    },
    [run, stateRef],
  );

  const drainIntents = useCallback(() => {
    const intent = intents.current[0];
    if (intent && send(intent.text, intent.contextRewardId)) intents.current.shift();
  }, [send]);

  const queueIntent = useCallback(
    (text: string, contextRewardId?: string) => {
      if (!text.trim()) return;
      intents.current.push({ text, contextRewardId });
      drainIntents();
    },
    [drainIntents],
  );

  useEffect(() => {
    if (!state.streamingId) drainIntents();
  }, [drainIntents, state.streamingId]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const retry = useCallback(() => {
    if (stateRef.current.streamingId || abortRef.current) return;
    const msgs = stateRef.current.messages;
    const user = msgs.findLast((message) => message.role === 'user');
    if (!user) return;
    const assistantId = randomId('msg');
    dispatch({ type: 'retry', assistantId, now: new Date().toISOString() });
    void run(
      assistantId,
      msgs,
      user.contextRewardId === undefined ? stateRef.current.contextRewardId : user.contextRewardId,
    );
  }, [run, stateRef]);

  const newChat = useCallback((contextRewardId: string | null = null) => {
    abortRef.current?.abort();
    abortRef.current = null;
    intents.current = [];
    clearChat();
    dispatch({ type: 'reset', chatId: newChatId(), contextRewardId });
  }, []);

  const setContext = useCallback((rewardId: string | null) => dispatch({ type: 'setContext', rewardId }), []);
  const markRedeemed = useCallback(
    (key: string, receipt: RedemptionReceipt) => dispatch({ type: 'redeemed', key, receipt }),
    [],
  );

  const api = useMemo<ChatApi>(
    () => ({
      state,
      isStreaming: state.streamingId !== null,
      send,
      queueIntent,
      stop,
      retry,
      newChat,
      setContext,
      markRedeemed,
      debugFail,
      setDebugFail,
    }),
    [state, send, queueIntent, stop, retry, newChat, setContext, markRedeemed, debugFail],
  );
  return <ChatContext.Provider value={api}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatApi {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}
