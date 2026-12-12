/**
 * One featured reward in the strip (FR-01: featured rewards): picture, brand, name, price and
 * whether the balance covers it. The picture starts as a light image; once woken by hover or focus
 * it becomes the live mosaic and stays, bursting while it is the hot one.
 */
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { MosaicArt } from '../../../components/mosaic/MosaicArt';
import { formatPoints } from '../../../lib/format';
import type { Reward } from '../../../types';
import s from './Featured.module.css';

interface Props {
  r: Reward;
  /** Position in the strip, for the parallax offsets. */
  i: number;
  n: number;
  bal: number | undefined;
  woken: boolean;
  hot: boolean;
  onWake: (id: string) => void;
  onSleep: () => void;
}

export function StripItem({ r, i, n, bal, woken, hot, onWake, onSleep }: Props) {
  return (
    <Link
      to={`/rewards/${r.id}`}
      className={s.stripItem}
      style={
        {
          '--c': i / Math.max(1, n - 1),
          '--sp': i % 2 ? -120 : 80,
          '--y': i % 3,
        } as CSSProperties
      }
      onPointerEnter={() => onWake(r.id)}
      onPointerLeave={onSleep}
      onFocus={() => onWake(r.id)}
      onBlur={onSleep}
    >
      <span className={s.stripArt}>
        {woken ? (
          <MosaicArt reward={r} burst={hot} cols={16} rows={12} label="" />
        ) : (
          <img src={r.imageUrl} alt="" loading="lazy" decoding="async" width={400} height={300} />
        )}
      </span>
      <span className={s.stripMeta}>
        <span className={s.k}>{r.brand}</span>
        <b>{r.name}</b>
        <span className={s.stripPts}>
          {formatPoints(r.pointsCost)} <small>pts</small>
        </span>
        {bal !== undefined && (
          <span className={r.pointsCost <= bal ? s.ok : s.short}>
            {r.pointsCost <= bal ? 'Within your balance' : `${formatPoints(r.pointsCost - bal)} more needed`}
          </span>
        )}
      </span>
    </Link>
  );
}
