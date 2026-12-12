/**
 * The site menu in nine styles, ported from the design mock. Each style is its own component;
 * <Menu> renders the chosen one, plus the previous one for as long as it takes to put itself
 * away after a switch. Styles that move the whole site (push-right, diagonal, drop, push-down)
 * live under the page: Layout and Header move the page and header aside to reveal them.
 */
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from '../../../lib/hooks';
import { MosaicArt } from '../../mosaic/MosaicArt';
import { useMenu } from '../menuState';
import { NAV_LINKS } from '../nav';
import { MENU_ID, loadSerifFont } from './dom';
import { useCurrent, usePicture } from './hooks';
import { Links, MenuMeta, Picture, Scrim } from './MenuParts';
import { VARIANTS, type VariantId } from './variants';
import p from './MenuParts.module.css';
import v from './Menu.module.css';

/** One overshoot on the way open, none on the way shut. */
const springOpen: Transition = { type: 'spring', stiffness: 320, damping: 19, mass: 0.9 };
const springShut: Transition = { type: 'spring', stiffness: 420, damping: 38 };
const instant: Transition = { duration: 0 };
const fade: Transition = { duration: 0.2, ease: 'linear' };

interface VariantProps {
  /** On screen now. */
  shown: boolean;
  /** The chosen style (as opposed to one that is leaving after a switch). Owns the menu's id. */
  current: boolean;
}

/**
 * Dialog attributes for a style's root. Only the chosen style carries the id the trigger points at,
 * and a closed menu is not announced as a dialog at all (it is also inert).
 */
const dialog = (current: boolean, shown = true, label = 'Site menu') => ({
  id: current ? MENU_ID : undefined,
  role: shown ? ('dialog' as const) : undefined,
  'aria-modal': shown ? true : undefined,
  'aria-label': shown ? label : undefined,
});

// ── 1 · Morphing panel: the Menu button's surface swells into the panel ───────────
function MorphMenu({ shown, current }: VariantProps) {
  const { setOpen } = useMenu();
  const cur = useCurrent();
  const [pic, setPic] = usePicture(cur, shown);
  const reduced = useReducedMotion();
  return (
    <div className={v.host} id={current ? MENU_ID : undefined}>
      <Scrim shown={shown} onClose={() => setOpen(false)} />
      <AnimatePresence>
        {shown && (
          <motion.div
            key="panel"
            {...dialog(false)}
            layoutId={reduced ? undefined : 'menu-surface'}
            className={v.morph}
            data-lenis-prevent
            initial={reduced ? { opacity: 0 } : undefined}
            animate={reduced ? { opacity: 1 } : undefined}
            exit={reduced ? { opacity: 0 } : undefined}
            transition={reduced ? fade : springOpen}
            style={{ borderRadius: 2 }}
          >
            <motion.div
              className={v.morphInner}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { delay: reduced ? 0 : 0.16, duration: 0.25 } }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
            >
              <Links shown={shown} cur={cur} onHover={setPic} base={170} />
              <div className={v.side}>
                <Picture i={pic} shown={shown} className={v.wideOnly} />
                <MenuMeta scope="morph" fine />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── 2 · Top bar: the header's own bar drops open with a spring ──────────────────
function TopMenu({ shown, current }: VariantProps) {
  const { setOpen } = useMenu();
  const cur = useCurrent();
  const [pic, setPic] = usePicture(cur, shown);
  const reduced = useReducedMotion();
  return (
    <>
      <Scrim shown={shown} onClose={() => setOpen(false)} className={v.topScrim} />
      <motion.div
        {...dialog(current, shown)}
        className={v.top}
        data-shown={shown}
        data-leaving={!current}
        inert={!shown}
        initial={false}
        animate={{ height: shown ? 'auto' : 64 }}
        transition={reduced ? instant : shown ? springOpen : springShut}
      >
        <AnimatePresence>
          {shown && (
            <motion.div
              key="inner"
              className={v.topInner}
              data-lenis-prevent
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0, transition: reduced ? fade : { delay: 0.12 } }}
              exit={{ opacity: 0, y: reduced ? 0 : -8, transition: { duration: 0.12 } }}
            >
              <Links shown={shown} cur={cur} onHover={setPic} base={140} />
              <div className={v.side}>
                <Picture i={pic} shown={shown} className={v.wideOnly} />
                <MenuMeta scope="top" fine />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  );
}

// ── 3 · Layered drawer: three sheets fall in sequence; links rise out of their lines ──
function LayersMenu({ shown, current }: VariantProps) {
  const cur = useCurrent();
  const [pic, setPic] = usePicture(cur, shown);
  return (
    <div {...dialog(current, shown)} className={v.lay} data-open={shown} inert={!shown}>
      <i className={`${v.sheet} ${v.sheetA}`} />
      <i className={`${v.sheet} ${v.sheetB}`} />
      <div className={`${v.sheet} ${v.sheetC}`} data-lenis-prevent>
        <div className={v.layInner}>
          <Links shown={shown} cur={cur} onHover={setPic} base={520} />
          <div className={v.side}>
            <Picture i={pic} shown={shown} className={v.wideOnly} />
            <MenuMeta scope="layers" fine />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 4 · Right push: the site slides left; the menu was under it the whole time ──
function PushRightMenu({ shown, current }: VariantProps) {
  const cur = useCurrent();
  return (
    <div
      {...dialog(current, shown)}
      className={`${v.under} ${v.pr} ${p.dark}`}
      data-open={shown}
      inert={!shown}
      data-lenis-prevent
    >
      <Links shown={shown} cur={cur} base={280} />
      <MenuMeta scope="push-right" fine />
    </div>
  );
}

// ── 5 · Bottom bar: a bar at the foot of the screen grows up into the menu ──────
function useViewportWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1024 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

function BottomMenu({ shown, current }: VariantProps) {
  const { open, toggle, setOpen } = useMenu();
  const cur = useCurrent();
  const [pic, setPic] = usePicture(cur, shown);
  const reduced = useReducedMotion();
  const vw = useViewportWidth();
  const w = Math.min(760, vw - 24);
  const closedW = Math.min(320, w);
  const here = NAV_LINKS[cur]?.label ?? 'PointsPilot';
  const t = reduced ? instant : shown ? springOpen : springShut;
  return (
    <>
      <Scrim shown={shown} onClose={() => setOpen(false)} className={v.bmScrim} />
      <motion.div
        id={current ? MENU_ID : undefined}
        className={`${v.bm} ${p.dark}`}
        data-open={shown}
        {...(shown ? { role: 'dialog' as const, 'aria-modal': true, 'aria-label': 'Site menu' } : {})}
        initial={{ y: 96, opacity: 0, width: closedW, height: 56 }}
        animate={{
          y: current ? 0 : 96,
          opacity: current ? 1 : 0,
          width: shown ? w : closedW,
          height: shown ? 'auto' : 56,
        }}
        transition={{
          default: t,
          y: reduced ? fade : { type: 'spring', stiffness: 300, damping: 30, delay: current ? 0.15 : 0 },
          opacity: { duration: 0.25, delay: current ? 0.15 : 0 },
        }}
      >
        <button
          type="button"
          className={v.bmBar}
          data-menu-trigger={current ? '' : undefined}
          tabIndex={current ? 0 : -1}
          aria-expanded={open}
          aria-controls={MENU_ID}
          aria-label={open ? 'Close menu' : `Menu. You are on ${here}`}
          onClick={toggle}
        >
          <span className={v.roll} data-open={shown} aria-hidden="true">
            <span>Menu</span>
            <span>Close</span>
          </span>
          <span className={v.bmHere} aria-hidden="true">
            {here}
          </span>
        </button>
        <AnimatePresence>
          {shown && (
            <motion.div
              key="inner"
              className={v.bmInner}
              data-lenis-prevent
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0, transition: reduced ? fade : { delay: 0.14 } }}
              exit={{ opacity: 0, y: reduced ? 0 : 10, transition: { duration: 0.1 } }}
            >
              <Links shown={shown} cur={cur} onHover={setPic} base={150} />
              <div className={v.side}>
                <Picture i={pic} shown={shown} cols={16} rows={12} className={v.wideOnly} />
                <MenuMeta scope="bottom" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  );
}

// ── 6 · Serif drawer: grows out of the button as a circle; links in Bodoni ──────
function SerifMenu({ shown, current }: VariantProps) {
  const { setOpen } = useMenu();
  const cur = useCurrent();
  useEffect(() => loadSerifFont(), []);
  return (
    <>
      <Scrim shown={shown} onClose={() => setOpen(false)} />
      <div {...dialog(current, shown)} className={v.sd} data-open={shown} inert={!shown}>
        <div className={`${v.sdPanel} ${p.dark}`} data-lenis-prevent>
          <Links shown={shown} cur={cur} serif base={260} />
          <MenuMeta scope="serif" fine />
        </div>
      </div>
    </>
  );
}

// ── 7 · Diagonal: the page tips away; links slide in on the same angle ──────────
function DiagonalMenu({ shown, current }: VariantProps) {
  const cur = useCurrent();
  return (
    <div
      {...dialog(current, shown)}
      className={`${v.under} ${v.dg} ${p.dark}`}
      data-open={shown}
      inert={!shown}
      data-lenis-prevent
    >
      <Links shown={shown} cur={cur} enter="none" className={v.dgLinks} />
      <MenuMeta scope="diagonal" className={v.dgMeta} />
    </div>
  );
}

// ── 8 · Page drop: the page sinks and the other pages hang above it ─────────────
function DropMenu({ shown, current }: VariantProps) {
  const cur = useCurrent();
  return (
    <div
      {...dialog(current, shown)}
      className={`${v.under} ${v.pd} ${p.dark}`}
      data-open={shown}
      inert={!shown}
      data-lenis-prevent
    >
      <nav aria-label="Main" className={v.pdNav}>
        <ul className={v.pdPages}>
          {NAV_LINKS.map((l, i) => (
            <li key={l.to} style={{ '--i': i } as CSSProperties}>
              <Link to={l.to} className={v.pdPage} aria-current={i === cur ? 'page' : undefined}>
                <MosaicArt shape={l.shape} scheme={l.scheme} cols={12} rows={9} label="" />
                {i === cur && (
                  <span className={v.here} aria-hidden="true">
                    You are here
                  </span>
                )}
                <b>{l.label}</b>
                <span>{l.line}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <MenuMeta scope="drop" />
    </div>
  );
}

// ── 9 · Push down: the site moves down to show the links laid underneath ────────
function PushDownMenu({ shown, current }: VariantProps) {
  const cur = useCurrent();
  const ref = useRef<HTMLDivElement>(null);
  // The page moves down by exactly the menu's height, whatever the viewport and wrapping.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const html = document.documentElement;
    const ro = new ResizeObserver(() => html.style.setProperty('--menu-pdn-h', `${el.offsetHeight}px`));
    ro.observe(el);
    html.style.setProperty('--menu-pdn-h', `${el.offsetHeight}px`);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      {...dialog(current, shown)}
      className={`${v.under} ${v.pdn} ${p.dark}`}
      data-open={shown}
      inert={!shown}
      data-lenis-prevent
    >
      <Links shown={shown} cur={cur} base={300} className={v.pdnLinks} />
      <MenuMeta scope="push-down" />
    </div>
  );
}

function renderVariant(id: VariantId, props: VariantProps): JSX.Element {
  switch (id) {
    case 'morph':
      return <MorphMenu {...props} />;
    case 'top':
      return <TopMenu {...props} />;
    case 'layers':
      return <LayersMenu {...props} />;
    case 'push-right':
      return <PushRightMenu {...props} />;
    case 'bottom':
      return <BottomMenu {...props} />;
    case 'serif':
      return <SerifMenu {...props} />;
    case 'diagonal':
      return <DiagonalMenu {...props} />;
    case 'drop':
      return <DropMenu {...props} />;
    case 'push-down':
      return <PushDownMenu {...props} />;
  }
}

/** The chosen menu style, plus the previous one while it puts itself away after a switch. */
export function Menu() {
  const { variant, leaving, shown, picked } = useMenu();
  const ids = leaving && leaving !== variant ? [leaving, variant] : [variant];
  const name = VARIANTS.find((x) => x.id === picked)?.name;
  return (
    <>
      <p className="sr-only" aria-live="polite">
        {name ? `Menu style: ${name}. Remembered on this device.` : ''}
      </p>
      {ids.map((id) => (
        <div key={id} className={v.slot} data-variant={id}>
          {renderVariant(id, { shown: id === variant && shown, current: id === variant })}
        </div>
      ))}
    </>
  );
}
