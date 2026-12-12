import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Reward, RewardQuery } from '../../types';

export const rewardKeys = {
  all: ['rewards'] as const,
  list: (q: RewardQuery) => ['rewards', 'list', q] as const,
  detail: (id: string) => ['rewards', 'detail', id] as const,
  byIds: (ids: string[]) => ['rewards', 'ids', ids] as const,
};

/** Catalogue page. Keeps the previous page on screen while filters change, so results never flash empty. */
export function useRewards(q: RewardQuery) {
  return useQuery({
    queryKey: rewardKeys.list(q),
    queryFn: ({ signal }) => api.rewards(q, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useReward(id: string | undefined) {
  return useQuery({
    queryKey: rewardKeys.detail(id ?? ''),
    queryFn: ({ signal }) => api.reward(id ?? '', signal),
    enabled: !!id,
    staleTime: 60_000,
  });
}

/**
 * Rewards by ID, in the given order. The concierge's cards and tables render from catalogue data,
 * never from model text (brief §5.2, grounding).
 */
export function useRewardsByIds(ids: string[]) {
  return useQuery({
    queryKey: rewardKeys.byIds(ids),
    queryFn: async ({ signal }) => {
      const page = await api.rewards({ ids, pageSize: Math.max(ids.length, 1) }, signal);
      const byId = new Map(page.items.map((r) => [r.id, r]));
      return ids.map((id) => byId.get(id)).filter((r): r is Reward => !!r);
    },
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
  });
}

/** Featured rewards for the home page. */
export function useFeatured(count = 8) {
  return useQuery({
    queryKey: rewardKeys.list({ sort: 'featured', pageSize: count, inStock: true }),
    queryFn: ({ signal }) => api.rewards({ sort: 'featured', pageSize: count, inStock: true }, signal),
    staleTime: 5 * 60_000,
  });
}
