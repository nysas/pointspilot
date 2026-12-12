/**
 * State for the Reach slider (FR-01: what the balance covers). The slider follows the live balance
 * until someone moves it; drags land on 500s but snap onto the balance, keys step past the balance
 * only by stopping on it, and "back to my balance" glides home. The first time the section is seen,
 * the slider runs up from zero so the wall lights in a wave. Also works out which wall tiles change
 * in each move and in what order, so they light one after another. Reduced motion skips the glides.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useLatest } from '../../../lib/hooks';
import { gsap } from '../../../lib/scrollAnim';
import type { Reward } from '../../../types';
import { clamp } from '../shared';

interface Options {
  sectionRef: RefObject<HTMLElement | null>;
  bal: number | undefined;
  max: number;
  /** In-stock rewards, cheapest first. */
  stock: Reward[];
  ready: boolean;
  reduced: boolean;
}

export function useBalanceSlider({ sectionRef, bal, max, stock, ready, reduced }: Options) {
  // `v` is the slider when it is away from the live balance; `from` is where it last was, so a jump
  // can light tiles in order; `live` turns on the pop once someone (or the intro) has moved it.
  const [st, setSt] = useState<{ v: number | null; from: number; live: boolean }>(() => ({
    v: reduced ? null : 0,
    from: 0,
    live: false,
  }));
  const value = st.v ?? bal ?? 0;
  const valueRef = useLatest(value);
  const tween = useRef<gsap.core.Tween | null>(null);
  const played = useRef(false);

  const set = useCallback(
    (next: number) => setSt((p) => ({ v: next, from: p.v ?? bal ?? 0, live: true })),
    [bal],
  );

  const glideTo = useCallback(
    (to: number, done?: () => void) => {
      tween.current?.kill();
      const o = { v: valueRef.current };
      tween.current = gsap.to(o, {
        v: to,
        duration: clamp(0.45 + Math.abs(to - o.v) / 70_000, 0.45, 1.6),
        ease: 'power2.inOut',
        onUpdate: () => set(Math.round(o.v / 100) * 100),
        onComplete: done,
      });
    },
    [set, valueRef],
  );
  const intro = useLatest(glideTo);

  // First time the wall scrolls into view, the slider runs up from zero to your balance and the
  // tiles light in a wave as it passes them.
  useEffect(() => {
    const el = sectionRef.current;
    if (!ready || reduced || !el || played.current || bal === undefined) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting || played.current) return;
        played.current = true;
        io.disconnect();
        intro.current(bal, () => setSt((p) => ({ ...p, v: null })));
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ready, reduced, bal, intro, sectionRef]);

  useEffect(
    () => () => {
      tween.current?.kill();
    },
    [],
  );

  /** Stops a glide in progress, so a grab or a key press takes over at once. */
  const stop = () => tween.current?.kill();

  /** Free drags land on 500s, except near your own balance, which pulls the slider onto it. */
  const snap = (raw: number) =>
    bal !== undefined && Math.abs(raw - bal) <= max * 0.015
      ? bal
      : clamp(Math.round(raw / 500) * 500, 0, max);
  const choose = (next: number) => {
    tween.current?.kill();
    // A tiny tick under the thumb on phones when it clicks onto your balance.
    if (next === bal && value !== bal && window.matchMedia('(pointer: coarse)').matches)
      navigator.vibrate?.(8);
    set(next);
  };
  const onChange = (raw: number) => choose(snap(raw));

  /** Arrows step by 500 (PageUp/PageDown by 5,000) but always stop on your balance on the way past. */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? -1
          : e.key === 'PageUp'
            ? 10
            : e.key === 'PageDown'
              ? -10
              : 0;
    if (!dir) {
      tween.current?.kill();
      return;
    }
    e.preventDefault();
    const base = dir > 0 ? Math.floor(value / 500) * 500 : Math.ceil(value / 500) * 500;
    let next = clamp(base + dir * 500, 0, max);
    if (bal !== undefined && value !== bal && (value - bal) * (next - bal) <= 0) next = bal;
    choose(next);
  };

  const reset = () => {
    if (bal === undefined) return;
    if (reduced) setSt((p) => ({ v: null, from: p.v ?? bal, live: p.live }));
    else glideTo(bal, () => setSt((p) => ({ ...p, v: null })));
  };

  // Tiles that change state in this render, in the order the slider passes them.
  const up = value >= st.from;
  const lo = Math.min(st.from, value);
  const hi = Math.max(st.from, value);
  const delays = useMemo(() => {
    const changed = stock.filter((r) => r.pointsCost > lo && r.pointsCost <= hi);
    if (!up) changed.reverse();
    return new Map(changed.map((r, i) => [r.id, Math.min(i * 55, 900)]));
  }, [stock, lo, hi, up]);

  return { value, from: st.from, live: st.live, up, delays, stop, onChange, onKeyDown, reset };
}
