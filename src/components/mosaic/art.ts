/** Pure mosaic rendering: silhouette rasterising and tile painting. Shared by <MosaicArt> and scripts/render-images. */
import type { RewardCategory } from '../../types';
import { C, KOI_GLYPHS, hash2 } from './palette';
import { SHAPES, shapeForName, type ShapeName } from './shapes';

export interface Scheme {
  bg: readonly string[];
  body: readonly string[];
  accent: readonly string[];
  shadow: string;
  glint: string;
}

export const SCHEMES: Record<RewardCategory | 'pond' | 'ink' | 'deep', Scheme> = {
  travel: {
    bg: ['#6fc3bb', '#66bdb5', '#79c8c0'],
    body: C.cream,
    accent: C.red,
    shadow: '#2f8c8f',
    glint: 'rgba(242,255,251,.4)',
  },
  electronics: {
    bg: ['#17697d', '#1b7385', '#145d6f'],
    body: C.cream,
    accent: C.orange,
    shadow: '#0d4855',
    glint: 'rgba(144,213,202,.35)',
  },
  dining: {
    bg: ['#a6ddd2', '#9ad9ce', '#93d6cb'],
    body: C.orange,
    accent: C.cream,
    shadow: '#6fc3bb',
    glint: 'rgba(242,255,251,.45)',
  },
  'gift-cards': {
    bg: ['#4fb1b1', '#57b7b6', '#47a8a9'],
    body: C.red,
    accent: C.cream,
    shadow: '#2f8c8f',
    glint: 'rgba(242,255,251,.35)',
  },
  home: {
    bg: ['#93d6cb', '#90d5ca', '#86cfc3'],
    body: C.orange,
    accent: C.charcoal,
    shadow: '#5cb8b3',
    glint: 'rgba(242,255,251,.4)',
  },
  fashion: {
    bg: ['#e06c2e', '#ec7c3c', '#d55f25'],
    body: C.cream,
    accent: C.charcoal,
    shadow: '#a4461a',
    glint: 'rgba(255,241,220,.4)',
  },
  experiences: {
    bg: ['#6fc3bb', '#79c8c0', '#66bdb5'],
    body: C.gold,
    accent: C.red,
    shadow: '#3e9f9f',
    glint: 'rgba(242,255,251,.4)',
  },
  pond: {
    bg: ['#90d5ca', '#93d6cb', '#6fc3bb'],
    body: C.orange,
    accent: C.cream,
    shadow: '#4fb1b1',
    glint: 'rgba(242,255,251,.45)',
  },
  deep: {
    bg: ['#17697d', '#145d6f', '#1b7385'],
    body: C.orange,
    accent: C.cream,
    shadow: '#0d4855',
    glint: 'rgba(144,213,202,.3)',
  },
  /** Ledger look: the same object, unlit. Used for "out of reach". */
  ink: {
    bg: ['#0b3230', '#0e3633', '#123f3e'],
    body: ['#2c5a56', '#244d4a', '#33635f'],
    accent: ['#3f716c', '#386762', '#477b76'],
    shadow: '#05201f',
    glint: 'rgba(144,213,202,.14)',
  },
};
export type SchemeName = keyof typeof SCHEMES;

export type Cell = 0 | 1 | 2; // water, body, accent
const cache = new Map<string, Cell[]>();

export function rasterise(shape: ShapeName, cols: number, rows: number): Cell[] {
  const key = `${shape}:${cols}x${rows}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 6;
  const cv = document.createElement('canvas');
  cv.width = cols * S;
  cv.height = rows * S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  // No 2D context (canvas disabled, context limit hit, jsdom): draw plain water rather than crash.
  if (!g) return new Array<Cell>(cols * rows).fill(0);
  const box = Math.min(cols, rows) * S * 0.86;
  const sc = box / 120;
  const def = SHAPES[shape];
  g.setTransform(sc, 0, 0, sc, (cols * S - box) / 2, (rows * S - box) / 2);
  g.fillStyle = '#f00';
  g.fill(new Path2D(def.body));
  if (def.accent) {
    g.fillStyle = '#0f0';
    g.fill(new Path2D(def.accent));
  }
  if (def.hole) {
    g.globalCompositeOperation = 'destination-out';
    g.fill(new Path2D(def.hole));
  }
  const d = g.getImageData(0, 0, cols * S, rows * S).data;
  const out: Cell[] = new Array(cols * rows).fill(0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let red = 0;
      let green = 0;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const i = ((r * S + y) * cols * S + c * S + x) * 4;
          if (d[i + 3]! > 128) {
            if (d[i + 1]! > d[i]!) green++;
            else red++;
          }
        }
      }
      const n = S * S;
      out[r * cols + c] = green > n * 0.4 ? 2 : red + green > n * 0.45 ? 1 : 0;
    }
  }
  cache.set(key, out);
  return out;
}

export interface Geo {
  W: number;
  H: number;
  T: number;
  ox: number;
  oy: number;
  gr: number;
}

export function paint(
  g: CanvasRenderingContext2D,
  geo: Geo,
  cells: Cell[],
  cols: number,
  rows: number,
  sch: Scheme,
  seed: number,
  e: number,
) {
  const { W, H, T, ox, oy, gr } = geo;
  g.clearRect(0, 0, W, H);
  g.font = `700 ${Math.round(T * 0.55)}px "IBM Plex Mono", monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : cells[r * cols + c]!);
  const s = T - gr;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shadow = at(c, r) === 0 && at(c - 1, r - 1) !== 0;
      g.fillStyle = shadow ? sch.shadow : sch.bg[Math.floor(hash2(c + seed, r) * 3)]!;
      g.fillRect(ox + c * T, oy + r * T, s, s);
      if (!shadow && hash2(r * 2.3 + seed, c) > 0.93) {
        g.fillStyle = sch.glint;
        g.fillText(':', ox + c * T + s / 2, oy + r * T + s / 2);
      }
    }
  }
  const cx = cols / 2;
  const cy = rows / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = at(c, r);
      if (!v) continue;
      const pal = v === 2 ? sch.accent : sch.body;
      const lit = at(c - 1, r) === 0 || at(c, r - 1) === 0;
      const dark = at(c + 1, r) === 0 || at(c, r + 1) === 0;
      const tone = lit ? pal[2]! : dark ? pal[1]! : pal[0]!;
      // Exploded view: each tile slides out along its ray from the centre and lifts.
      const jitter = hash2(c * 7.1, r * 3.7) * 0.5 + 0.75;
      const x = ox + c * T + (c - cx) * e * T * 0.2 * jitter;
      const y = oy + r * T + (r - cy) * e * T * 0.2 * jitter - e * T * 0.35;
      if (e > 0.01) {
        g.fillStyle = `rgba(11,50,48,${0.22 * e})`;
        g.fillRect(x + T * 0.3 * e, y + T * 0.5 * e, s, s);
      }
      g.fillStyle = tone;
      g.fillRect(x, y, s, s);
      if (hash2(c * 1.3 + seed, r * 2.1) > 0.55) {
        g.fillStyle =
          pal === C.cream
            ? 'rgba(150,164,158,.7)'
            : sch === SCHEMES.ink
              ? 'rgba(144,213,202,.25)'
              : 'rgba(255,241,220,.55)';
        g.fillText(KOI_GLYPHS[Math.floor(hash2(c, r + seed) * 6)]!, x + s / 2, y + s / 2 + T * 0.03);
      }
    }
  }
}

/** Paints a reward's mosaic into a canvas of the given pixel size. Used to pre-render /images/*.webp. */
export function renderArt(
  canvas: HTMLCanvasElement,
  opts: {
    name: string;
    id: string;
    scheme: SchemeName;
    cols: number;
    rows: number;
    width: number;
    height: number;
  },
): void {
  canvas.width = opts.width;
  canvas.height = opts.height;
  const cells = rasterise(shapeForName(opts.name), opts.cols, opts.rows);
  const T = Math.max(opts.width / opts.cols, opts.height / opts.rows);
  const geo: Geo = {
    W: opts.width,
    H: opts.height,
    T,
    ox: (opts.width - T * opts.cols) / 2,
    oy: (opts.height - T * opts.rows) / 2,
    gr: 1,
  };
  const seed = Number(opts.id.replace(/\D/g, '')) % 97;
  paint(canvas.getContext('2d')!, geo, cells, opts.cols, opts.rows, SCHEMES[opts.scheme], seed, 0);
}
