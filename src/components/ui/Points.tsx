import { formatPoints, formatPointsLabel } from '../../lib/format';
import { Odometer } from './Odometer';
import s from './Points.module.css';

/**
 * Points, shown the same way everywhere: en-IN digits in heavy tabular numerals, then a quiet unit.
 * `rolling` animates changes digit by digit (used for the live balance).
 */
export function Points({
  value,
  size = 'md',
  unit = 'pts',
  rolling = false,
  className = '',
}: {
  value: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  unit?: 'pts' | 'points';
  rolling?: boolean;
  className?: string;
}) {
  return (
    <span className={`${s.points} ${s[size]} ${className}`}>
      <span className="sr-only">{formatPointsLabel(value)}</span>
      <span className={s.n} aria-hidden="true">
        {rolling ? <Odometer value={value} /> : formatPoints(value)}
      </span>
      <span className={s.unit} aria-hidden="true">
        {unit}
      </span>
    </span>
  );
}
