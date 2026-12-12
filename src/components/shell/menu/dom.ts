/** DOM helpers the menu shares: trigger lookup, the focus trap, page geometry and the serif font. */

export const MENU_ID = 'site-menu';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const visible = (el: Element): boolean => el.getClientRects().length > 0 && !el.closest('[inert]');

/** The button that opens the menu right now: the header's, or the bottom bar's. */
export function menuTrigger(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[data-menu-trigger]');
  for (const el of all) if (visible(el)) return el;
  return null;
}

function focusables(root: Element | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => visible(el) && el.tabIndex >= 0,
  );
}

/** Everything Tab may reach while the menu is open: the trigger, then the menu's own controls. */
export function trapStops(): HTMLElement[] {
  const root = document.getElementById(MENU_ID);
  const trigger = menuTrigger();
  const inside = focusables(root);
  return trigger && !root?.contains(trigger) ? [trigger, ...inside] : inside;
}

/** Keeps Tab and Shift+Tab cycling inside the menu. */
export function trapTab(e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  cycleFocus(e, trapStops());
}

/** Keeps Tab and Shift+Tab cycling inside `root` (a dialog, say). */
export function trapTabWithin(root: Element | null, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  cycleFocus(e, focusables(root));
}

function cycleFocus(e: KeyboardEvent, stops: HTMLElement[]): void {
  const active = document.activeElement as HTMLElement | null;
  const at = active ? stops.indexOf(active) : -1;
  e.preventDefault();
  if (!stops.length) return;
  const next =
    at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
  stops[next]?.focus();
}

/** Puts focus somewhere sensible inside a freshly opened menu. */
export function focusInto(selector?: string): void {
  const root = document.getElementById(MENU_ID);
  if (!root) return;
  const pick =
    (selector && root.querySelector<HTMLElement>(selector)) ||
    root.querySelector<HTMLElement>('a[aria-current="page"]') ||
    focusables(root)[0];
  pick?.focus({ preventScroll: true });
}

const setVar = (name: string, value: string) => document.documentElement.style.setProperty(name, value);

/**
 * Records where the page and the trigger are at the moment of opening, as CSS variables:
 * --menu-vy (the viewport's centre, in page coordinates) lets moved pages pivot about what you
 * were looking at, and --menu-sy/--menu-vh (the scroll offset and viewport height) clip a moved
 * page to that window; --menu-ox/--menu-oy let the serif drawer grow out of the button.
 */
export function recordOrigin(): void {
  setVar('--menu-vy', `${Math.round(window.scrollY + window.innerHeight / 2)}px`);
  // The window of the page that was on screen: styles that move the page move only this window.
  setVar('--menu-sy', `${Math.round(window.scrollY)}px`);
  setVar('--menu-vh', `${window.innerHeight}px`);
  const r = menuTrigger()?.getBoundingClientRect();
  setVar('--menu-ox', `${Math.round(r ? r.left + r.width / 2 : window.innerWidth - 60)}px`);
  setVar('--menu-oy', `${Math.round(r ? r.top + r.height / 2 : 32)}px`);
}

let unlock: (() => void) | null = null;

/**
 * Locks page scroll without the layout jumping: the scrollbar's width is put back as padding,
 * and exposed as --menu-sbw for fixed elements (the header) that would otherwise slide under it.
 */
export function lockScroll(): void {
  if (unlock) return;
  const html = document.documentElement;
  const sbw = window.innerWidth - html.clientWidth;
  const prev = { overflow: html.style.overflow, pad: html.style.paddingRight };
  html.style.overflow = 'hidden';
  if (sbw > 0) {
    html.style.paddingRight = `${sbw}px`;
    setVar('--menu-sbw', `${sbw}px`);
  }
  unlock = () => {
    html.style.overflow = prev.overflow;
    html.style.paddingRight = prev.pad;
    html.style.removeProperty('--menu-sbw');
    unlock = null;
  };
}

export function unlockScroll(): void {
  unlock?.();
}

let serifFont: Promise<unknown> | null = null;

/** Bodoni is only needed by the serif drawer, so its (self-hosted) faces load the first time that style is near. */
export function loadSerifFont(): void {
  serifFont ??= import('@fontsource-variable/bodoni-moda/opsz.css').catch(() => {
    serifFont = null;
  });
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  'matchMedia' in window &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
