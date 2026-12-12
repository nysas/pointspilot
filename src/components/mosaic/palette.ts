/** Koi Mosaic palette — taken from the T3 "Koi Mosaic" theme scene. */
export const C = {
  teal50: '#eef8f1',
  teal100: '#dcefe6',
  teal300: '#90d5ca',
  teal400: '#6fc3bb',
  teal500: '#4fb1b1',
  teal700: '#17697d',
  ink: '#0b3230',
  ink2: '#26534f',
  rust: '#a4461a',
  orange: ['#ec7c3c', '#e06c2e', '#d55f25'],
  cream: ['#f5f1e6', '#ece7d9', '#f8f5ec'],
  red: ['#d14a3a', '#c03d2e', '#d85544'],
  charcoal: ['#48545b', '#3b464c', '#55626b'],
  gold: ['#f3d36b', '#e9c255', '#f7dd85'],
  eye: '#26343c',
} as const;

export type Rgb = [number, number, number];

export const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgb = ([r, g, b]: Rgb): string => `rgb(${r | 0},${g | 0},${b | 0})`;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Diagonal water gradient from the theme (x→, y↓ weighted .62). */
const DAY: [number, Rgb][] = [
  [0, hex('#6fc3bb')],
  [0.2, hex('#90d5ca')],
  [0.52, hex('#93d6cb')],
  [0.74, hex('#4fb1b1')],
  [1, hex('#17697d')],
];
const NIGHT: [number, Rgb][] = [
  [0, hex('#123f46')],
  [0.35, hex('#0e3239')],
  [0.7, hex('#0a2429')],
  [1, hex('#061518')],
];

export function water(t: number, night: boolean): Rgb {
  const stops = night ? NIGHT : DAY;
  for (let i = 1; i < stops.length; i++) {
    const [p1, c1] = stops[i]!;
    const [p0, c0] = stops[i - 1]!;
    if (t <= p1) return mix(c0, c1, (t - p0) / (p1 - p0));
  }
  return stops[stops.length - 1]![1];
}

/** Stable per-tile hash 0..1. */
export const hash2 = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export const KOI_GLYPHS = 'S%$t;:';
export const LEDGER_GLYPHS = '0123456789';

/** Glyph sprites, keyed by char+colour, pre-rendered once per tile size. */
export class GlyphAtlas {
  private cache = new Map<string, HTMLCanvasElement>();
  constructor(
    private size: number,
    private dpr: number,
  ) {}
  get(ch: string, color: string): HTMLCanvasElement {
    const key = ch + color;
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement('canvas');
      const px = Math.ceil(this.size * this.dpr);
      c.width = c.height = px;
      const g = c.getContext('2d')!;
      g.fillStyle = color;
      g.font = `700 ${Math.round(px * 0.6)}px "IBM Plex Mono", ui-monospace, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ch, px / 2, px / 2 + px * 0.04);
      this.cache.set(key, c);
    }
    return c;
  }
}
