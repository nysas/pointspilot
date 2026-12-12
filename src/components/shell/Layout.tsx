import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { initSmooth } from '../../lib/smooth';
import { Footer } from './Footer';
import { Header } from './Header';
import { MOVES_SITE, movedBy } from './menu/variants';
import { useMenu } from './menuState';
import { TransitionLayer } from './Transition';
import s from './Layout.module.css';

export function RouteFallback() {
  return (
    <div className={s.fallback} role="status" aria-label="Loading">
      <i />
    </div>
  );
}

/**
 * App shell: skip link, header, the menu, the routed page, footer, and the tile wipe. The page and
 * footer sit on one sheet (.site) that some menu styles slide, tip or drop aside.
 */
export function Layout() {
  const { pathname } = useLocation();
  const { open, shown, variant, leaving, setOpen, ui } = useMenu();
  const moved = shown && MOVES_SITE.has(variant);
  // The page stays clipped to the window that was on screen while it is aside and while it travels
  // back; otherwise the page's own upper content would slide down over the menu beneath it.
  const [wasMoved, setWasMoved] = useState(moved);
  const [returning, setReturning] = useState(false);
  if (wasMoved !== moved) {
    setWasMoved(moved);
    setReturning(!moved);
  }
  useEffect(() => {
    if (!returning) return;
    const id = window.setTimeout(() => setReturning(false), 950);
    return () => window.clearTimeout(id);
  }, [returning]);
  // The path the page was loaded on. A fresh load leaves focus alone; only a later navigation moves
  // it. Kept in a ref (not a "first run" flag) so StrictMode's double effect on mount can't fire it.
  const landed = useRef<string | null>(pathname);
  const bare = pathname.startsWith('/concierge');

  useEffect(() => initSmooth(), []);

  // After a route change, move focus to the page heading so screen readers announce the new page.
  // Only if nobody has taken focus since: focus still on the body, on the link that navigated, or
  // on the header or menu chrome. A control the user has already reached in the page is never stolen.
  useEffect(() => {
    if (landed.current === pathname) return;
    landed.current = null;
    const from = document.activeElement;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        const main = document.getElementById('main');
        const now = document.activeElement;
        const free =
          !now ||
          now === document.body ||
          now === from ||
          (!main?.contains(now) && !now.closest('dialog, [role="dialog"], [role="alertdialog"]'));
        if (!main || !free) return;
        const target = main.querySelector<HTMLElement>('h1') ?? main;
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.setAttribute('data-route-focus', '');
        target.addEventListener('blur', () => target.removeAttribute('data-route-focus'), { once: true });
        target.focus({ preventScroll: true });
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [pathname]);

  return (
    <>
      <a href="#main" className={s.skip} data-no-wipe>
        Skip to content
      </a>
      <Header />
      {/* The menu (and motion) load the first time it is wanted; see menuState. */}
      {ui && <ui.Menu />}
      <div
        className={s.site}
        data-variant={variant}
        data-moved={moved}
        data-clip={moved || returning}
        data-origin={movedBy(shown, variant, leaving)}
      >
        <main id="main" className={s.main} tabIndex={-1} inert={open}>
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </main>
        {!bare && (
          <div inert={open}>
            <Footer />
          </div>
        )}
        {/* While the page is moved aside, the whole page is one big "close" target. */}
        {moved && (
          <button
            type="button"
            className={s.shield}
            tabIndex={-1}
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
        )}
      </div>
      <TransitionLayer />
    </>
  );
}
