import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useRewardsByIds } from '../../features/catalog/queries';
import { useWallet } from '../../features/wallet/queries';
import { deliveryLabel, formatPoints } from '../../lib/format';
import { useMediaQuery } from '../../lib/hooks';
import type { RecommendationConstraints, Reward } from '../../types';
import { MosaicArt } from '../mosaic/MosaicArt';
import { CoverTiles } from '../ui/CoverTiles';
import { Points } from '../ui/Points';
import { Skeleton } from '../ui/Skeleton';
import s from './Parts.module.css';

/**
 * Recommendations, rendered from catalogue data by ID with the concierge's one-line reason each.
 * The model only chooses IDs and reasons; names, prices and stock come from the catalogue (grounding).
 */
export function RewardCardsPart({
  rewardIds,
  reasons,
  constraints,
}: {
  rewardIds: string[];
  reasons: Record<string, string>;
  constraints?: RecommendationConstraints;
}) {
  const q = useRewardsByIds(rewardIds);
  const wallet = useWallet();
  if (q.isPending) {
    return (
      <div className={s.picks} aria-busy="true" aria-label="Loading recommendations">
        {rewardIds.map((id) => (
          <Skeleton key={id} h={88} />
        ))}
      </div>
    );
  }
  if (q.isError) return <p className={s.missing}>These recommendations could not load. Try asking again.</p>;
  const chips = constraints
    ? [
        ...(constraints.maxPoints === undefined
          ? []
          : ['Budget ≤ ' + formatPoints(constraints.maxPoints) + ' pts']),
        ...(constraints.deadline ? ['By ' + constraints.deadline] : []),
        ...constraints.preferences,
      ]
    : [];
  return (
    <div className={s.part}>
      {chips.length > 0 && (
        <ul className={s.constraints} aria-label="Verified recommendation constraints">
          {chips.map((chip) => (
            <li key={chip}>{chip}</li>
          ))}
        </ul>
      )}
      <ul className={s.picks} aria-label="Recommended rewards">
        {q.data.map((r, i) => (
          <Pick key={r.id} r={r} i={i} why={reasons[r.id]} balance={wallet.data?.availablePoints} />
        ))}
      </ul>
      <p className={s.grounded} style={{ '--after': `${q.data.length * 90 + 250}ms` } as CSSProperties}>
        Price, stock and delivery checked against the catalogue for {q.data.map((r) => r.name).join(', ')}
      </p>
    </div>
  );
}

function Pick({ r, i, why, balance }: { r: Reward; i: number; why?: string; balance?: number }) {
  const hover = useMediaQuery('(hover: hover)');
  const [hot, setHot] = useState(false);
  const short = balance === undefined ? 0 : r.pointsCost - balance;
  return (
    <li style={{ '--d': `${i * 90}ms` } as CSSProperties}>
      <Link
        to={`/rewards/${r.id}`}
        className={`${s.pick} ${r.inStock ? '' : s.out}`}
        onPointerEnter={() => hover && setHot(true)}
        onPointerLeave={() => setHot(false)}
      >
        <span className={s.pickArt}>
          {hot ? (
            <MosaicArt reward={r} burst cols={12} rows={9} label="" />
          ) : (
            <img src={r.imageUrl} alt="" width={120} height={90} loading="lazy" />
          )}
        </span>
        <span className={s.pickBody}>
          <span className={s.k}>{r.brand}</span>
          <b className={s.pickName}>{r.name}</b>
          <span className={s.pickMeta}>
            <Points value={r.pointsCost} size="sm" />
            <span>{deliveryLabel(r.deliveryDays)}</span>
            {!r.inStock ? (
              <span className={s.short}>Out of stock</span>
            ) : balance === undefined ? null : short > 0 ? (
              <span className={s.short}>{formatPoints(short)} more needed</span>
            ) : (
              <span className={s.ok}>Within your balance</span>
            )}
          </span>
          {why && <span className={s.why}>{why}</span>}
          {balance !== undefined && r.inStock && <CoverTiles cover={balance / r.pointsCost} />}
        </span>
      </Link>
    </li>
  );
}
