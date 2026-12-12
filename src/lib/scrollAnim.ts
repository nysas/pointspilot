/** GSAP + ScrollTrigger for the home page only, kept in step with Lenis. */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { onSmooth } from './smooth';

gsap.registerPlugin(ScrollTrigger);

let connected = false;
/** Lenis arrives after the page is idle, so the hookup waits for it. */
export function connectScrollTrigger(): void {
  if (connected) return;
  connected = true;
  onSmooth((lenis) => lenis.on('scroll', ScrollTrigger.update));
  // A rotation changes every pinned section's geometry (and the svh unit) at once. ScrollTrigger
  // skips some mobile resizes on purpose (the address bar), so re-measure explicitly once it settles.
  let timer = 0;
  const remeasure = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => ScrollTrigger.refresh(), 220);
  };
  window.addEventListener('orientationchange', remeasure);
  window.screen?.orientation?.addEventListener?.('change', remeasure);
}

/**
 * Calls `onProgress` with 0..1 as `trigger` scrolls between `start` and `end` (defaults: a tall
 * section with a sticky child, from its top at the viewport top to its bottom at the viewport bottom).
 * It also fires on refresh, so a page reloaded halfway down starts in the right state.
 * Returns the cleanup.
 */
export function scrub(
  trigger: Element,
  onProgress: (p: number) => void,
  opts: { start?: string; end?: string; onRefresh?: () => void } = {},
): () => void {
  const st = ScrollTrigger.create({
    trigger,
    start: opts.start ?? 'top top',
    end: opts.end ?? 'bottom bottom',
    onUpdate: (s) => onProgress(s.progress),
    onRefresh: (s) => {
      opts.onRefresh?.();
      onProgress(s.progress);
    },
  });
  onProgress(st.progress);
  return () => st.kill();
}

/**
 * Re-measures every trigger when `el` changes height (data arriving, a section appearing, fonts
 * loading). ScrollTrigger only re-measures on window resize by itself. Returns the cleanup.
 */
export function refreshOnLayout(el: Element): () => void {
  let timer = 0;
  let last = -1;
  const ro = new ResizeObserver(([entry]) => {
    const h = Math.round(entry?.contentRect.height ?? 0);
    if (h === last) return;
    last = h;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => ScrollTrigger.refresh(), 140);
  });
  ro.observe(el);
  return () => {
    ro.disconnect();
    window.clearTimeout(timer);
  };
}

export { gsap, ScrollTrigger };
