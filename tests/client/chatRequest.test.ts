import { expect, it } from 'vitest';
import type { UiMessage } from '../../src/features/chat/chatReducer';
import { buildChatRequest } from '../../src/features/chat/request';
import { ChatRequestSchema, LIMITS } from '../../src/lib/schemas';

const msg = (id: number, role: UiMessage['role'], text: string): UiMessage => ({
  id: String(id),
  role,
  parts: [{ type: 'text', text }],
  status: 'done',
  steps: [],
  createdAt: '',
});

it('drops whole old turns before sending the 21st turn and keeps their ordered card references', () => {
  const messages = Array.from({ length: 40 }, (_, i) => msg(i, i % 2 ? 'assistant' : 'user', 'Earlier turn'));
  messages[1]?.parts.push({ type: 'reward_cards', rewardIds: ['rw_1043', 'rw_1042'], reasons: {} });
  messages.push(msg(40, 'user', 'Compare the first two'));
  const request = ChatRequestSchema.parse(buildChatRequest('chat_21turn', messages, 'rw_1042'));
  expect(request.messages).toHaveLength(39);
  expect(request.messages.at(-1)?.parts).toEqual(messages.at(-1)?.parts);
  expect(request.rewardAnchors).toEqual([['rw_1043', 'rw_1042']]);
  expect(request.contextRewardId).toBe('rw_1042');
});

it('bounds the JSON UTF-8 bytes and keeps cards from a failed turn when retrying', () => {
  const messages = Array.from({ length: 30 }, (_, i) =>
    msg(i, i % 2 ? 'assistant' : 'user', i % 2 ? '\u0000🚀'.repeat(10_000) : 'Earlier turn'),
  );
  messages.push(msg(30, 'user', 'Compare again'), {
    ...msg(31, 'assistant', 'Partial answer'),
    status: 'error',
    parts: [{ type: 'reward_cards', rewardIds: ['rw_1043', 'rw_1042'], reasons: {} }],
  });
  const request = ChatRequestSchema.parse(buildChatRequest('chat_21turn', messages, null));
  expect(request.messages.length).toBeLessThan(10);
  expect(new TextEncoder().encode(JSON.stringify(request)).length).toBeLessThanOrEqual(LIMITS.chatBodyBytes);
  expect(request.messages.at(-1)?.parts).toEqual(messages[30]?.parts);
  expect(request.rewardAnchors).toEqual([['rw_1043', 'rw_1042']]);
});

it('keeps a restored oversized current question within both the character and wire budgets', () => {
  const question = msg(41, 'user', 'Explain '.repeat(50_000));
  const request = ChatRequestSchema.parse(buildChatRequest('chat_21turn', [question], null));
  expect(request.messages[0]?.parts[0]).toEqual({
    type: 'text',
    text: 'Explain '.repeat(250),
  });
  expect(new TextEncoder().encode(JSON.stringify(request)).length).toBeLessThan(LIMITS.chatBodyBytes);
});
