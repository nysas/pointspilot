/**
 * Motion for the exploded redemption stack (FR-01 polish). `useExplode` ties the page scroll to how
 * far the planes spread and which step is current; `useTilt` leans the stack toward a fine pointer,
 * like a model on a desk. Both stay off with reduced motion, where the stack holds half exploded.
 */
import { useEffect, useState, type RefObject } from 'react';
import { scrub } from '../../../lib/scrollAnim';
import { clamp } from '../shared';
import { STEP_FROM, STEP_SPAN } from './anatomyLayers';

/** Returns the current step (0..4) as the section scrolls through. */
export function useExplode(
  secRef: RefObject<HTMLElement | null>,
  stackRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): number {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const el = secRef.current;
    if (!enabled || !el) return;
    return scrub(el, (p) => {
      const ex = clamp(p / 0.26);
      const settle = clamp((p - 0.9) / 0.1);
      stackRef.current?.style.setProperty('--ex', (ex * (1 - settle * 0.85)).toFixed(4));
      stackRef.current?.style.setProperty('--spin', p.toFixed(4));
      const k = Math.min(4, Math.floor(clamp((p - STEP_FROM) / STEP_SPAN) * 5));
      setStep((prev) => (prev === k ? prev : k));
    });
  }, [enabled, secRef, stackRef]);
  return step;
}

export function useTilt(
  sceneRef: RefObject<HTMLDivElement | null>,
  stackRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): void {
  useEffect(() => {
    const sc = sceneRef.current;
    const st = stackRef.current;
    if (!enabled || !sc || !st) return;
    const move = (e: PointerEvent) => {
      const r = sc.getBoundingClientRect();
      st.style.setProperty('--tx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      st.style.setProperty('--ty', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    };
    const leave = () => {
      st.style.setProperty('--tx', '0');
      st.style.setProperty('--ty', '0');
    };
    sc.addEventListener('pointermove', move);
    sc.addEventListener('pointerleave', leave);
    return () => {
      sc.removeEventListener('pointermove', move);
      sc.removeEventListener('pointerleave', leave);
    };
  }, [enabled, sceneRef, stackRef]);
}
