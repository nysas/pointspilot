import { beforeEach, expect, it } from 'vitest';
import { initialChatState, type UiMessage } from '../../src/features/chat/chatReducer';
import { clearChat, loadChat, loadDraft, saveChat, saveDraft } from '../../src/features/chat/persistence';

const contact = '4111 1111 1111 1111, qa@example.test, +91 98765 43210 and bearer test-token-123';
const message: UiMessage = {
  id: 'user123',
  role: 'user',
  status: 'done',
  steps: [],
  createdAt: '',
  parts: [{ type: 'text', text: contact }],
};

beforeEach(() => localStorage.clear());

it('masks stored drafts and message text, strips traces, and clears both keys', () => {
  saveDraft(contact);
  saveChat({
    ...initialChatState('test_chat'),
    messages: [
      {
        ...message,
        steps: [{ id: 'tool', name: 'getWallet', input: 'private trace' }],
      },
    ],
  });
  const raw = localStorage.getItem('pp.chat.v1') ?? '';
  expect(raw).not.toMatch(/4111|example|98765|test-token|private trace/);
  expect(loadDraft()).toBe('[redacted card], [redacted email], [redacted phone] and [redacted credential]');
  expect(loadChat().messages[0]?.parts[0]).toEqual({ type: 'text', text: loadDraft() });
  clearChat();
  expect(localStorage.getItem('pp.chat.v1')).toBeNull();
  expect(localStorage.getItem('pp.draft.v1')).toBeNull();
});

it('loads old reference-only receipts and restores full snapshots without using live wallet state', () => {
  const redeemed = {
    old: 'old_ref',
    current: {
      reference: 'receipt_2',
      quantity: 2,
      pointsDebited: 37_000,
      balanceBefore: 48_250,
      balanceAfter: 11_250,
    },
  };
  saveChat({ ...initialChatState('test_chat'), redeemed });
  expect(loadChat().redeemed).toEqual(redeemed);
});

it('redacts legacy text on read while retaining ordinary numbers that fail Luhn', () => {
  const state = initialChatState('test_chat');
  localStorage.setItem('pp.chat.v1', JSON.stringify({ ...state, messages: [message] }));
  localStorage.setItem('pp.draft.v1', JSON.stringify('4111 1111 1111 1112'));
  expect(loadDraft()).toBe('4111 1111 1111 1112');
  expect(loadChat().messages[0]?.parts[0]).toMatchObject({
    text: expect.stringContaining('[redacted card]'),
  });
});
