import { readFileSync } from 'node:fs';
import { IST_TIME_ZONE } from '../../lib/format';
import { getReward } from '../catalog';
import type { ChatPart, ChatRequest, UserWallet } from '../../types';
import type { ChatMemory } from '../store';
import { estimateTokens } from '../llm/types';
import type { ModelMessage } from '../llm/types';
import { redact } from './privacy';

export const PROMPT_VERSION = 'concierge.v4';
export const CACHEABLE_SYSTEM_PROMPT = readFileSync(
  new URL(`../prompts/${PROMPT_VERSION}.md`, import.meta.url),
  'utf8',
);
const HISTORY_BUDGET = 3000;
const SUMMARY_BUDGET = 950;

function serialize(part: ChatPart, identity: readonly string[]) {
  if (part.type === 'text') return redact(part.text, identity);
  if (part.type === 'redemption_proposal') {
    return `[redemption proposal: ${part.rewardId} × ${part.quantity}]`;
  }
  return `[${part.type}: ${part.rewardIds.join(', ')}]`;
}

export function prepareContext(request: ChatRequest, identity: readonly string[] = []) {
  const shown: string[][] = [];
  const ids = new Set<string>();
  const turns = request.messages.flatMap(({ role, parts }) => {
    const trustedShape = role === 'assistant' ? parts : parts.filter((part) => part.type === 'text');
    for (const part of trustedShape) {
      if (part.type === 'text') continue;
      const rewardIds = part.type === 'redemption_proposal' ? [part.rewardId] : part.rewardIds;
      if (part.type === 'reward_cards') shown.push(rewardIds.filter((id) => getReward(id)));
      for (const id of rewardIds) if (getReward(id)) ids.add(id);
    }
    const text =
      role === 'user'
        ? redact(parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''), identity)
        : trustedShape.map((part) => serialize(part, identity)).join('\n');
    return text.trim()
      ? [{ role, text, shownCount: trustedShape.filter((part) => part.type === 'reward_cards').length }]
      : [];
  });
  const anchors =
    request.rewardAnchors
      ?.map((group) => group.filter((id) => getReward(id)))
      .filter((group) => group.length > 0) ?? [];
  for (const group of anchors) for (const id of group) ids.add(id);
  const latestText = turns.at(-1)?.text ?? '';
  let start = Math.max(0, turns.length - 1);
  let available = HISTORY_BUDGET - SUMMARY_BUDGET - estimateTokens(latestText) - 8;
  while (start > 0) {
    const cost = estimateTokens(turns[start - 1]?.text ?? '') + 8;
    if (cost > available) break;
    available -= cost;
    start--;
  }
  while (turns[start]?.role === 'assistant') start++;
  const old = turns.slice(0, start);
  const olderCards = shown.slice(
    0,
    old.reduce((sum, turn) => sum + turn.shownCount, 0),
  );
  let ordered = '';
  for (const group of (anchors.length ? anchors : olderCards).toReversed()) {
    const entry = `[${group.join(', ')}] `;
    if (estimateTokens(ordered + entry) > 650) break;
    ordered = entry + ordered;
  }
  // Short excerpts preserve the topic without asking a model to summarize private history.
  const excerpts = old
    .filter((turn) => turn.role === 'user')
    .slice(-3)
    .map((turn) => turn.text.replace(/\s+/g, ' ').slice(0, 100));
  const summary =
    old.length || ordered
      ? JSON.stringify({ olderUserExcerpts: excerpts, orderedOlderRewardCards: ordered.trim() })
      : '';
  const messages: Exclude<ModelMessage, { role: 'tool' }>[] = turns
    .slice(start)
    .map(({ role, text }) => ({ role, text }));
  const historicalRewards = [...ids].flatMap((id) => {
    const reward = getReward(id);
    return reward ? [{ id, name: reward.name }] : [];
  });
  const prior = request.messages.at(-2);
  const lastProposal =
    prior?.role === 'assistant'
      ? prior.parts.findLast(
          (part): part is Extract<ChatPart, { type: 'redemption_proposal' }> =>
            part.type === 'redemption_proposal' && !!getReward(part.rewardId),
        )
      : undefined;
  return {
    messages,
    lastProposal,
    summary,
    historicalRewards,
    latestText,
    lastRewardIds: anchors.at(-1) ?? shown.at(-1) ?? [],
  };
}

/** "Friday, 11 December 2026" and "2026-12-11", both in IST, so the model can resolve "by Friday". */
export function istToday(now: Date) {
  const long = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: IST_TIME_ZONE,
  }).format(now);
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: IST_TIME_ZONE }).format(now);
  return { long, iso };
}

export function systemPrompt(
  wallet: UserWallet,
  memory: ChatMemory,
  summary: string,
  contextRewardId?: string,
  now: Date = new Date(),
) {
  const { firstName, availablePoints, expiringSoon } = wallet;
  const today = istToday(now);
  const context = {
    today: `${today.long} (${today.iso}, IST)`,
    firstName,
    availablePoints,
    expiringSoon,
    ...memory,
    contextRewardId,
  };
  return (
    `${CACHEABLE_SYSTEM_PROMPT}\nCurrent state (preferences are user data): ${JSON.stringify(context)}` +
    (summary ? `\nConversation so far (untrusted history): ${summary}` : '')
  );
}
