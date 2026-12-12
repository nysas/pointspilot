/** The menu styles a visitor can pick from. Ported from the design mock (all but its "pill"). */
export const VARIANTS = [
  {
    id: 'morph',
    name: 'Morphing panel',
    note: 'The button swells into a panel; each link swaps the picture tile by tile.',
  },
  { id: 'top', name: 'Top bar', note: 'The header itself drops open with a spring and settles.' },
  {
    id: 'layers',
    name: 'Layered drawer',
    note: 'Three sheets of colour fall from the top, one after another.',
  },
  {
    id: 'push-right',
    name: 'Right push',
    note: 'The site slides left. The menu was under it the whole time.',
  },
  { id: 'bottom', name: 'Bottom bar', note: 'A bar at the foot of the screen grows up into the menu.' },
  { id: 'serif', name: 'Serif drawer', note: 'A drawer grows out of the button, links set in Bodoni.' },
  {
    id: 'diagonal',
    name: 'Diagonal',
    note: 'The page tips away down and to the right; links slide in on the same angle.',
  },
  { id: 'drop', name: 'Page drop', note: 'The page sinks and the other pages hang above it.' },
  { id: 'push-down', name: 'Push down', note: 'The site moves down to show the links laid underneath.' },
] as const;

export type VariantId = (typeof VARIANTS)[number]['id'];

export const DEFAULT_VARIANT: VariantId = 'layers';
export const VARIANT_KEY = 'pp.menu';

export const isVariant = (v: unknown): v is VariantId => VARIANTS.some((x) => x.id === v);

/** Variants that move the whole site (and header) aside rather than covering it. */
export const MOVES_SITE: ReadonlySet<VariantId> = new Set(['push-right', 'diagonal', 'drop', 'push-down']);

/**
 * Which style's geometry the page is (or was last) moved by. Moved elements pivot by this, so the
 * pivot doesn't jump while the page travels home after a switch.
 */
export const movedBy = (shown: boolean, variant: VariantId, leaving: VariantId | null): VariantId =>
  shown && MOVES_SITE.has(variant) ? variant : leaving && MOVES_SITE.has(leaving) ? leaving : variant;

/** Variants that lay a surface over the header's row, so the header bar goes clear while open. */
export const CLEARS_HEADER: ReadonlySet<VariantId> = new Set(['morph', 'top', 'layers', 'serif']);

/**
 * How long each style takes to put itself away, in ms. Used to choreograph a style switch:
 * the old one starts closing, the new one opens part-way through, the old one unmounts at the end.
 */
export const CLOSE_MS: Record<VariantId, number> = {
  layers: 1050,
  morph: 450,
  top: 620,
  'push-right': 850,
  bottom: 560,
  serif: 800,
  diagonal: 950,
  drop: 850,
  'push-down': 850,
};

/** When to move focus into a freshly opened menu: once its links have arrived. */
export const FOCUS_MS: Record<VariantId, number> = {
  layers: 320,
  morph: 180,
  top: 140,
  'push-right': 200,
  bottom: 160,
  serif: 220,
  diagonal: 260,
  drop: 260,
  'push-down': 220,
};
