/**
 * One reward on the Reach wall (FR-01: what the balance covers). A link to the reward whose mosaic is
 * in ledger ink until the slider's balance covers it, then flips to colour after `delay` so a jump
 * lights the wall in order. Memoised: dragging the slider re-renders the wall on every step.
 */
import { memo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { MosaicArt } from '../../../components/mosaic/MosaicArt';
import { formatPoints } from '../../../lib/format';
import type { Reward } from '../../../types';
import s from './Reach.module.css';

export const WallTile = memo(function WallTile({
  r,
  lit,
  delay,
}: {
  r: Reward;
  lit: boolean;
  delay: number;
}) {
  const [hot, setHot] = useState(false);
  return (
    <li
      className={`${lit ? s.lit : ''} ${r.inStock ? '' : s.oos}`}
      style={{ '--d': `${delay}ms` } as CSSProperties}
    >
      <Link
        to={`/rewards/${r.id}`}
        aria-label={`${r.name}, ${formatPoints(r.pointsCost)} points${r.inStock ? '' : ', out of stock'}`}
        onPointerEnter={() => setHot(true)}
        onPointerLeave={() => setHot(false)}
        onFocus={() => setHot(true)}
        onBlur={() => setHot(false)}
      >
        <MosaicArt
          reward={r}
          scheme={lit ? undefined : 'ink'}
          cols={10}
          rows={8}
          burst={hot && lit}
          flipDelay={delay}
          label=""
        />
        <span className={s.wallPts}>{r.inStock ? formatPoints(r.pointsCost) : 'Out of stock'}</span>
      </Link>
    </li>
  );
});
