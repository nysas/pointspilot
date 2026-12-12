import { useState } from 'react';
import { formatPoints } from '../../lib/format';
import s from './BalanceDelta.module.css';

/**
 * A small "−18,500" tile that drops beside a balance when it changes, then sinks away: an inline
 * confirmation instead of a toast. Decorative (aria-hidden); the balance's own text carries the change.
 * `initial` shows a delta on mount, for a page opened straight after a redemption.
 */
export function BalanceDelta({
  value,
  initial,
  className = '',
}: {
  value: number | undefined;
  initial?: number;
  className?: string;
}) {
  const [seen, setSeen] = useState(value);
  const [delta, setDelta] = useState(() => (initial ? { d: initial, n: 0 } : null));
  // Render-phase comparison: a change of balance queues one chip, keyed so each change replays.
  if (value !== seen) {
    setSeen(value);
    if (value !== undefined && seen !== undefined && value !== seen)
      setDelta((p) => ({ d: value - seen, n: (p?.n ?? 0) + 1 }));
  }
  if (!delta || delta.d === 0) return null;
  return (
    <span
      key={delta.n}
      className={`${s.delta} ${delta.d < 0 ? s.down : s.up} ${className}`}
      aria-hidden="true"
    >
      <i />
      {delta.d < 0 ? '−' : '+'}
      {formatPoints(Math.abs(delta.d))}
    </span>
  );
}
