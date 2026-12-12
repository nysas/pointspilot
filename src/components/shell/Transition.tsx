import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { C, hash2 } from '../mosaic/palette';
import { smooth } from '../../lib/smooth';
import { NAV_LINKS } from './nav';
import { useMenu } from './menuState';
import s from './Transition.module.css';
import { useLatest } from '../../lib/hooks';

const WATER = ['#6fc3bb', '#90d5ca', '#93d6cb', '#4fb1b1', '#17697d'];
const COVER = 480;
const UNCOVER = 560;

/**
 * Route changes go under a mosaic. Tiles are laid outward from where you clicked, the page changes
 * underneath, then the tiles lift from the centre out. Every same-origin <a> click is caught here,
 * so plain <Link>s get the wipe for free. Skipped for reduced motion and modifier-clicks.
 */
export function TransitionLayer() {
  const ref = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  const loc = useLocation();
  const locRef = useLatest(loc);
  const busy = useRef(false);
  const menu = useMenu();
  const menuRef = useLatest(menu);

  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const run = (to: string, ox: number, oy: number) => {
      busy.current = true;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = window.innerWidth;
      const H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      cv.style.pointerEvents = 'auto';
      const T = W < 700 ? 36 : 52;
      const cols = Math.ceil(W / T);
      const rows = Math.ceil(H / T);
      const far = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
      const tiles = Array.from({ length: cols * rows }, (_, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const x = c * T;
        const y = r * T;
        const d = Math.hypot(x + T / 2 - ox, y + T / 2 - oy) / far;
        const dc = Math.hypot(x + T / 2 - W / 2, y + T / 2 - H / 2) / Math.hypot(W / 2, H / 2);
        const h = hash2(c * 1.31, r * 2.17);
        const fill =
          h > 0.94
            ? (C.orange[Math.floor(h * 30) % 3] ?? '#ec7c3c')
            : h > 0.9
              ? (C.cream[0] ?? '#f5f1e6')
              : (WATER[Math.floor(hash2(r, c) * WATER.length)] ?? '#90d5ca');
        return { x, y, d, dc, h, fill };
      });
      const path = to.split(/[?#]/)[0] ?? to;
      const idx = NAV_LINKS.findIndex((l) => (l.to === '/' ? path === '/' : path.startsWith(l.to)));
      const label = idx >= 0 ? (NAV_LINKS[idx]?.label ?? '') : path.startsWith('/rewards') ? 'Reward' : '';

      const frame = (p: number, phase: 'in' | 'out') => {
        g.clearRect(0, 0, W, H);
        for (const t of tiles) {
          const start = phase === 'in' ? t.d * 0.62 + t.h * 0.18 : t.dc * 0.6 + t.h * 0.2;
          let k = Math.max(0, Math.min(1, (p - start) / 0.22));
          if (phase === 'out') k = 1 - k;
          if (k <= 0) continue;
          const sz = (T - 2) * (k < 1 ? 1 - Math.pow(1 - k, 3) : 1);
          g.fillStyle = t.fill;
          g.fillRect(t.x + (T - sz) / 2, t.y + (T - sz) / 2, sz, sz);
        }
        if (label && (phase === 'out' ? p < 0.25 : p > 0.75)) {
          g.fillStyle = C.ink;
          g.font = `800 ${Math.min(120, W * 0.12)}px Archivo, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(label, W / 2, H / 2);
        }
      };

      const animate = (ms: number, phase: 'in' | 'out', done: () => void) => {
        const t0 = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - t0) / ms);
          frame(p, phase);
          if (p < 1) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      };

      animate(COVER, 'in', () => {
        navigate(to);
        smooth.top();
        window.setTimeout(() => {
          animate(UNCOVER, 'out', () => {
            g.clearRect(0, 0, W, H);
            cv.style.pointerEvents = 'none';
            busy.current = false;
          });
        }, 120);
      });
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement)) return;
      if (a.target === '_blank' || a.hasAttribute('download') || a.dataset.noWipe !== undefined) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return;
      const to = url.pathname + url.search + url.hash;
      const here = locRef.current.pathname + locRef.current.search + locRef.current.hash;
      e.preventDefault();
      if (busy.current) return;
      if (to === here) {
        if (menuRef.current.open) menuRef.current.setOpen(false);
        else smooth.to(0);
        return;
      }
      // Same page, new filters (e.g. catalogue links): no wipe, just navigate.
      if (url.pathname === locRef.current.pathname || reduced()) {
        navigate(to);
        if (url.pathname !== locRef.current.pathname) smooth.top();
        return;
      }
      run(to, e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate, locRef, menuRef]);

  return <canvas ref={ref} className={s.wipe} aria-hidden="true" />;
}
