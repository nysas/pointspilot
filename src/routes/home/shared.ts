/**
 * Helpers more than one home section needs (FR-01): the one catalogue request that feeds the pond,
 * the wall and the counts, and the wallet sums behind every "expiring soon" figure.
 */
import { useRewards } from '../../features/catalog/queries';
import type { ExpiringPoints, UserWallet } from '../../types';

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

/** Every reward, cheapest first. The catalogue is small (44), so one request feeds the pond, wall and counts. */
export function useAllRewards() {
  return useRewards({ sort: 'points-asc', pageSize: 60 });
}

/** All points in the wallet that expire soon, summed. */
export const expiringTotal = (w: UserWallet | undefined): number =>
  w?.expiringSoon.reduce((n, e) => n + e.points, 0) ?? 0;

/** The batch of points that expires first. */
export const nextExpiry = (w: UserWallet | undefined): ExpiringPoints | undefined =>
  w ? [...w.expiringSoon].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0] : undefined;
