import { LIMITS } from '../../lib/schemas';
import type { ChatRequest } from '../../types';
import { toRequestMessages, type UiMessage } from './chatReducer';

/** Keep complete recent exchanges and ordered card IDs even when old prose has to drop out. */
export function buildChatRequest(
  chatId: string,
  messages: UiMessage[],
  contextRewardId: string | null,
): ChatRequest {
  const userIndex = messages.findLastIndex((message) => message.role === 'user');
  const history = toRequestMessages(messages.slice(0, userIndex + 1));
  const rewardAnchors = messages
    .flatMap(({ role, parts }) =>
      role === 'assistant'
        ? parts.flatMap((part) => (part.type === 'reward_cards' ? [part.rewardIds] : []))
        : [],
    )
    .slice(-LIMITS.rewardAnchorGroups);
  const latest = history.at(-1);
  const request: ChatRequest = {
    chatId,
    contextRewardId: contextRewardId ?? undefined,
    rewardAnchors,
    messages: latest ? [latest] : [],
  };
  const encoder = new TextEncoder();
  let end = history.length - 1;
  while (end > 0) {
    let start = end - 1;
    while (start >= 0 && history[start]?.role === 'assistant') start--;
    if (start < 0) break;
    const candidate = [...history.slice(start, end), ...request.messages];
    if (
      candidate.length > LIMITS.historyMessages ||
      encoder.encode(JSON.stringify({ ...request, messages: candidate })).length > LIMITS.chatBodyBytes
    )
      break;
    request.messages = candidate;
    end = start;
  }
  return request;
}
