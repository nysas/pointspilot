import { describe, expect, it } from 'vitest';
import {
  appendText,
  chatReducer,
  initialChatState,
  messageText,
  toRequestMessages,
  type ChatState,
  type UiMessage,
} from '../../src/features/chat/chatReducer';
import type { ChatStreamEvent } from '../../src/types';

const NOW = '2026-12-10T10:00:00.000Z';
const user = (id: string, text: string): UiMessage => ({
  id,
  role: 'user',
  parts: [{ type: 'text', text }],
  createdAt: NOW,
  status: 'done',
  steps: [],
});
const done = (over: Partial<Extract<ChatStreamEvent, { type: 'done' }>> = {}): ChatStreamEvent => ({
  type: 'done',
  requestId: 'req_1',
  promptVersion: 'concierge.v1',
  provider: 'mock',
  model: 'pointspilot-scripted-v1',
  finishReason: 'stop',
  metrics: { ttftMs: 120, totalMs: 900, inputTokens: 400, outputTokens: 80, totalTokens: 480 },
  memory: ['Gift for mother', 'Likes cooking'],
  ...over,
});

function sent(): ChatState {
  return chatReducer(initialChatState('chat_abcdef'), {
    type: 'send',
    user: user('u1', 'A gift for my mother'),
    assistantId: 'a1',
    now: NOW,
  });
}
const ev = (s: ChatState, event: ChatStreamEvent) => chatReducer(s, { type: 'event', id: 'a1', event });

describe('chatReducer', () => {
  it('adds the user message and an empty streaming reply on send', () => {
    const s = sent();
    expect(s.messages.map((m) => [m.role, m.status])).toEqual([
      ['user', 'done'],
      ['assistant', 'streaming'],
    ]);
    expect(s.streamingId).toBe('a1');
  });

  it('joins tokens into one text part and starts a new one after a rich part', () => {
    let s = sent();
    s = ev(s, { type: 'token', text: 'Here are ' });
    s = ev(s, { type: 'token', text: 'three ideas.' });
    s = ev(s, { type: 'part', part: { type: 'reward_cards', rewardIds: ['rw_1042'], reasons: {} } });
    s = ev(s, { type: 'token', text: 'Want a comparison?' });
    const parts = s.messages[1]!.parts;
    expect(parts).toHaveLength(3);
    expect(parts[0]).toEqual({ type: 'text', text: 'Here are three ideas.' });
    expect(parts[1]!.type).toBe('reward_cards');
    expect(parts[2]).toEqual({ type: 'text', text: 'Want a comparison?' });
  });

  it('pairs tool calls with their results by id', () => {
    let s = sent();
    s = ev(s, { type: 'tool_call', id: 't1', name: 'searchCatalog', input: { query: 'cooking' } });
    s = ev(s, { type: 'tool_call', id: 't2', name: 'getWallet', input: {} });
    s = ev(s, { type: 'tool_result', id: 't2', name: 'getWallet', ok: true, output: { points: 1 }, ms: 4 });
    const steps = s.messages[1]!.steps;
    expect(steps[0]).toMatchObject({ id: 't1', name: 'searchCatalog' });
    expect(steps[0]!.ok).toBeUndefined();
    expect(steps[1]).toMatchObject({ id: 't2', ok: true, ms: 4 });
  });

  it('finishes on done: stores metrics and memory and clears streaming', () => {
    const s = ev(ev(sent(), { type: 'token', text: 'Hi' }), done());
    expect(s.streamingId).toBeNull();
    expect(s.messages[1]!.status).toBe('done');
    expect(s.messages[1]!.meta?.metrics.totalTokens).toBe(480);
    expect(s.memory).toEqual(['Gift for mother', 'Likes cooking']);
  });

  it('marks an aborted finish as stopped', () => {
    const s = ev(sent(), done({ finishReason: 'aborted' }));
    expect(s.messages[1]!.status).toBe('stopped');
  });

  it('keeps the partial reply when the user stops', () => {
    let s = ev(sent(), { type: 'token', text: 'Half a sent' });
    s = chatReducer(s, { type: 'stopped', id: 'a1' });
    expect(s.messages[1]!.status).toBe('stopped');
    expect(messageText(s.messages[1]!)).toBe('Half a sent');
    expect(s.streamingId).toBeNull();
  });

  it('records a stream error with its retry flag', () => {
    const s = ev(sent(), {
      type: 'error',
      requestId: 'req_1',
      code: 'provider_error',
      message: 'The model is not answering.',
      retryable: true,
    });
    expect(s.messages[1]!.status).toBe('error');
    expect(s.messages[1]!.error).toEqual({
      code: 'provider_error',
      message: 'The model is not answering.',
      retryable: true,
    });
    expect(s.streamingId).toBeNull();
  });

  it('retry replaces the failed reply with a fresh streaming one', () => {
    let s = chatReducer(sent(), { type: 'failed', id: 'a1', code: 'timeout', message: 'x', retryable: true });
    s = chatReducer(s, { type: 'retry', assistantId: 'a2', now: NOW });
    expect(s.messages.map((m) => m.id)).toEqual(['u1', 'a2']);
    expect(s.messages[1]!.status).toBe('streaming');
    expect(s.streamingId).toBe('a2');
  });

  it('keeps partial text and ordered cards visible on retry', () => {
    let s = ev(sent(), { type: 'token', text: 'Two picks:' });
    s = ev(s, {
      type: 'part',
      part: { type: 'reward_cards', rewardIds: ['rw_1043', 'rw_1042'], reasons: {} },
    });
    s = chatReducer(s, { type: 'failed', id: 'a1', code: 'timeout', message: 'x', retryable: true });
    const retried = chatReducer(s, { type: 'retry', assistantId: 'a2', now: NOW });
    expect(retried.messages[1]).toMatchObject({ id: 'a1', status: 'stopped', parts: s.messages[1]?.parts });
    expect(retried.messages[2]).toMatchObject({ id: 'a2', status: 'streaming' });
  });

  it('ignores events for a message that is not in the chat', () => {
    const s = sent();
    expect(chatReducer(s, { type: 'event', id: 'nope', event: { type: 'token', text: 'x' } })).toBe(s);
  });

  it('reset starts a new chat about a reward', () => {
    const s = chatReducer(sent(), { type: 'reset', chatId: 'chat_new123', contextRewardId: 'rw_1042' });
    expect(s).toMatchObject({ chatId: 'chat_new123', messages: [], contextRewardId: 'rw_1042', memory: [] });
  });

  it('remembers which proposal was redeemed', () => {
    const receipt = {
      reference: 'red_9',
      quantity: 2,
      pointsDebited: 37_000,
      balanceBefore: 48_250,
      balanceAfter: 11_250,
    };
    const s = chatReducer(sent(), { type: 'redeemed', key: 'a1:2', receipt });
    expect(s.redeemed).toEqual({ 'a1:2': receipt });
    expect(s.redeemed['a1:2']).not.toBe(receipt);
  });
});

describe('toRequestMessages', () => {
  it('sends finished turns only and drops empty text', () => {
    let s = ev(sent(), { type: 'token', text: 'Try the air fryer.' });
    s = ev(s, done());
    s = chatReducer(s, { type: 'send', user: user('u2', '  and cheaper? '), assistantId: 'a2', now: NOW });
    const req = toRequestMessages(s.messages);
    expect(req.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(req[1]!.parts).toEqual([{ type: 'text', text: 'Try the air fryer.' }]);
  });

  it('leaves out a failed reply with no content', () => {
    const s = chatReducer(sent(), {
      type: 'failed',
      id: 'a1',
      code: 'timeout',
      message: 'x',
      retryable: true,
    });
    expect(toRequestMessages(s.messages).map((m) => m.role)).toEqual(['user']);
  });
});

describe('appendText', () => {
  it('starts a text part when the list is empty', () => {
    expect(appendText([], 'a')).toEqual([{ type: 'text', text: 'a' }]);
  });
});
