/**
 * The hero's scroll exit (FR-01 polish): as the page scrolls, the whole pond drips down into the
 * next section and the copy sinks with it. Off with reduced motion, where the hero is one screen tall.
 * Returns the current melt (0..1) so a pond that mounts late can start in the right state.
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { MosaicPond } from '../../../components/mosaic/engine';
import { scrub } from '../../../lib/scrollAnim';
import { clamp } from '../shared';

export function useMelt(
  sectionRef: RefObject<HTMLElement | null>,
  stageRef: RefObject<HTMLDivElement | null>,
  engineRef: RefObject<MosaicPond | null>,
  reduced: boolean,
): RefObject<number> {
  const melt = useRef(0);
  useEffect(() => {
    const el = sectionRef.current;
    if (reduced || !el) return;
    return scrub(el, (p) => {
      const m = clamp((p - 0.08) / 0.92);
      if (m === melt.current) return;
      melt.current = m;
      engineRef.current?.set({ melt: m });
      stageRef.current?.style.setProperty('--melt', m.toFixed(4));
    });
  }, [reduced, sectionRef, stageRef, engineRef]);
  return melt;
}
