import type { ChatStreamEvent, LlmCallRecord } from '../../types';
import { elapsedMs } from './metrics';

export function createChatStream(
  emit: (event: ChatStreamEvent) => Promise<void>,
  signal: AbortSignal,
  call: LlmCallRecord,
  startedMs: number,
) {
  let shownText = '';
  let sentPart = false;

  function markContent() {
    call.firstContentMs ??= elapsedMs(startedMs);
    call.ttftMs = call.firstContentMs;
  }

  async function token(text: string) {
    if (!text) return;
    signal.throwIfAborted();
    if (text.trim()) markContent();
    await emit({ type: 'token', text });
    shownText += text;
  }

  async function paragraph(text: string) {
    if (!text.trim()) return;
    const tail = shownText.match(/[ \t]*(?:\n\s*)?$/u)?.[0] ?? '';
    const breaks = tail.match(/\n/gu)?.length ?? 0;
    await token((shownText.trim() ? '\n'.repeat(Math.max(0, 2 - breaks)) : '') + text.trimStart());
  }

  return {
    emit,
    get text() {
      return shownText;
    },
    get sentToken() {
      return Boolean(shownText.trim());
    },
    get sentPart() {
      return sentPart;
    },
    providerToken(text: string) {
      if (text) call.firstTokenMs ??= elapsedMs(startedMs);
    },
    token,
    paragraph,
    async note(text: string) {
      const normalized = text.replace(/\s+/gu, ' ').trim().toLowerCase();
      if (normalized && !shownText.replace(/\s+/gu, ' ').toLowerCase().includes(normalized))
        await paragraph(text);
    },
    async part(part: Extract<ChatStreamEvent, { type: 'part' }>['part']) {
      signal.throwIfAborted();
      markContent();
      await emit({ type: 'part', part });
      sentPart = true;
    },
  };
}

export type ChatStream = ReturnType<typeof createChatStream>;
