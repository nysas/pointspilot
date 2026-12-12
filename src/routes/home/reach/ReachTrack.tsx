/**
 * The Reach slider's track (FR-01: what the balance covers): a native range input over a row of
 * tiles that fill as the value rises, a notch for every reward in stock, and a "Your balance" marker.
 * Only the input is exposed to assistive tech; its value text says how many rewards are in reach.
 */
import type { CSSProperties, KeyboardEvent } from 'react';
import { formatPointsLabel } from '../../../lib/format';
import type { Reward } from '../../../types';
import s from './Reach.module.css';

const TRACK_TILES = 30;

interface Props {
  value: number;
  /** Where the value last was, so tiles light in the order the slider passed them. */
  from: number;
  up: boolean;
  live: boolean;
  max: number;
  bal: number | undefined;
  stock: Reward[];
  /** Rewards in stock within `value`. */
  n: number;
  onPointerDown: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  onChange: (raw: number) => void;
}

export function ReachTrack({
  value,
  from,
  up,
  live,
  max,
  bal,
  stock,
  n,
  onPointerDown,
  onKeyDown,
  onChange,
}: Props) {
  const pct = value / max;
  const fromPct = from / max;
  const atBal = bal === undefined || value === bal;
  return (
    <div
      className={`${s.reachTrack} ${live ? s.live : ''}`}
      style={{ '--p': pct, '--you': (bal ?? 0) / max } as CSSProperties}
    >
      <div className={s.reachTicks} aria-hidden="true">
        {stock.map((r) => (
          <i
            key={r.id}
            className={r.pointsCost <= value ? s.on : ''}
            style={{ left: `${(r.pointsCost / max) * 100}%` }}
          />
        ))}
      </div>
      <div className={s.reachTiles} aria-hidden="true">
        {Array.from({ length: TRACK_TILES }, (_, i) => {
          const at = i / TRACK_TILES;
          const changed = at >= Math.min(fromPct, pct) && at < Math.max(fromPct, pct);
          const rank = up ? at - fromPct : fromPct - at;
          return (
            <i
              key={i}
              className={at < pct ? s.on : ''}
              style={{ '--d': changed ? `${Math.round(rank * TRACK_TILES * 22)}ms` : '0ms' } as CSSProperties}
            />
          );
        })}
      </div>
      {bal !== undefined && (
        <span className={`${s.reachYou} ${atBal ? s.here : ''}`} aria-hidden="true">
          Your balance
        </span>
      )}
      <input
        id="reach-range"
        type="range"
        min={0}
        max={max}
        step={1}
        value={value}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Try a points balance"
        aria-valuetext={`${formatPointsLabel(value)}, ${n} rewards within reach`}
      />
    </div>
  );
}
