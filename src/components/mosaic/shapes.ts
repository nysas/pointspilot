/** Solid silhouettes in a 120×120 box, rasterised into mosaic tiles. Path2D strings only. */
const circ = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

export interface Shape {
  /** Main body, filled. */
  body: string;
  /** Accent details, filled in the accent colour. */
  accent?: string;
  /** Cut-outs, painted back as background. */
  hole?: string;
}

export type ShapeName =
  | 'plane'
  | 'suitcase'
  | 'mountain'
  | 'headphones'
  | 'watch'
  | 'book'
  | 'speaker'
  | 'camera'
  | 'tablet'
  | 'plate'
  | 'cup'
  | 'gift'
  | 'card'
  | 'ticket'
  | 'leaf'
  | 'pot'
  | 'bed'
  | 'plant'
  | 'shoe'
  | 'bag'
  | 'glasses'
  | 'vase'
  | 'balloon'
  | 'wave'
  | 'medal'
  | 'jar'
  | 'robot'
  | 'drop'
  | 'jacket'
  | 'koi'
  | 'chat'
  | 'wallet'
  | 'grid';

export const SHAPES: Record<ShapeName, Shape> = {
  plane: {
    body: 'M14 70l34-8 26-30c5-6 14-5 15 1 1 4-2 8-4 10L64 70l6 32-10 5-14-28-20 5-6 12-8 1 4-18-12-8z',
    accent: 'M40 66l12-4 2 8-12 3z',
  },
  suitcase: {
    body: rect(26, 40, 68, 58),
    accent: `${rect(46, 26, 28, 8)}${rect(46, 26, 6, 16)}${rect(68, 26, 6, 16)}${rect(42, 52, 6, 36)}${rect(72, 52, 6, 36)}`,
  },
  mountain: { body: 'M8 100l38-60 16 22 14-18 40 56z', accent: `${circ(90, 30, 10)}M38 52l8-12 8 12-8 6z` },
  headphones: {
    body: 'M22 78V62a38 38 0 0 1 76 0v16h-10V62a28 28 0 0 0-56 0v16z',
    accent: `${rect(16, 70, 22, 32)}${rect(82, 70, 22, 32)}`,
  },
  watch: {
    body: rect(36, 34, 48, 52),
    accent: `${rect(44, 14, 32, 20)}${rect(44, 86, 32, 20)}`,
    hole: rect(44, 42, 32, 36),
  },
  book: {
    body: 'M60 34c-12-8-28-10-44-7v66c16-3 32 0 44 7 12-7 28-10 44-7V27c-16-3-32-1-44 7z',
    accent: rect(57, 34, 6, 64),
  },
  speaker: {
    body: rect(34, 18, 52, 86),
    hole: `${circ(60, 72, 16)}${circ(60, 38, 7)}`,
    accent: circ(60, 72, 7),
  },
  camera: {
    body: rect(16, 40, 88, 56),
    accent: `${rect(42, 28, 36, 14)}${rect(86, 46, 10, 6)}`,
    hole: circ(60, 68, 18),
  },
  tablet: { body: rect(28, 16, 64, 90), hole: rect(36, 24, 48, 70), accent: rect(54, 98, 12, 4) },
  plate: {
    body: circ(60, 64, 36),
    hole: circ(60, 64, 22),
    accent: `${circ(60, 64, 12)}${rect(12, 28, 6, 70)}${rect(102, 28, 6, 70)}`,
  },
  cup: {
    body: 'M24 44h60v24a30 30 0 0 1-60 0z',
    accent: `M84 50h6a12 12 0 0 1 0 24h-8v-8h8a4 4 0 0 0 0-8h-6z${rect(20, 98, 68, 6)}${rect(40, 16, 6, 18)}${rect(58, 16, 6, 18)}`,
  },
  gift: {
    body: rect(22, 50, 76, 52),
    accent: `${rect(16, 38, 88, 14)}${rect(55, 38, 10, 64)}M60 38c-8-18-32-20-30-6 2 8 22 6 30 6zm0 0c8-18 32-20 30-6-2 8-22 6-30 6z`,
  },
  card: {
    body: rect(12, 30, 96, 62),
    accent: `${rect(12, 44, 96, 12)}${rect(24, 72, 26, 8)}`,
    hole: rect(80, 68, 16, 14),
  },
  ticket: {
    body: `M12 36h96v16a10 10 0 0 0 0 18v16H12V70a10 10 0 0 0 0-18z`,
    accent: `${rect(76, 40, 4, 8)}${rect(76, 56, 4, 8)}${rect(76, 72, 4, 8)}`,
  },
  leaf: {
    body: 'M18 100C18 54 48 24 104 20c0 54-30 80-86 80z',
    accent: 'M20 98c22-24 40-42 66-58l4 4C64 60 46 78 26 102z',
  },
  pot: {
    body: 'M20 56h80v24a24 24 0 0 1-24 24H44a24 24 0 0 1-24-24z',
    accent: `${rect(10, 50, 100, 8)}M38 50c0-14 10-22 22-22s22 8 22 22z${rect(56, 18, 8, 12)}`,
  },
  bed: {
    body: `${rect(12, 66, 96, 20)}${rect(12, 34, 8, 66)}${rect(100, 66, 8, 34)}`,
    accent: `M46 66V50h44a12 12 0 0 1 12 12v4z${circ(32, 56, 10)}`,
  },
  plant: {
    body: 'M36 70h48l-8 34H44z',
    accent:
      'M58 72V42h4v30zM60 52c-16-2-26-14-24-30 16 2 24 14 24 30zm0 8c14-2 24-12 24-28-16 0-24 12-24 28z',
  },
  shoe: {
    body: 'M10 78c0-14 4-34 10-42 8 4 18 8 28 4l12 14c16 6 36 8 48 14 6 2 8 8 8 12v8H10z',
    accent: `${rect(10, 86, 106, 10)}`,
  },
  bag: {
    body: 'M14 50h92l-8 50H22z',
    accent: `M38 50c0-18 10-28 22-28s22 10 22 28h-8c0-12-6-20-14-20s-14 8-14 20z${rect(14, 64, 92, 6)}`,
  },
  glasses: {
    body: `${circ(34, 64, 20)}${circ(86, 64, 20)}`,
    hole: `${circ(34, 64, 12)}${circ(86, 64, 12)}`,
    accent: `${rect(52, 56, 16, 6)}`,
  },
  vase: {
    body: 'M46 18h28v10c0 10 18 20 18 44 0 20-14 34-32 34S28 92 28 72c0-24 18-34 18-44z',
    accent: rect(30, 66, 60, 8),
  },
  balloon: {
    body: 'M60 14c-24 0-38 18-38 38 0 22 16 36 32 42h12c16-6 32-20 32-42 0-20-14-38-38-38z',
    accent: `${rect(50, 96, 20, 14)}M58 14h4v80h-4z`,
  },
  wave: {
    body: 'M4 74c10-14 20-14 30 0s20 14 30 0 20-14 30 0 16 12 26 4v46H4z',
    accent: `${circ(86, 34, 14)}`,
  },
  medal: { body: circ(60, 78, 26), accent: 'M38 14l22 44 22-44h-12L60 38 50 14z', hole: circ(60, 78, 12) },
  jar: { body: rect(30, 40, 60, 64), accent: `${rect(26, 24, 68, 16)}${rect(30, 64, 60, 10)}` },
  robot: {
    body: circ(60, 64, 40),
    hole: circ(60, 64, 14),
    accent: `${rect(38, 36, 8, 8)}${circ(60, 64, 6)}`,
  },
  drop: {
    body: 'M60 10s34 36 34 62a34 34 0 0 1-68 0c0-26 34-62 34-62z',
    accent: 'M46 72a14 14 0 0 0 14 14v8a22 22 0 0 1-22-22z',
  },
  jacket: { body: 'M40 20l20 12 20-12 26 16-10 28-10-4v48H34V60l-10 4-10-28z', accent: rect(57, 32, 6, 76) },
  koi: {
    body: 'M8 62c14-18 44-24 66-14 10 4 18 10 26 10-6 0-14 6-26 10-22 10-52 8-66-6z',
    accent: `M96 58l20-18-6 18 6 18z${rect(24, 52, 18, 10)}${rect(52, 60, 14, 8)}`,
    hole: rect(18, 58, 5, 5),
  },
  chat: {
    body: 'M14 22h92v58H52l-22 20V80H14z',
    hole: `${rect(32, 46, 10, 10)}${rect(55, 46, 10, 10)}${rect(78, 46, 10, 10)}`,
  },
  wallet: {
    body: rect(14, 34, 92, 64),
    accent: `${rect(14, 26, 76, 12)}${rect(72, 56, 34, 22)}`,
    hole: rect(82, 62, 8, 8),
  },
  grid: {
    body: `${rect(16, 16, 40, 40)}${rect(64, 16, 40, 40)}${rect(16, 64, 40, 40)}`,
    accent: rect(64, 64, 40, 40),
  },
};

export function shapeForName(name: string): ShapeName {
  const n = name.toLowerCase();
  const rules: [string, ShapeName][] = [
    ['flight', 'plane'],
    ['lounge', 'cup'],
    ['trolley', 'suitcase'],
    ['rail', 'ticket'],
    ['trek', 'mountain'],
    ['villa', 'wave'],
    ['headphones', 'headphones'],
    ['earbuds', 'headphones'],
    ['smartwatch', 'watch'],
    ['e-reader', 'book'],
    ['speaker', 'speaker'],
    ['camera', 'camera'],
    ['tablet', 'tablet'],
    ['dinner', 'plate'],
    ['delivery', 'plate'],
    ['brunch', 'plate'],
    ['coffee', 'cup'],
    ['chocolate', 'gift'],
    ['spice', 'jar'],
    ['movie', 'ticket'],
    ['bookstore', 'book'],
    ['spa', 'leaf'],
    ['fuel', 'drop'],
    ['gift card', 'card'],
    ['fryer', 'pot'],
    ['dutch', 'pot'],
    ['mixer', 'pot'],
    ['espresso', 'cup'],
    ['vacuum', 'robot'],
    ['bedsheet', 'bed'],
    ['plant', 'plant'],
    ['shoes', 'shoe'],
    ['weekender', 'bag'],
    ['stole', 'gift'],
    ['sunglasses', 'glasses'],
    ['jacket', 'jacket'],
    ['analogue', 'watch'],
    ['pottery', 'vase'],
    ['cooking', 'pot'],
    ['balloon', 'balloon'],
    ['scuba', 'wave'],
    ['marathon', 'medal'],
  ];
  return rules.find(([k]) => n.includes(k))?.[1] ?? 'gift';
}
