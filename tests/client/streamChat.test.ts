import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from '../../src/features/chat/streamChat';
import { ApiError } from '../../src/lib/api';
import type { ChatRequest, ChatStreamEvent } from '../../src/types';

const REQ: ChatRequest = {
  chatId: 'chat_abcdef',
  messages: [{ role: 'user', parts: [{ type: 'text', text: 'hello' }] }],
};
const DONE = {
  type: 'done',
  requestId: 'req_1',
  promptVersion: 'concierge.v1',
  provider: 'mock',
  model: 'm',
  finishReason: 'stop',
  metrics: { ttftMs: 1, totalMs: 2, inputTokens: 3, outputTokens: 4, totalTokens: 7 },
  memory: [],
};
const sse = (...events: unknown[]) =>
  events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`);

function mockFetch(body: string[] | null, init: ResponseInit = { status: 200 }) {
  const stream = body
    ? new ReadableStream<Uint8Array>({
        start(c) {
          body.forEach((s) => c.enqueue(new TextEncoder().encode(s)));
          c.close();
        },
      })
    : null;
  const fn = vi.fn(() => Promise.resolve(new Response(stream, init)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function collect(signal = new AbortController().signal): Promise<ChatStreamEvent[]> {
  const out: ChatStreamEvent[] = [];
  for await (const e of streamChat(REQ, { signal })) out.push(e);
  return out;
}

afterEach(() => vi.unstubAllGlobals());

describe('streamChat', () => {
  it('posts the request with a session header and yields validated events', async () => {
    const fetch = mockFetch(sse({ type: 'token', text: 'Hi' }, DONE));
    const events = await collect();
    expect(events.map((e) => e.type)).toEqual(['token', 'done']);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/chat');
    expect(JSON.parse(init.body as string)).toEqual(REQ);
    expect(new Headers(init.headers).get('x-session-id')).toBeTruthy();
  });

  it('drops malformed JSON and events that fail the schema instead of rendering them', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetch(
      sse('{not json', { type: 'part', part: { type: 'reward_cards', rewardIds: ['DROP TABLE'] } }, DONE),
    );
    expect((await collect()).map((e) => e.type)).toEqual(['done']);
  });

  it('throws when the stream ends without done or error (cut off mid-reply)', async () => {
    mockFetch(sse({ type: 'token', text: 'Half' }));
    await expect(collect()).rejects.toMatchObject({ code: 'provider_error' });
  });

  it('turns an HTTP error body into an ApiError with the server message', async () => {
    mockFetch(
      [
        JSON.stringify({
          error: { code: 'rate_limited', message: 'Slow down a little.', retryAfterMs: 2000 },
        }),
      ],
      {
        status: 429,
        headers: { 'content-type': 'application/json' },
      },
    );
    const err = await collect().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 429,
      code: 'rate_limited',
      message: 'Slow down a little.',
      retryAfterMs: 2000,
    });
    expect((err as ApiError).retryable).toBe(true);
  });

  it('reports a network failure as an offline error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(collect()).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/could not reach/i),
    });
  });

  it('ends quietly when the user aborts', async () => {
    const ac = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        ac.abort();
        return Promise.reject(new DOMException('aborted', 'AbortError'));
      }),
    );
    await expect(collect(ac.signal)).resolves.toEqual([]);
  });
});
