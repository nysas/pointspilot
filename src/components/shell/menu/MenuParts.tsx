/** The pieces every menu style shares: the links, the picture, the style picker and the theme switch. */
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTheme, type ThemeMode } from '../../../features/theme/theme';
import { MosaicArt } from '../../mosaic/MosaicArt';
import { useMenu } from '../menuState';
import { HOME_LINK, NAV_LINKS } from '../nav';
import { loadSerifFont } from './dom';
import { VARIANTS, type VariantId } from './variants';
import p from './MenuParts.module.css';

interface LinksProps {
  shown: boolean;
  cur: number;
  onHover?: (i: number) => void;
  /** Bodoni, for the serif drawer. */
  serif?: boolean;
  /** How links arrive: rising out of their own line box, or left to the variant's CSS. */
  enter?: 'rise' | 'none';
  /** Delay before the first link rises, so it lands after the surface does. */
  base?: number;
  className?: string;
}

/** The link list every style shares. Words and a line of context; a tile slides in ahead of the hovered one. */
export function Links({
  shown,
  cur,
  onHover,
  serif,
  enter = 'rise',
  base = 160,
  className = '',
}: LinksProps) {
  return (
    <nav aria-label="Main" className={className}>
      <ul
        className={`${p.links} ${serif ? p.serif : ''}`}
        data-enter={enter}
        data-shown={shown}
        style={{ '--base': `${base}ms` } as CSSProperties}
        onPointerLeave={() => onHover?.(Math.max(0, cur))}
      >
        {NAV_LINKS.map((l, i) => (
          <li key={l.to} style={{ '--i': i } as CSSProperties}>
            <Link
              to={l.to}
              className={p.link}
              aria-current={i === cur ? 'page' : undefined}
              onPointerEnter={() => onHover?.(i)}
              onFocus={() => onHover?.(i)}
            >
              <span className={p.label}>{l.label}</span>
              <span className={p.line}>{l.line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The current link's picture. Changing link flips it over tile by tile (MosaicArt does the flip). */
export function Picture({
  i,
  shown,
  cols = 20,
  rows = 15,
  className = '',
}: {
  i: number;
  shown: boolean;
  cols?: number;
  rows?: number;
  className?: string;
}) {
  const link = NAV_LINKS[i] ?? HOME_LINK;
  return (
    <figure className={`${p.pic} ${className}`}>
      {shown ? <MosaicArt shape={link.shape} scheme={link.scheme} cols={cols} rows={rows} label="" /> : <i />}
      <figcaption>{link.line}</figcaption>
    </figure>
  );
}

const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

function ThemeSwitch() {
  const { mode, setMode } = useTheme();
  const id = useId();
  return (
    <div className={p.theme}>
      <span className={p.k} id={id}>
        Theme
      </span>
      <div className={p.seg} role="group" aria-labelledby={id}>
        {MODES.map((m) => (
          <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Pick how the menu opens. A toolbar of toggle buttons: arrow keys move between styles, Enter or
 * a click picks one, and the menu re-opens in that style straight away. The line underneath
 * describes whichever style is under the pointer or focus.
 */
function StylePicker({ scope }: { scope: string }) {
  const { variant, setVariant, picked } = useMenu();
  const [peek, setPeek] = useState<VariantId | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const noteId = useId();
  const showing = VARIANTS.find((v) => v.id === (peek ?? variant)) ?? VARIANTS[0];

  // On narrow menus the row scrolls sideways. Start with the chosen style in view, its neighbour
  // on the left showing whole, and fade only the edges that have more styles behind them.
  useEffect(() => {
    const row = bar.current;
    if (!row) return;
    const edges = () => {
      const max = row.scrollWidth - row.clientWidth;
      row.dataset.more =
        max <= 1 ? 'none' : row.scrollLeft <= 1 ? 'end' : row.scrollLeft >= max - 1 ? 'start' : 'both';
    };
    const on = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    const before = on?.previousElementSibling as HTMLElement | null | undefined;
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = (before ?? on).offsetLeft;
    edges();
    const ro = new ResizeObserver(edges);
    ro.observe(row);
    row.addEventListener('scroll', edges, { passive: true });
    return () => {
      ro.disconnect();
      row.removeEventListener('scroll', edges);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const opts = Array.from(bar.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const at = opts.indexOf(document.activeElement as HTMLButtonElement);
    const n = opts.length;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? n - 1
          : (at + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    e.preventDefault();
    opts[next]?.focus();
    opts[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const pick = (v: VariantId) => {
    if (v === 'serif') loadSerifFont();
    setPeek(v);
  };

  return (
    <div className={p.picker}>
      <div className={p.pickHead}>
        <span className={p.k} id={labelId}>
          Menu style
        </span>
        {/* A quiet confirmation that the choice will be there next visit. */}
        <AnimatePresence>
          {picked === variant && (
            <motion.span
              key={picked}
              className={p.saved}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0, transition: { delay: 0.35, duration: 0.3 } }}
              exit={{ opacity: 0, transition: { duration: 0.4 } }}
            >
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 6.5 4.8 9 10 3" />
              </svg>
              Remembered on this device
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <LayoutGroup id={`pick-${scope}`}>
        <div
          ref={bar}
          className={p.opts}
          role="toolbar"
          aria-labelledby={labelId}
          aria-describedby={noteId}
          onKeyDown={onKeyDown}
          onPointerLeave={() => setPeek(null)}
          data-lenis-prevent
        >
          {VARIANTS.map((v) => {
            const on = v.id === variant;
            return (
              <button
                key={v.id}
                type="button"
                className={p.opt}
                aria-pressed={on}
                tabIndex={on ? 0 : -1}
                data-variant-option={v.id}
                onPointerEnter={() => pick(v.id)}
                onFocus={() => pick(v.id)}
                onBlur={() => setPeek(null)}
                onClick={() => setVariant(v.id)}
              >
                {v.name}
                {on && (
                  <motion.i
                    layoutId="mark"
                    className={p.mark}
                    transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </LayoutGroup>
      <div className={p.peek}>
        {/* A thumbnail of the style's motion, looping while you consider it. */}
        <span
          key={showing.id}
          className={p.preview}
          data-v={showing.id}
          data-live={peek !== null}
          aria-hidden="true"
        >
          <i className={p.pvMenu} />
          <i className={p.pvMenu} />
          <i className={p.pvMenu} />
          <i className={p.pvPage} />
        </span>
        <p className={p.note} id={noteId}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={showing.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {showing.note}
            </motion.span>
          </AnimatePresence>
        </p>
      </div>
    </div>
  );
}

/** Style picker, theme switch and (in roomier styles) the small print. */
export function MenuMeta({
  scope,
  fine = false,
  className = '',
}: {
  scope: string;
  fine?: boolean;
  className?: string;
}) {
  return (
    <div className={`${p.meta} ${className}`}>
      <div className={p.metaRow}>
        <StylePicker scope={scope} />
        <ThemeSwitch />
      </div>
      {fine && (
        <p className={p.small}>
          Mock data for one cardholder, Priya. Nothing here moves real points or money.{' '}
          <Link to="/observability">LLM call log</Link>
        </p>
      )}
    </div>
  );
}

/** Dims the page behind covering styles; a click on it closes the menu. */
export function Scrim({
  shown,
  onClose,
  className = '',
}: {
  shown: boolean;
  onClose: () => void;
  className?: string;
}) {
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key="scrim"
          className={`${p.scrim} ${className}`}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={onClose}
        />
      )}
    </AnimatePresence>
  );
}
