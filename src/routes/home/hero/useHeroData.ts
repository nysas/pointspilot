/**
 * The hero's data (FR-01): the balance facts both copy layers print, and the nine koi in the pond,
 * each one a real in-stock reward labelled with its price against the balance.
 */
import { useMemo } from 'react';
import type { KoiLabel } from '../../../components/mosaic/Pond';
import type { KoiSpec, KoiVariety } from '../../../components/mosaic/koi';
import { useWallet } from '../../../features/wallet/queries';
import { formatPoints } from '../../../lib/format';
import type { ExpiringPoints, UserWallet } from '../../../types';
import { expiringTotal, nextExpiry, useAllRewards } from '../shared';

const VARIETY: KoiVariety[] = ['hi', 'kohaku', 'hi', 'ogon', 'tancho', 'showa', 'kohaku', 'hi', 'ogon'];

export interface HeroFacts {
  w: UserWallet | undefined;
  walletError: boolean;
  within: number | undefined;
  inStock: number | undefined;
  total: number | undefined;
  expiring: number;
  soon: ExpiringPoints | undefined;
}

export function useHeroData(): { facts: HeroFacts; koi: KoiSpec[]; labels: Record<string, KoiLabel> } {
  const wallet = useWallet();
  const all = useAllRewards();
  const w = wallet.data;
  const items = useMemo(() => all.data?.items ?? [], [all.data]);
  const inStock = useMemo(() => items.filter((r) => r.inStock), [items]);
  const facts: HeroFacts = {
    w,
    walletError: wallet.isError,
    within: w && all.data ? inStock.filter((r) => r.pointsCost <= w.availablePoints).length : undefined,
    inStock: all.data ? inStock.length : undefined,
    total: all.data?.total,
    expiring: expiringTotal(w),
    soon: nextExpiry(w),
  };

  // Nine koi, spread across the price range so some are covered and some are a stretch.
  const pondRewards = useMemo(() => {
    if (inStock.length === 0) return [];
    const step = Math.max(1, Math.floor(inStock.length / 9));
    return inStock.filter((_, i) => i % step === 0).slice(0, 9);
  }, [inStock]);
  const koi = useMemo<KoiSpec[]>(() => {
    const vw = typeof window === 'undefined' ? 1280 : window.innerWidth;
    const scale = vw < 700 ? 0.5 : Math.min(1.15, vw / 1440);
    return pondRewards.map((r, i) => ({
      id: r.id,
      variety: VARIETY[i % VARIETY.length] ?? 'hi',
      length: Math.round((290 - i * 14) * scale),
    }));
  }, [pondRewards]);
  const labels = useMemo(() => {
    const out: Record<string, KoiLabel> = {};
    for (const r of pondRewards) {
      const short = w ? r.pointsCost - w.availablePoints : 0;
      out[r.id] = {
        title: r.name,
        meta:
          short > 0
            ? `${formatPoints(r.pointsCost)} pts, ${formatPoints(short)} more needed`
            : `${formatPoints(r.pointsCost)} pts, within your balance`,
      };
    }
    return out;
  }, [pondRewards, w]);

  return { facts, koi, labels };
}
