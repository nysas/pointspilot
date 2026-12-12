import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { navIndex } from '../nav';

/** Index of the current page in NAV_LINKS, or -1 for pages the menu doesn't list. */
export function useCurrent(): number {
  const { pathname } = useLocation();
  return navIndex(pathname);
}

/**
 * Which link's picture to show. Follows hover and focus, and snaps back to the current page
 * whenever the page changes or the menu opens (render-phase derived state, not an effect).
 */
export function usePicture(cur: number, shown: boolean): [number, (i: number) => void] {
  const home = Math.max(0, cur);
  const [pic, setPic] = useState(home);
  const [seen, setSeen] = useState({ cur, shown });
  if (seen.cur !== cur || seen.shown !== shown) {
    setSeen({ cur, shown });
    setPic(home);
  }
  return [pic, setPic];
}
