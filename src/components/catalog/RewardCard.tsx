import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CATEGORY_LABELS, deliveryLabel, formatInr, formatPoints, formatPointsLabel } from '../../lib/format';
import { useMediaQuery } from '../../lib/hooks';
import type { Reward } from '../../types';
import { MosaicArt } from '../mosaic/MosaicArt';
import { CoverTiles } from '../ui/CoverTiles';
import s from './RewardCard.module.css';

/**
 * One reward as a cell in a ruled grid: picture, brand, name, points (FR-02), and how close it is to the
 * balance. The picture is a pre-rendered webp; pointing at it (or focusing the link) swaps in the live
 * mosaic, which pulls its tiles apart.
 */
export function RewardCard({
  reward,
  balance,
  reason,
  eager = false,
  headingLevel = 3,
}: {
  reward: Reward;
  balance?: number;
  reason?: string;
  eager?: boolean;
  headingLevel?: 2 | 3 | 4;
}) {
  const hover = useMediaQuery('(hover: hover)');
  const [hot, setHot] = useState(false);
  const [armed, setArmed] = useState(false);
  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  const short = balance === undefined ? 0 : reward.pointsCost - balance;
  const wake = () => {
    if (!hover) return;
    setArmed(true);
    setHot(true);
  };

  return (
    <article
      className={`${s.tile} ${reward.inStock ? '' : s.out}`}
      onPointerEnter={wake}
      onPointerLeave={() => setHot(false)}
      onFocus={wake}
      onBlur={() => setHot(false)}
    >
      <div className={s.art}>
        <img
          src={reward.imageUrl}
          alt=""
          width={480}
          height={360}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : 'auto'}
        />
        {armed && (
          <MosaicArt
            reward={reward}
            cols={22}
            rows={16}
            burst={hot}
            scheme={reward.inStock ? undefined : 'ink'}
            label=""
            className={s.live}
          />
        )}
        {!reward.inStock && <span className={s.flag}>Out of stock</span>}
      </div>
      <div className={s.meta}>
        <p className={s.k}>
          <span>{reward.brand}</span>
          <span>{CATEGORY_LABELS[reward.category]}</span>
        </p>
        <H className={s.name}>
          <Link to={`/rewards/${reward.id}`} className={s.link}>
            {reward.name}
          </Link>
        </H>
        {reason && <p className={s.why}>{reason}</p>}
        <div className={s.foot}>
          <span className={s.pts}>
            <span className="sr-only">{formatPointsLabel(reward.pointsCost)}</span>
            <span aria-hidden="true">
              {formatPoints(reward.pointsCost)}
              <small>pts</small>
            </span>
          </span>
          <span className={`${s.state} ${!reward.inStock || short > 0 ? s.short : ''}`}>
            {!reward.inStock
              ? 'Out of stock'
              : balance === undefined
                ? ''
                : short > 0
                  ? `${formatPoints(short)} more needed`
                  : 'Within your balance'}
          </span>
        </div>
        {balance !== undefined && <CoverTiles cover={reward.inStock ? balance / reward.pointsCost : 0} />}
        <p className={s.fine}>
          <span>{deliveryLabel(reward.deliveryDays)}</span>
          <span>{formatInr(reward.cashValueInr)} value</span>
        </p>
      </div>
    </article>
  );
}
