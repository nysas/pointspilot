/**
 * What the concierge's live region says (FR-04 accessibility): "replying" once while a reply streams,
 * then the finished reply with a note of any cards, table or proposal it showed, not every token.
 */
import { messageText, type UiMessage } from '../../features/chat/chatReducer';

function describeParts(m: UiMessage): string {
  const extra = m.parts
    .map((p) =>
      p.type === 'reward_cards'
        ? `${p.rewardIds.length} recommended ${p.rewardIds.length === 1 ? 'reward' : 'rewards'} shown`
        : p.type === 'comparison'
          ? 'A comparison table is shown'
          : p.type === 'redemption_proposal'
            ? 'A redemption proposal is shown. Review and confirm it to redeem'
            : '',
    )
    .filter(Boolean);
  return [messageText(m).slice(0, 400), ...extra].filter(Boolean).join('. ');
}

/** The announcement for the latest message, or '' when the user spoke last. */
export function replyAnnouncement(last: UiMessage | undefined): string {
  return !last || last.role !== 'assistant'
    ? ''
    : last.status === 'streaming'
      ? 'The concierge is replying.'
      : last.status === 'done'
        ? describeParts(last)
        : last.status === 'stopped'
          ? 'Reply stopped.'
          : (last.error?.message ?? 'The reply failed.');
}
