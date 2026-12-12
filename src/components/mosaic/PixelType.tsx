import { useEffect, useRef } from 'react';
import { C, KOI_GLYPHS, hash2 } from './palette';
import { useLatest } from '../../lib/hooks';

/** 5×7 bitmap font. Each glyph is seven rows of five bits. */
const F: Record<string, string> = {
  '0': '01110100011001110101110011000101110',
  '1': '00100011000010000100001000010001110',
  '2': '01110100010000100010001000100011111',
  '3': '11110000010000101110000010000111110',
  '4': '00010001100101010010111110001000010',
  '5': '11111100001111000001000011000101110',
  '6': '00110010001000011110100011000101110',
  '7': '11111000010001000100010000100001000',
  '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010001001100',
  A: '01110100011000111111100011000110001',
  B: '11110100011000111110100011000111110',
  C: '01110100011000010000100001000101110',
  D: '11100100101000110001100011001011100',
  E: '11111100001000011110100001000011111',
  F: '11111100001000011110100001000010000',
  G: '01110100011000010111100011000101111',
  H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110',
  J: '00111000100001000010000101001001100',
  K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001',
  N: '10001100011100110101100111000110001',
  O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000',
  Q: '01110100011000110001101011001001101',
  R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110',
  T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100',
  W: '10001100011000110101101011010101010',
  X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100',
  Z: '11111000010001000100010001000011111',
  ',': '00000000000000000000001100010001000',
  '.': '00000000000000000000000000110001100',
  '-': '00000000000000011111000000000000000',
  '%': '11000110010001000100010001001100011',
  ':': '00000011000110000000011000110000000',
  ' ': '00000000000000000000000000000000000',
};

export type PixelInk = 'orange' | 'cream' | 'red' | 'ink' | 'water';

const INKS: Record<PixelInk, readonly string[]> = {
  orange: C.orange,
  cream: C.cream,
  red: C.red,
  ink: ['#0b3230', '#123f3e', '#0e3633'],
  water: ['#17697d', '#1b7385', '#145d6f'],
};

/** Lit cells of a string laid out in the 5×7 font, one column gap between glyphs. */
export function layoutPixels(text: string): { cells: [number, number][]; cols: number } {
  const cells: [number, number][] = [];
  let x = 0;
  for (const raw of text.toUpperCase()) {
    const bits = F[raw] ?? F[' ']!;
    const narrow = raw === ' ' || raw === ',' || raw === '.' || raw === ':';
    const w = narrow ? 3 : 5;
    const shift = narrow ? -1 : 0;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (bits[r * 5 + c] === '1') cells.push([x + c + shift, r]);
      }
    }
    x += w + 1;
  }
  return { cells, cols: Math.max(1, x - 1) };
}

interface Props {
  text: string;
  ink?: PixelInk;
  /** 0..1 — tiles crack loose and fall away. */
  erode?: number;
  /** Tiles shy away from the cursor. */
  repel?: boolean;
  /** Leave room under the word for falling tiles. */
  fall?: boolean;
  className?: string;
  label?: string;
}

/**
 * Words set in mosaic tiles. Each lit pixel is a square tile with a glyph scratched in, the
 * same as the koi. `erode` lets tiles drop out in a stable order; `repel` pushes tiles away
 * from the pointer and springs them back.
 */
export function PixelType({
  text,
  ink = 'orange',
  erode = 0,
  repel = false,
  fall = false,
  className = '',
  label,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const erodeRef = useLatest(erode);
  const drawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const cv = ref.current!;
    const { cells, cols } = layoutPixels(text);
    const rows = 7;
    const pal = INKS[ink];
    const off = cells.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    const order = cells.map(([c, r]) => hash2(c * 1.7 + 0.3, r * 2.9 + 0.7));
    const pointer = { x: -1e4, y: -1e4, on: false };
    let raf = 0;
    let T = 1;
    let pad = 0;

    const size = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      T = (r.width * dpr) / (cols + 2);
      pad = T;
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round((rows + 2 + (fall ? 6 : 0)) * T);
    };

    const draw = () => {
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, cv.width, cv.height);
      const gr = Math.max(1, T * 0.07);
      g.font = `700 ${Math.round(T * 0.56)}px "IBM Plex Mono", monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const e = erodeRef.current;
      cells.forEach(([c, r], i) => {
        const th = order[i]!;
        let fall = 0;
        let alpha = 1;
        if (e > 0 && th < e) {
          const k = Math.min(1, (e - th) / 0.18);
          fall = k * k * T * 6;
          alpha = 1 - k;
          if (alpha <= 0.02) return;
        }
        const o = off[i]!;
        const x = pad + c * T + o.x;
        const y = pad + r * T + o.y + fall;
        g.globalAlpha = alpha;
        const lifted = Math.abs(o.x) + Math.abs(o.y) > 1 || fall > 0;
        if (lifted) {
          g.fillStyle = 'rgba(11,50,48,.18)';
          g.fillRect(x + T * 0.12, y + T * 0.18, T - gr, T - gr);
        }
        g.fillStyle = pal[Math.floor(hash2(c, r) * 3)]!;
        g.fillRect(x, y, T - gr, T - gr);
        if (hash2(c * 2.1, r * 1.3) > 0.35) {
          g.fillStyle =
            ink === 'cream'
              ? 'rgba(150,164,158,.75)'
              : ink === 'ink' || ink === 'water'
                ? 'rgba(144,213,202,.4)'
                : 'rgba(255,241,220,.6)';
          g.fillText(
            KOI_GLYPHS[Math.floor(hash2(r, c * 3.3) * 6)]!,
            x + (T - gr) / 2,
            y + (T - gr) / 2 + T * 0.03,
          );
        }
      });
      g.globalAlpha = 1;
    };

    const step = () => {
      let moving = false;
      const R = T * 3.2;
      cells.forEach(([c, r], i) => {
        const o = off[i]!;
        const cx = pad + c * T + T / 2;
        const cy = pad + r * T + T / 2;
        let fx = -o.x * 0.16;
        let fy = -o.y * 0.16;
        if (pointer.on) {
          const dx = cx - pointer.x;
          const dy = cy - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < R && d > 0.01) {
            const f = (1 - d / R) * T * 0.9;
            fx += (dx / d) * f * 0.35;
            fy += (dy / d) * f * 0.35;
          }
        }
        o.vx = (o.vx + fx) * 0.62;
        o.vy = (o.vy + fy) * 0.62;
        o.x += o.vx;
        o.y += o.vy;
        if (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.vx) + Math.abs(o.vy) > 0.05) moving = true;
      });
      draw();
      raf = moving || pointer.on ? requestAnimationFrame(step) : 0;
    };

    // Words below the fold (the footer's, say) are sized and drawn only once they come near the
    // screen, so a page's first paint never waits on a canvas nobody can see yet.
    let near = false;
    let stale = true;
    const paint = () => {
      if (!near) {
        stale = true;
        return;
      }
      stale = false;
      size();
      draw();
    };
    drawRef.current = () => {
      if (near) draw();
      else stale = true;
    };
    const io = new IntersectionObserver(
      ([e]) => {
        near = !!e?.isIntersecting;
        if (near && stale) paint();
      },
      { rootMargin: '400px 0px' },
    );
    io.observe(cv);
    const ro = new ResizeObserver(() => {
      stale = true;
      paint();
    });
    ro.observe(cv);
    void document.fonts?.ready.then(() => {
      stale = true;
      paint();
    });

    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const s = cv.width / r.width;
      pointer.x = (e.clientX - r.left) * s;
      pointer.y = (e.clientY - r.top) * s;
      pointer.on = true;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const leave = () => {
      pointer.on = false;
      if (!raf) raf = requestAnimationFrame(step);
    };
    if (repel && !matchMedia('(pointer: coarse)').matches) {
      cv.addEventListener('pointermove', move);
      cv.addEventListener('pointerleave', leave);
    }
    return () => {
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerleave', leave);
    };
  }, [text, ink, repel, fall, erodeRef]);

  useEffect(() => drawRef.current(), [erode]);

  const aspectRatio = `${layoutPixels(text).cols + 2} / ${fall ? 15 : 9}`;
  // An empty label means decoration: hidden from assistive tech, with no img role to name.
  if (label === '')
    return <canvas ref={ref} className={className} style={{ aspectRatio }} aria-hidden="true" />;
  return (
    <canvas ref={ref} className={className} style={{ aspectRatio }} role="img" aria-label={label ?? text} />
  );
}
