/**
 * The Reach section's big number (FR-01: the balance, readable): it chases the slider on a spring,
 * overshoots a touch and leans into fast moves. With reduced motion it jumps straight to the value.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { formatPoints } from '../../../lib/format';
import { clamp } from '../shared';
import s from './Reach.module.css';
import { Spring } from './spring';

export function SpringPoints({ value, max, reduced }: { value: number; max: number; reduced: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const spring = useRef<Spring | null>(null);
  useLayoutEffect(() => {
    spring.current ??= new Spring(value, (x, v) => {
      if (num.current) num.current.textContent = formatPoints(clamp(x, 0, max));
      if (box.current) box.current.style.transform = `skewX(${clamp(-v / 14000, -9, 9).toFixed(2)}deg)`;
    });
    spring.current.to(value, reduced);
  }, [value, max, reduced]);
  useEffect(() => () => spring.current?.stop(), []);
  return (
    <span ref={box} className={s.springBox}>
      <span ref={num} className={s.springN} />
      <span className={s.springU}>points</span>
    </span>
  );
}
