import type { CSSProperties } from 'react';
import { formatPoints } from '../../lib/format';
import s from './Odometer.module.css';

/**
 * Rolling digits: each digit is a 0–9 strip moved into place, so a balance change rolls like a meter.
 * Pass `from` to roll in from an earlier figure on mount (after a redemption, say); the ones column
 * moves first and the higher columns follow.
 *
 * The figure itself is one real text run ("48,250") that sets the width and carries the text; the
 * strips are drawn on top from CSS-generated content in an aria-hidden layer, so no stray "0 1 2 …"
 * ever reaches the accessibility tree or a link's visible-text check. By default the whole thing is
 * aria-hidden and the caller provides the accessible text; pass `announce` when the figure should
 * be read as part of its parent's name (a link whose visible text is the balance, for instance).
 */
export function Odometer({
  value,
  from,
  announce = false,
}: {
  value: number;
  from?: number;
  announce?: boolean;
}) {
  const text = formatPoints(value);
  const chars = text.split('');
  const digits = chars.filter((c) => /\d/.test(c)).length;
  const fromDigits = from === undefined ? null : String(Math.abs(Math.round(from)));
  let seen = 0;
  return (
    <span className={s.odo} aria-hidden={announce ? undefined : true}>
      <span className={s.value}>{text}</span>
      <span className={s.reels} aria-hidden="true">
        {chars.map((c, i) => {
          if (!/\d/.test(c)) return <span key={`s${i}`} className={s.sep} data-c={c} />;
          // Key from the right so the ones column stays the ones column when the length changes.
          const pos = digits - seen++;
          const start = fromDigits ? Number(fromDigits[fromDigits.length - pos] ?? 0) : null;
          const style = {
            transform: `translateY(${-Number(c) * 10}%)`,
            '--from': start === null ? undefined : `${-start * 10}%`,
            '--k': pos - 1,
          } as CSSProperties;
          return (
            <span key={`d${pos}`} className={s.digit}>
              <span className={`${s.strip} ${start === null ? '' : s.roll}`} style={style} />
            </span>
          );
        })}
      </span>
    </span>
  );
}
