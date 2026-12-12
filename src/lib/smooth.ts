/**
 * Smooth scrolling with Lenis. Kept free of GSAP so pages that don't animate on scroll
 * (catalogue, wallet, concierge) don't download it; the home page connects ScrollTrigger itself.
 *
 * Lenis is an enhancement, so it is fetched only after the page has loaded and the main thread is
 * idle. Until then the page scrolls natively and every helper here falls back to window scrolling.
 */
import type Lenis from 'lenis';

let lenis: Lenis | null = null;
let raf = 0;
let scheduled = false;
/** smooth.stop() was called before Lenis arrived (the menu opened early): start it stopped. */
let held = false;
let waiting: ((l: Lenis) => void)[] = [];

function afterLoadAndIdle(run: () => void): void {
  // Safari has no requestIdleCallback; a short timeout after load stands in for it.
  const idle = () =>
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(run, { timeout: 2500 })
      : setTimeout(run, 600);
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

export function initSmooth(): void {
  if (lenis || scheduled || typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  scheduled = true;
  afterLoadAndIdle(() => {
    import('lenis')
      .then(({ default: LenisCtor }) => {
        if (lenis || !scheduled) return;
        const l = new LenisCtor({
          lerp: 0.11,
          wheelMultiplier: 0.95,
          prevent: (n) => !!n.closest?.('[data-lenis-prevent]'),
        });
        lenis = l;
        if (held) l.stop();
        const loop = (t: number) => {
          lenis?.raf(t);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        const queued = waiting;
        waiting = [];
        queued.forEach((cb) => cb(l));
      })
      .catch(() => {
        // Native scrolling keeps working; try again on the next init.
        scheduled = false;
      });
  });
}

export function getLenis(): Lenis | null {
  return lenis;
}

/** Runs `cb` with Lenis once it is running (now, if it already is). Never runs with reduced motion. */
export function onSmooth(cb: (l: Lenis) => void): void {
  if (lenis) cb(lenis);
  else waiting.push(cb);
}

export function destroySmooth(): void {
  cancelAnimationFrame(raf);
  lenis?.destroy();
  lenis = null;
  scheduled = false;
  waiting = [];
}

export const smooth = {
  stop: () => {
    held = true;
    lenis?.stop();
  },
  start: () => {
    held = false;
    lenis?.start();
  },
  top: () => {
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
  },
  to: (y: number) =>
    lenis ? lenis.scrollTo(y, { duration: 1.1 }) : window.scrollTo({ top: y, behavior: 'smooth' }),
};
