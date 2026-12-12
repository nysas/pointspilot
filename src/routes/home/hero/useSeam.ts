/**
 * The hero's draggable seam (FR-01): where the printed statement ends and the pond begins. Owns the
 * split position, the intro that reveals the pond, and pointer, keyboard and double-click control,
 * and keeps the slider's aria value in step. With reduced motion the seam jumps instead of gliding.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { MosaicPond } from '../../../components/mosaic/engine';
import { gsap } from '../../../lib/scrollAnim';
import { clamp } from '../shared';

/** Portrait phones: the seam runs across the hero (statement on top, pond below) instead of down it. */
export const NARROW = '(max-width: 700px)';
const WIDE_REST = 0.36;

/**
 * Where the seam comes to rest. Wide: kept in step with `--rest` in Hero.module.css. Narrow: a band
 * under the header, measured from the copy so the seam always rests clear of the headline: the
 * statement takes the top of the free space, the pond the rest, and the copy sits on the pond.
 */
export function restFor(stage: HTMLElement | null, vertical: boolean): number {
  if (!vertical) return WIDE_REST;
  const copy = stage?.querySelector<HTMLElement>('[data-hero-copy]');
  const h = stage?.clientHeight ?? 0;
  if (!copy || !h) return 0.3;
  const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
  const free = copy.offsetTop - header;
  // Too little room above the copy for both halves: the statement keeps a sliver under the header.
  const band = free < 120 ? Math.max(0, free - 24) * 0.5 : Math.min(150, free * 0.42);
  return clamp((header + band) / h, 0, 0.6);
}

/** Keyboard steps for the seam, as a slider: arrows nudge, Shift or Page keys jump, Home and End go to the edges. */
function keyTarget(e: KeyboardEvent, v: number, vertical: boolean): number | null {
  const big = e.shiftKey ? 0.2 : 0.05;
  // Across the hero, arrows follow the seam on screen: down moves it down (more statement).
  const less = vertical
    ? e.key === 'ArrowUp' || e.key === 'ArrowLeft'
    : e.key === 'ArrowLeft' || e.key === 'ArrowDown';
  const more = vertical
    ? e.key === 'ArrowDown' || e.key === 'ArrowRight'
    : e.key === 'ArrowRight' || e.key === 'ArrowUp';
  return less
    ? v - big
    : more
      ? v + big
      : e.key === 'PageDown'
        ? v - 0.2
        : e.key === 'PageUp'
          ? v + 0.2
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 1
              : null;
}

export function useSeam(
  stageRef: RefObject<HTMLDivElement | null>,
  engineRef: RefObject<MosaicPond | null>,
  reduced: boolean,
  vertical: boolean,
) {
  const split = useRef(1);
  const motion = useRef<gsap.core.Animation | null>(null);
  const [aria, setAria] = useState(() => Math.round(restFor(null, vertical) * 100));
  const rest = useCallback(() => restFor(stageRef.current, vertical), [stageRef, vertical]);

  /** Moves the seam: the engine redraws its ledger half, the two copy layers re-clip. */
  const apply = useCallback(
    (v: number) => {
      split.current = clamp(v);
      engineRef.current?.set({ split: split.current, axis: vertical ? 'y' : 'x' });
      stageRef.current?.style.setProperty('--split', split.current.toFixed(4));
    },
    [engineRef, stageRef, vertical],
  );

  /** A ripple in the pond where the seam is (`at`: the point along the seam, default its middle). */
  const ripple = useCallback(
    (at?: number, radius = 3, strength = 2.4) => {
      const el = stageRef.current;
      if (!el) return;
      if (vertical)
        engineRef.current?.drop(
          at ?? el.clientWidth * 0.5,
          split.current * el.clientHeight,
          radius,
          strength,
        );
      else
        engineRef.current?.drop(
          split.current * el.clientWidth,
          at ?? el.clientHeight * 0.5,
          radius,
          strength,
        );
    },
    [engineRef, stageRef, vertical],
  );

  const glide = useCallback(
    (to: number, duration = 0.45, ease = 'power3.out') => {
      motion.current?.kill();
      const o = { v: split.current };
      motion.current = gsap.to(o, {
        v: clamp(to),
        duration: reduced ? 0 : duration,
        ease,
        onUpdate: () => apply(o.v),
        onComplete: () => setAria(Math.round(split.current * 100)),
      });
    },
    [apply, reduced],
  );

  // Intro: the statement covers everything, then slides back and the pond comes out from under it.
  // If nobody has touched the seam a few seconds later, it leans over once to show that it moves.
  useLayoutEffect(() => {
    const to = rest();
    if (reduced) {
      apply(to);
      const id = requestAnimationFrame(() => setAria(Math.round(to * 100)));
      return () => cancelAnimationFrame(id);
    }
    apply(1);
    const o = { v: 1 };
    const tl = gsap.timeline({ delay: 0.5 });
    tl.to(o, { v: to, duration: 2, ease: 'expo.inOut', onUpdate: () => apply(o.v) })
      .call(() => setAria(Math.round(to * 100)))
      .to(o, {
        v: to + 0.045,
        duration: 0.55,
        delay: 2.8,
        ease: 'sine.inOut',
        onStart: () => ripple(undefined, 2, 1.2),
        onUpdate: () => apply(o.v),
      })
      .to(o, {
        v: to,
        duration: 1.1,
        ease: 'elastic.out(1, 0.4)',
        onUpdate: () => apply(o.v),
        onComplete: () => ripple(),
      });
    motion.current = tl;
    return () => {
      tl.kill();
    };
  }, [reduced, apply, ripple, rest]);

  // The copy reflows (data arriving, rotation, a resized window), which moves the narrow rest. If
  // the seam is resting, or still on its way in, it settles on the new rest instead.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !vertical) return;
    let last = rest();
    let timer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const to = rest();
        if (Math.abs(to - last) < 0.005) return;
        const resting = Math.abs(split.current - last) < 0.06 || !!motion.current?.isActive();
        last = to;
        if (!resting) return;
        setAria(Math.round(to * 100));
        if (reduced) apply(to);
        else glide(to, 0.6);
      }, 120);
    });
    const copy = el.querySelector('[data-hero-copy]');
    ro.observe(el);
    if (copy) ro.observe(copy);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [stageRef, vertical, rest, apply, glide, reduced]);

  useEffect(
    () => () => {
      motion.current?.kill();
    },
    [],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = stageRef.current;
    if (e.button !== 0 || !st) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    motion.current?.kill();
    el.setAttribute('data-drag', '');
    st.setAttribute('data-dragging', '');
    const rect = st.getBoundingClientRect();
    const size = vertical ? rect.height : rect.width;
    // `along`: where the pointer is along the seam; `pos`: across it, which is what moves the seam.
    let along = vertical ? e.clientX - rect.left : e.clientY - rect.top;
    let lastDrop = split.current * size;
    const move = (ev: PointerEvent) => {
      const pos = vertical ? ev.clientY - rect.top : ev.clientX - rect.left;
      along = vertical ? ev.clientX - rect.left : ev.clientY - rect.top;
      apply(pos / size);
      // The water notices the seam passing through it.
      if (Math.abs(pos - lastDrop) > 30) {
        const p = clamp(pos, 0, size);
        if (vertical) engineRef.current?.drop(along, p, 1.3, 0.7);
        else engineRef.current?.drop(p, along, 1.3, 0.7);
        lastDrop = pos;
      }
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeAttribute('data-drag');
      st.removeAttribute('data-dragging');
      ripple(along);
      // Let go near an edge and it settles on the edge.
      if (split.current < 0.04) glide(0, 0.35);
      else if (split.current > 0.96) glide(1, 0.35);
      else setAria(Math.round(split.current * 100));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = keyTarget(e, split.current, vertical);
    if (to === null) return;
    e.preventDefault();
    glide(to, 0.4);
    setAria(Math.round(clamp(to) * 100));
    const el = stageRef.current;
    if (!el) return;
    if (vertical) engineRef.current?.drop(el.clientWidth * 0.5, clamp(to) * el.clientHeight, 2, 1.4);
    else engineRef.current?.drop(clamp(to) * el.clientWidth, el.clientHeight * 0.5, 2, 1.4);
  };

  /** Double-click springs the seam back to where it rests. */
  const onDoubleClick = () => {
    glide(rest(), 0.9, 'elastic.out(1, 0.5)');
    ripple();
  };

  return { split, aria, onPointerDown, onKeyDown, onDoubleClick };
}
