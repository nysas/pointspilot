import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useLatest } from '../../lib/hooks';
import { smooth } from '../../lib/smooth';
import { storage } from '../../lib/storage';
import {
  focusInto,
  lockScroll,
  menuTrigger,
  prefersReducedMotion,
  recordOrigin,
  trapTab,
  unlockScroll,
} from './menu/dom';
import { loadMenuUi, type MenuUi } from './menu/load';
import { CLOSE_MS, DEFAULT_VARIANT, FOCUS_MS, VARIANT_KEY, isVariant, type VariantId } from './menu/variants';

interface MenuApi {
  /** The menu is open (aria-expanded, page inert, scroll locked). */
  open: boolean;
  /** The current style is on screen. False for a moment while one style hands over to another. */
  shown: boolean;
  variant: VariantId;
  /** The previous style, still putting itself away after a switch. */
  leaving: VariantId | null;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  /** Picks a style. While open, the old style closes and the new one opens in its place. */
  setVariant: (v: VariantId) => void;
  /** The style just picked, for a moment, so the picker can confirm it was remembered. */
  picked: VariantId | null;
  /** The menu's motion-powered UI, once loaded. Null until the menu is first wanted. */
  ui: MenuUi | null;
  /** Starts loading the menu UI early (hover or focus on the trigger), so opening is instant. */
  preload: () => void;
}

const Ctx = createContext<MenuApi | null>(null);

const readVariant = (): VariantId =>
  storage.get(VARIANT_KEY, (v) => (isVariant(v) ? v : null)) ?? DEFAULT_VARIANT;

export function MenuProvider({ children }: { children: ReactNode }) {
  const [open, setOpenRaw] = useState(false);
  const [handing, setHanding] = useState(false);
  const [variant, setVariantRaw] = useState<VariantId>(readVariant);
  const [leaving, setLeaving] = useState<VariantId | null>(null);
  const [picked, setPicked] = useState<VariantId | null>(null);
  const [ui, setUi] = useState<MenuUi | null>(null);
  const uiRef = useLatest(ui);
  /**
   * Opening was asked for (on this path) before the menu UI had loaded: open as soon as it has
   * mounted, unless the page changed in the meantime.
   */
  const openWhenReady = useRef<string | null>(null);
  const timers = useRef<number[]>([]);
  const pickedTimer = useRef(0);
  /** Where focus should land when the menu next appears (a style option after a switch). */
  const focusNext = useRef<string | undefined>(undefined);
  const { pathname } = useLocation();
  const pathRef = useLatest(pathname);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const preload = useCallback(() => {
    loadMenuUi().then(
      (m) => setUi((cur) => cur ?? m),
      () => {
        // Offline or a stale deploy: the button stays usable and the next press retries.
        openWhenReady.current = null;
      },
    );
  }, []);

  const setOpen = useCallback(
    (v: boolean) => {
      clearTimers();
      setHanding(false);
      if (v) {
        if (!uiRef.current) {
          openWhenReady.current = pathRef.current;
          preload();
          return;
        }
        recordOrigin();
        setOpenRaw(true);
        return;
      }
      openWhenReady.current = null;
      setOpenRaw(false);
      requestAnimationFrame(() => menuTrigger()?.focus({ preventScroll: true }));
    },
    [preload, uiRef, pathRef],
  );

  // The first open waits for the menu UI to mount closed (two frames), so its opening
  // transition plays from the closed state exactly as on every later open.
  useEffect(() => {
    if (!ui || openWhenReady.current === null) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const wanted = openWhenReady.current === pathRef.current;
        openWhenReady.current = null;
        if (!wanted) return;
        recordOrigin();
        setOpenRaw(true);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [ui, pathRef]);

  // The bottom-bar style draws its own trigger, so it needs the menu UI on screen from the start.
  useEffect(() => {
    if (variant === 'bottom') preload();
  }, [variant, preload]);

  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  const setVariant = useCallback(
    (v: VariantId) => {
      if (v === variant) return;
      storage.set(VARIANT_KEY, v);
      setPicked(v);
      window.clearTimeout(pickedTimer.current);
      pickedTimer.current = window.setTimeout(() => setPicked(null), 2800);
      if (!open) {
        setVariantRaw(v);
        return;
      }
      // Hand over: the old style starts closing, the new one opens part-way through.
      clearTimers();
      const reduced = prefersReducedMotion();
      focusNext.current = `[data-variant-option="${v}"]`;
      setLeaving(variant);
      setVariantRaw(v);
      setHanding(true);
      timers.current.push(
        window.setTimeout(
          () => {
            recordOrigin();
            setHanding(false);
          },
          reduced ? 140 : Math.round(CLOSE_MS[variant] * 0.5),
        ),
        window.setTimeout(() => setLeaving(null), (reduced ? 260 : CLOSE_MS[variant]) + 60),
      );
    },
    [open, variant],
  );

  // A route change always closes the menu (it happens under the tile wipe).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpenRaw(false);
    setHanding(false);
  }

  useEffect(
    () => () => {
      clearTimers();
      window.clearTimeout(pickedTimer.current);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.dataset.menu = variant;
  }, [variant]);

  const api = useMemo<MenuApi>(
    () => ({
      open,
      shown: open && !handing,
      variant,
      leaving,
      setOpen,
      toggle,
      setVariant,
      picked,
      ui,
      preload,
    }),
    [open, handing, variant, leaving, setOpen, toggle, setVariant, picked, ui, preload],
  );
  const apiRef = useLatest(api);

  // While open: lock scroll, Esc closes, Tab stays inside.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('menu-open', open);
    if (!open) return;
    lockScroll();
    smooth.stop();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        apiRef.current.setOpen(false);
      } else trapTab(e);
    };
    // Rotating the phone (or resizing) while open: re-anchor the pivots to the new viewport and
    // let everything snap to its new geometry instead of sliding there.
    let settle = 0;
    const onResize = () => {
      html.dataset.menuResizing = '';
      recordOrigin();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => delete html.dataset.menuResizing, 220);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(settle);
      delete html.dataset.menuResizing;
      html.classList.remove('menu-open');
      unlockScroll();
      smooth.start();
    };
  }, [open, apiRef]);

  // Move focus in once the links have arrived.
  const shown = api.shown;
  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(
      () => {
        focusInto(focusNext.current);
        focusNext.current = undefined;
      },
      prefersReducedMotion() ? 60 : FOCUS_MS[variant],
    );
    return () => window.clearTimeout(id);
  }, [shown, variant]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useMenu(): MenuApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useMenu must be used inside <MenuProvider>');
  return c;
}
