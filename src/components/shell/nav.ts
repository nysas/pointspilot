import type { ShapeName } from '../mosaic/shapes';
import type { SchemeName } from '../mosaic/art';

export interface NavLink {
  to: string;
  label: string;
  line: string;
  shape: ShapeName;
  scheme: SchemeName;
}

export const HOME_LINK: NavLink = {
  to: '/',
  label: 'Home',
  line: 'Your balance, what expires next, what is within reach',
  shape: 'koi',
  scheme: 'pond',
};

export const NAV_LINKS: readonly NavLink[] = [
  HOME_LINK,
  {
    to: '/catalog',
    label: 'Catalogue',
    line: 'Every reward, filtered by category, points and words',
    shape: 'grid',
    scheme: 'deep',
  },
  {
    to: '/concierge',
    label: 'Concierge',
    line: 'Ask in plain words. It proposes, you confirm',
    shape: 'chat',
    scheme: 'dining',
  },
  {
    to: '/wallet',
    label: 'Wallet',
    line: 'Balance, expiring points and redemption history',
    shape: 'wallet',
    scheme: 'gift-cards',
  },
];

/** Index of the nav link for a pathname. Reward pages belong to the catalogue. */
export function navIndex(pathname: string): number {
  if (pathname.startsWith('/rewards')) return 1;
  const i = NAV_LINKS.findIndex((l) => (l.to === '/' ? pathname === '/' : pathname.startsWith(l.to)));
  return i;
}
