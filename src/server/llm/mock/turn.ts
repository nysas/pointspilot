import type { ToolInput, ToolOutput } from '../../chat/tools';
import { cardReason } from '../../chat/reasons';
import { z } from 'zod';
import { RewardSchema } from '../../../lib/schemas';
import type { ToolName } from '../../../types';
import { recommendationConstraints } from '../../chat/constraints';
import type { ModelMessage, ModelRequest } from '../types';

const candidateSchema = RewardSchema.pick({
  id: true,
  name: true,
  category: true,
  pointsCost: true,
  inStock: true,
  description: true,
  tags: true,
  cashValueInr: true,
  deliveryDays: true,
}).partial({ description: true });
const candidatesSchema = z.array(candidateSchema);
const walletSchema = z.object({
  availablePoints: z.number(),
  expiringSoon: z.array(z.object({ points: z.number(), expiresOn: z.string() })),
}) satisfies z.ZodType<Pick<ToolOutput<'getWallet'>, 'availablePoints' | 'expiringSoon'>>;

type Result = Extract<ModelMessage, { role: 'tool' }>;
export type Decision = { text?: string; tools?: { name: ToolName; input: unknown }[]; refusal?: boolean };
export function call<Name extends ToolName>(
  name: Name,
  ...args: Record<string, never> extends ToolInput<Name>
    ? [input?: ToolInput<Name>]
    : [input: ToolInput<Name>]
) {
  return { name, input: args[0] ?? {} };
}
export const calls = (...tools: NonNullable<Decision['tools']>): Decision => ({ tools });

export function mockTurn(request: ModelRequest) {
  const { latestText, lastRewardIds, historicalRewards, contextRewardId, preferences } = request.context;
  const text = latestText.toLowerCase().replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const hindi = /[\u0900-\u097f]/u.test(text);
  const say = (english: string, translation: string) => ({ text: hindi ? translation : english });
  const current = request.messages.slice(request.messages.findLastIndex((turn) => turn.role === 'user') + 1);
  const results = current.filter((turn): turn is Result => turn.role === 'tool');
  const all = (name: ToolName) => results.filter((turn) => turn.name === name);
  const last = (name: ToolName) => all(name).at(-1);
  const searches = all('searchCatalog');
  const found = (entry: Result | undefined) => candidatesSchema.safeParse(entry?.output).data ?? [];
  const wallet = walletSchema.safeParse(last('getWallet')?.output ?? request.context.prefetched?.wallet).data;
  const details = candidateSchema.safeParse(last('getRewardDetails')?.output).data;
  const constraints =
    request.context.constraints ?? recommendationConstraints([text], request.context.now ?? new Date());
  return {
    latestText,
    lastRewardIds,
    historicalRewards,
    contextRewardId,
    preferences,
    text,
    hindi,
    say,
    last,
    searches,
    found,
    wallet,
    details,
    prefetchedRewards: request.context.prefetched?.rewards,
    constraints,
    balance: wallet?.availablePoints ?? 0,
  };
}

export type MockTurn = ReturnType<typeof mockTurn>;
type Candidate = z.infer<typeof candidateSchema>;

export function present(candidates: Candidate[], { text, hindi, constraints }: MockTurn): Decision {
  return calls(
    call('presentRewards', {
      rewards: candidates
        .filter((reward) => reward.inStock)
        .slice(0, 4)
        .map((reward) => {
          const reason = cardReason(reward, candidates, constraints.topic, hindi, !!constraints.delivery);
          const forMother = /\b(?:mom|mum|mother)\b/iu.test(text) && reward.tags.includes('mother');
          return {
            rewardId: reward.id,
            reason:
              !hindi && forMother
                ? 'For your mother: ' + reason.charAt(0).toLowerCase() + reason.slice(1)
                : reason,
          };
        }),
    }),
  );
}

export function namedTarget(text: string) {
  const normalized = text
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const aliases = [
    [/एयर फ्रायर/u, 'air fryer'],
    [/रनिंग शूज़|दौड़ने के जूते/u, 'running shoes'],
    [/hot air balloon/i, 'hot air balloon'],
    [/air fryer/i, 'air fryer'],
  ] as const;
  const alias = aliases.find(([pattern]) => pattern.test(normalized));
  if (alias) return alias[1];
  return normalized
    .replace(/^.*?\b(?:redeem|order|return policy for|terms for|warranty for|details about)\s+/i, '')
    .replace(/^(?:(?:the|an?|one|two|three|four|five|[1-5])\s+)+/i, '')
    .replace(/\s+(?:please|for me|with my points|x\s*[1-5]|quantity\s*[1-5])\b.*$/i, '')
    .slice(0, 80);
}
