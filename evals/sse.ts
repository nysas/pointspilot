import { ChatStreamEventSchema } from '../src/lib/schemas';
import type { ChatPart, ChatStreamEvent } from '../src/types';

export async function readEvents(response: Response): Promise<ChatStreamEvent[]> {
  if (!response.ok) throw new Error(`Expected SSE response, received HTTP ${response.status}`);
  if (!response.headers.get('content-type')?.startsWith('text/event-stream'))
    throw new Error('Missing SSE content type');
  return (await response.text())
    .trim()
    .split(/\r?\n\r?\n/)
    .map((frame) => {
      const [event, data, ...extra] = frame.split(/\r?\n/);
      if (!event?.startsWith('event: ') || !data?.startsWith('data: ') || extra.length)
        throw new Error('Invalid SSE frame');
      const decoded = ChatStreamEventSchema.parse(JSON.parse(data.slice(6)));
      if (decoded.type !== event.slice(7)) throw new Error('SSE event and payload types do not match');
      return decoded;
    });
}

export function transcriptParts(events: ChatStreamEvent[]) {
  const parts: ChatPart[] = [];
  for (const event of events) {
    if (event.type === 'part') parts.push(event.part);
    if (event.type !== 'token') continue;
    const previous = parts.at(-1);
    if (previous?.type === 'text') previous.text += event.text;
    else parts.push({ type: 'text', text: event.text });
  }
  return parts;
}
