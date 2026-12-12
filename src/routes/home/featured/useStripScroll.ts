/**
 * Drives the pinned featured strip (FR-01 polish): while the tall section scrolls past, slides the
 * track sideways by exactly its overflow, publishes progress as `--p` for the parallax and rail,
 * and updates the "01 / 10" counter. Off (and the track reset) when the strip is not pinned.
 */
import { useEffect, type RefObject } from 'react';
import { scrub } from '../../../lib/scrollAnim';

export function useStripScroll(
  secRef: RefObject<HTMLElement | null>,
  trackRef: RefObject<HTMLDivElement | null>,
  countRef: RefObject<HTMLSpanElement | null>,
  pinned: boolean,
  n: number,
): void {
  useEffect(() => {
    const t = trackRef.current;
    const el = secRef.current;
    if (!pinned || !t || !el || n === 0) {
      if (t) t.style.transform = '';
      return;
    }
    let dist = 0;
    let shown = -1;
    const measure = () => {
      dist = Math.max(0, t.scrollWidth - window.innerWidth);
    };
    measure();
    return scrub(
      el,
      (p) => {
        t.style.transform = `translate3d(${(-p * dist).toFixed(1)}px,0,0)`;
        el.style.setProperty('--p', p.toFixed(4));
        const k = Math.min(n, 1 + Math.floor(p * n));
        if (k !== shown && countRef.current) {
          shown = k;
          countRef.current.textContent = String(k).padStart(2, '0');
        }
      },
      { onRefresh: measure },
    );
  }, [pinned, n, secRef, trackRef, countRef]);
}
