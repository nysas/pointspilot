/** POST /api/chat and yield validated stream events. The only fetch for the chat feature. */
import { ApiError, OFFLINE_MESSAGE, apiHeaders, errorFromResponse } from '../../lib/api';
import { ChatStreamEventSchema } from '../../lib/schemas';
import { readSse } from '../../lib/sse';
import type { ChatRequest, ChatStreamEvent } from '../../types';

export type DebugFailure = 'provider' | 'timeout' | 'midstream';

export interface StreamOptions {
  signal: AbortSignal;
  /** Dev-only: ask the server to fail this reply. */
  debugFail?: DebugFailure | null;
}

export async function* streamChat(req: ChatRequest, opts: StreamOptions): AsyncGenerator<ChatStreamEvent> {
  const headers = apiHeaders({ 'content-type': 'application/json', accept: 'text/event-stream' });
  if (opts.debugFail && import.meta.env.DEV) headers.set('x-debug-fail', opts.debugFail);

  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
      signal: opts.signal,
    });
  } catch (err) {
    if (opts.signal.aborted) return;
    if (err instanceof DOMException && err.name === 'AbortError') return;
    throw new ApiError(0, 'internal', OFFLINE_MESSAGE);
  }
  if (!res.ok) throw await errorFromResponse(res);
  if (!res.body) throw new ApiError(res.status, 'internal', 'The reply did not arrive. Please try again.');

  let finished = false;
  for await (const frame of readSse(res.body, opts.signal)) {
    let data: unknown;
    try {
      data = JSON.parse(frame.data);
    } catch {
      continue;
    }
    const parsed = ChatStreamEventSchema.safeParse(data);
    if (!parsed.success) {
      if (import.meta.env.DEV)
        console.warn('[chat] dropped an invalid stream event', frame, parsed.error.issues);
      continue;
    }
    if (parsed.data.type === 'done' || parsed.data.type === 'error') finished = true;
    yield parsed.data;
  }
  if (!finished && !opts.signal.aborted) {
    throw new ApiError(0, 'provider_error', 'The reply was cut off. Try again.');
  }
}
