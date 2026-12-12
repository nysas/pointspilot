import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { Composer } from '../../src/components/chat/Composer';
import { ChatProvider, useChat } from '../../src/features/chat/ChatProvider';
import { ApiError } from '../../src/lib/api';
import { streamChat } from '../../src/features/chat/streamChat';
import { useDeepLinkPrompts } from '../../src/routes/concierge/useDeepLinkPrompts';
import type { ChatStreamEvent } from '../../src/types';

vi.mock('../../src/features/chat/streamChat', () => ({ streamChat: vi.fn() }));
vi.mock('../../src/features/catalog/queries', () => ({
  useReward: (id?: string) => ({ data: id ? { name: 'Air Fryer' } : undefined, isError: false }),
}));

const done: ChatStreamEvent = {
  type: 'done',
  requestId: 'test',
  promptVersion: 'v3',
  provider: 'mock',
  model: 'test',
  finishReason: 'stop',
  memory: [],
  metrics: { ttftMs: 12, totalMs: 45, inputTokens: 4, outputTokens: 3, totalTokens: 7 },
};

function Probe() {
  const chat = useChat();
  const navigate = useNavigate();
  const location = useLocation();
  useDeepLinkPrompts();
  return (
    <>
      <button onClick={() => chat.send('Start a general request')}>Start</button>
      <button onClick={() => navigate('/concierge?about=rw_1042')}>Link</button>
      <button onClick={() => chat.newChat()}>New chat</button>
      <output>{location.search || 'No parameters'}</output>
      {chat.state.messages.at(-1)?.error?.message && (
        <div role="alert">{chat.state.messages.at(-1)?.error?.message}</div>
      )}
      <Composer key={chat.state.chatId} streaming={chat.isStreaming} onSend={chat.send} onStop={chat.stop} />
    </>
  );
}

function mount() {
  localStorage.clear();
  render(
    <MemoryRouter initialEntries={['/concierge']}>
      <ChatProvider>
        <Probe />
      </ChatProvider>
    </MemoryRouter>,
  );
}

it('queues a reward intent during streaming and sends it once with explicit context', async () => {
  const calls = vi.mocked(streamChat);
  calls.mockReset();
  let completeFirst: () => void = () => {};
  const first = new Promise<void>((resolve) => {
    completeFirst = resolve;
  });
  calls.mockImplementationOnce(async function* () {
    await first;
    yield done;
  });
  calls.mockImplementationOnce(async function* () {
    yield done;
  });
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  fireEvent.click(screen.getByRole('button', { name: 'Link' }));
  expect(await screen.findByText('No parameters')).toBeInTheDocument();
  expect(calls).toHaveBeenCalledTimes(1);
  await act(async () => {
    completeFirst();
  });
  await waitFor(() => expect(calls).toHaveBeenCalledTimes(2));
  expect(calls.mock.calls[1]?.[0]).toMatchObject({
    contextRewardId: 'rw_1042',
    messages: [
      { role: 'user', parts: [{ type: 'text', text: 'Start a general request' }] },
      { role: 'user', parts: [{ type: 'text', text: expect.stringContaining('Air Fryer') }] },
    ],
  });
});

it('clears an unsent draft from the composer and storage when starting a new chat', () => {
  mount();
  const composer = screen.getByRole('textbox', { name: /message/i });
  fireEvent.change(composer, { target: { value: 'Send it to qa@example.test' } });
  expect(localStorage.getItem('pp.draft.v1')).toContain('[redacted email]');
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
  expect(screen.getByRole('textbox', { name: /message/i })).toHaveValue('');
  expect(localStorage.getItem('pp.draft.v1')).toBeNull();
});

it('offers a specific recovery when the server rejects the rebuilt request', async () => {
  vi.mocked(streamChat)
    .mockReset()
    .mockImplementationOnce(async function* () {
      yield* [];
      throw new ApiError(400, 'bad_request', 'Invalid request');
    });
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/shorten your message.*new chat/i);
});
