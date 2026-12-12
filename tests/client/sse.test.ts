import { describe, expect, it } from 'vitest';
import { createSseParser, readSse, type SseFrame } from '../../src/lib/sse';

function parse(chunks: string[]): SseFrame[] {
  const out: SseFrame[] = [];
  const p = createSseParser((f) => out.push(f));
  chunks.forEach((c) => p.push(c));
  p.flush();
  return out;
}

describe('createSseParser', () => {
  it('reads one frame per blank line', () => {
    expect(parse(['data: {"a":1}\n\ndata: {"b":2}\n\n'])).toEqual([
      { event: 'message', data: '{"a":1}' },
      { event: 'message', data: '{"b":2}' },
    ]);
  });

  it('joins a frame split across chunks, even mid-line', () => {
    expect(parse(['da', 'ta: {"text":"he', 'llo"}\n', '\n'])).toEqual([
      { event: 'message', data: '{"text":"hello"}' },
    ]);
  });

  it('handles CRLF and lone CR line endings', () => {
    expect(parse(['event: token\r\ndata: x\r\n\r\ndata: y\r\r'])).toEqual([
      { event: 'token', data: 'x' },
      { event: 'message', data: 'y' },
    ]);
  });

  it('skips comments and keep-alives', () => {
    expect(parse([': ping\n\n', 'data: z\n\n'])).toEqual([{ event: 'message', data: 'z' }]);
  });

  it('joins multi-line data with newlines', () => {
    expect(parse(['data: one\ndata: two\n\n'])).toEqual([{ event: 'message', data: 'one\ntwo' }]);
  });

  it('flushes a final frame with no trailing blank line', () => {
    expect(parse(['data: last'])).toEqual([{ event: 'message', data: 'last' }]);
  });
});

describe('readSse', () => {
  it('yields frames from a byte stream, including multi-byte characters split across chunks', async () => {
    const bytes = new TextEncoder().encode('data: नमस्ते\n\n');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 9));
        c.enqueue(bytes.slice(9));
        c.close();
      },
    });
    const frames: SseFrame[] = [];
    for await (const f of readSse(body)) frames.push(f);
    expect(frames).toEqual([{ event: 'message', data: 'नमस्ते' }]);
  });
});
