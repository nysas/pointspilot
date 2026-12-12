import { LIMITS, REWARD_CATEGORIES } from '../lib/schemas';
import { CATEGORY_LABELS } from '../lib/format';
import type { Reward, RewardPage, RewardQuery, RewardSort } from '../types';
import { REWARDS } from './data/rewards';

const rewardsById = new Map(REWARDS.map((reward) => [reward.id, reward]));
export const getReward = (id: string) => rewardsById.get(id);

const searchable = new Map(
  REWARDS.map((reward) => [
    reward.id,
    [reward.name, reward.brand, reward.description, CATEGORY_LABELS[reward.category], ...reward.tags]
      .join(' ')
      .toLowerCase(),
  ]),
);

const compare: Record<RewardSort, (a: Reward, b: Reward) => number> = {
  featured: (a, b) => Number(b.inStock) - Number(a.inStock),
  'points-asc': (a, b) => a.pointsCost - b.pointsCost,
  'points-desc': (a, b) => b.pointsCost - a.pointsCost,
  value: (a, b) => b.cashValueInr / b.pointsCost - a.cashValueInr / a.pointsCost,
  name: (a, b) => a.name.localeCompare(b.name, 'en-IN'),
};

export function findRewards(query: RewardQuery) {
  if (query.ids) return query.ids.flatMap((id) => getReward(id) ?? []);
  const words = query.query?.toLowerCase().split(/\s+/) ?? [];
  return REWARDS.filter(
    (reward) =>
      (!query.category || reward.category === query.category) &&
      (query.minPoints === undefined || reward.pointsCost >= query.minPoints) &&
      (query.maxPoints === undefined || reward.pointsCost <= query.maxPoints) &&
      (query.inStock === undefined || reward.inStock === query.inStock) &&
      (query.maxDeliveryDays === undefined || reward.deliveryDays <= query.maxDeliveryDays) &&
      words.every((word) => searchable.get(reward.id)?.includes(word)),
  ).sort(compare[query.sort ?? 'featured']);
}

export function rewardPage(query: RewardQuery): RewardPage {
  const { category, page = 1, pageSize = LIMITS.pageSizeDefault } = query;
  const matches = findRewards({ ...query, category: undefined });
  const categoryCounts = Object.fromEntries(
    REWARD_CATEGORIES.map((key) => [key, matches.filter((reward) => reward.category === key).length]),
  ) as RewardPage['categoryCounts'];
  if (query.ids) return { items: matches, total: matches.length, page: 1, pageSize, categoryCounts };
  const items = category ? matches.filter((reward) => reward.category === category) : matches;
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
    categoryCounts,
  };
}

export const summarizeReward = ({
  id,
  name,
  brand,
  category,
  pointsCost,
  cashValueInr,
  inStock,
  deliveryDays,
  tags,
}: Reward) => ({ id, name, brand, category, pointsCost, cashValueInr, inStock, deliveryDays, tags });
