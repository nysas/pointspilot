import { useEffect, useRef } from 'react';
import { useLatest } from '../../lib/hooks';
import type { Reward } from '../../types';
import { hash2 } from './palette';
import { shapeForName, type ShapeName } from './shapes';
import { SCHEMES, paint, rasterise, type Geo, type SchemeName } from './art';

interface Props {
  reward?: Reward;
  shape?: ShapeName;
  scheme?: SchemeName;
  cols?: number;
  rows?: number;
  /** Exploded on hover: tiles lift away from the centre. */
  burst?: boolean;
  className?: string;
  label?: string;
  /** Wait this long (ms) before the tile flip starts, so a row of pictures can flip in a wave. Default 0. */
  flipDelay?: number;
}

type Burstable = HTMLCanvasElement & { __burst?: (to: number) => void };

/**
 * A reward drawn as a mosaic: a silhouette rasterised onto a coarse tile grid, lit from the
 * top-left, with a one-tile shadow. When the shape or scheme changes, the tiles flip over one
 * at a time to the new picture instead of cross-fading.
 */
export function MosaicArt({
  reward,
  shape,
  scheme,
  cols = 16,
  rows = 12,
  burst = false,
  className = '',
  label,
  flipDelay = 0,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const eRef = useRef(0);
  const prevRef = useRef<{ key: string; img: HTMLCanvasElement } | null>(null);
  const shapeName = shape ?? (reward ? shapeForName(reward.name) : 'koi');
  const schName: SchemeName = scheme ?? reward?.category ?? 'pond';
  const seed = reward ? Number(reward.id.replace(/\D/g, '')) % 97 : 3;
  const delayRef = useLatest(flipDelay);

  useEffect(() => {
    const cv = ref.current as Burstable;
    // Without a 2D context there is nothing to draw; the canvas keeps its aria-label.
    if (!cv.getContext('2d')) return;
    const cells = rasterise(shapeName, cols, rows);
    const sch = SCHEMES[schName];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;

    const measure = (): Geo | null => {
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(r.width * dpr);
      const H = Math.round(r.height * dpr);
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const T = Math.max(W / cols, H / rows);
      return { W, H, T, ox: (W - T * cols) / 2, oy: (H - T * rows) / 2, gr: Math.max(1, Math.round(dpr)) };
    };

    const plain = () => {
      const geo = measure();
      if (geo) paint(cv.getContext('2d')!, geo, cells, cols, rows, sch, seed, eRef.current);
    };

    // Tile-by-tile flip from whatever was showing before.
    const key = `${shapeName}|${schName}`;
    const prev = prevRef.current?.key !== key ? prevRef.current?.img : undefined;
    const geo = measure();
    if (prev && geo && prev.width === geo.W && prev.height === geo.H && !reduced) {
      const next = document.createElement('canvas');
      next.width = geo.W;
      next.height = geo.H;
      paint(next.getContext('2d')!, geo, cells, cols, rows, sch, seed, 0);
      const g = cv.getContext('2d')!;
      const t0 = performance.now() + Math.max(0, delayRef.current);
      const { T, ox, oy, W, H } = geo;
      const tick = (now: number) => {
        const p = Math.max(0, Math.min(1, (now - t0) / 560));
        g.clearRect(0, 0, W, H);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            // Sweep diagonally with a little noise so it reads as hands laying tiles.
            const th = ((c / cols) * 0.6 + (r / rows) * 0.4) * 0.7 + hash2(c * 5.3, r * 1.9) * 0.3;
            const k = Math.max(0, Math.min(1, (p - th * 0.75) / 0.25));
            const src = k < 0.5 ? prev : next;
            const squash = Math.abs(Math.cos(k * Math.PI));
            const x = ox + c * T;
            const y = oy + r * T;
            const h = Math.max(0.5, T * squash);
            g.drawImage(src, x, y, T, T, x, y + (T - h) / 2, T, h);
          }
        }
        if (p < 1) raf = requestAnimationFrame(tick);
        else {
          raf = 0;
          plain();
        }
      };
      raf = requestAnimationFrame(tick);
    } else {
      plain();
    }

    const ro = new ResizeObserver(() => !raf && plain());
    ro.observe(cv);
    void document.fonts?.ready.then(() => !raf && plain());

    cv.__burst = (to: number) => {
      if (reduced) return;
      cancelAnimationFrame(raf);
      const from = eRef.current;
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / 460);
        const k = to > from ? 1 - Math.pow(1 - p, 3) : 1 - Math.pow(1 - p, 2);
        eRef.current = from + (to - from) * k;
        plain();
        raf = p < 1 ? requestAnimationFrame(tick) : 0;
      };
      raf = requestAnimationFrame(tick);
    };

    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      // Keep a snapshot for the next picture's flip.
      if (cv.width > 1 && cv.height > 1) {
        const snap = document.createElement('canvas');
        snap.width = cv.width;
        snap.height = cv.height;
        snap.getContext('2d')!.drawImage(cv, 0, 0);
        prevRef.current = { key, img: snap };
      }
    };
  }, [shapeName, schName, cols, rows, seed, delayRef]);

  useEffect(() => {
    (ref.current as Burstable | null)?.__burst?.(burst ? 1 : 0);
  }, [burst]);

  // An empty label marks the picture as decorative (the surrounding text already names it).
  if (label === '') return <canvas ref={ref} className={className} aria-hidden="true" />;
  return (
    <canvas
      ref={ref}
      className={className}
      role="img"
      aria-label={label ?? (reward ? `Mosaic of ${reward.name}` : 'Mosaic')}
    />
  );
}
