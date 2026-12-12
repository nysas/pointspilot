import { formatInr, formatPoints } from '../../lib/format';
import { LIMITS, RichPartSchema } from '../../lib/schemas';
import type { ChatPart, Reward } from '../../types';
import { getReward } from '../catalog';
import { cardReason } from './reasons';

type RichPart = Exclude<ChatPart, { type: 'text' }>;
export type PartResult<Output> = { ok: true; output: Output; part: RichPart } | { ok: false; error: string };

export function rich<Output>(part: RichPart, output: Output): PartResult<Output> {
  const parsed = RichPartSchema.safeParse(part);
  if (!parsed.success) return { ok: false, error: 'The proposed display could not be validated.' };
  const display = parsed.data;
  const offered =
    display.type === 'reward_cards'
      ? display.rewardIds
      : display.type === 'redemption_proposal'
        ? [display.rewardId]
        : [];
  if (offered.some((id) => !getReward(id)?.inStock))
    return { ok: false, error: 'Choose only in-stock rewards for recommendations or redemption.' };
  if (display.type === 'comparison') {
    const stock = display.rows.find(({ label }) => label === 'In stock');
    if (
      display.rewardIds.some(
        (id, index) => getReward(id)?.inStock === false && stock?.values[index] !== 'Out of stock',
      )
    )
      return { ok: false, error: 'Label out-of-stock rewards in comparisons.' };
  }
  return { ok: true, output, part: display };
}

export function comparisonRows(rewards: Reward[], includeBestFor: boolean) {
  const rate = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return [
    { label: 'Points', values: rewards.map((reward) => formatPoints(reward.pointsCost)) },
    { label: 'Cash value', values: rewards.map((reward) => formatInr(reward.cashValueInr)) },
    {
      label: 'Value per point',
      values: rewards.map((reward) => rate.format(reward.cashValueInr / reward.pointsCost)),
    },
    {
      label: 'Delivery',
      values: rewards.map((reward) => (reward.deliveryDays ? `${reward.deliveryDays} days` : 'Instant')),
    },
    { label: 'In stock', values: rewards.map((reward) => (reward.inStock ? 'Yes' : 'Out of stock')) },
    ...(includeBestFor
      ? [
          {
            label: 'Best for',
            values: rewards.map((reward) =>
              cardReason(reward, rewards, undefined, false, false).slice(0, LIMITS.cellChars),
            ),
          },
        ]
      : []),
  ];
}
