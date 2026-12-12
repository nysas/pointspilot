import { Link } from 'react-router-dom';
import { useReducedMotion } from '../../lib/hooks';
import { useWallet } from '../../features/wallet/queries';
import { Odometer } from '../ui/Odometer';
import { LogoMark } from './Logo';
import { MENU_ID } from './menu/dom';
import { CLEARS_HEADER, MOVES_SITE, movedBy } from './menu/variants';
import { useMenu } from './menuState';
import s from './Header.module.css';

export function Header() {
  const { data: wallet } = useWallet();
  const { open, shown, variant, leaving, toggle, ui, preload } = useMenu();
  const reduced = useReducedMotion();
  // The morphing panel grows out of the button's own surface, and shrinks back into it.
  const morphs = !reduced && (variant === 'morph' || leaving === 'morph');
  const surfaceGone = shown && variant === 'morph';
  // The bottom-bar style brings its own trigger at the foot of the screen. While switching to it,
  // this button stays a moment to shrink away; switching back, it pops in.
  const bottom = variant === 'bottom';
  const exiting = bottom && leaving !== null && leaving !== 'bottom';
  const entering = !bottom && leaving === 'bottom';
  const Surface = morphs ? ui?.MorphSurface : undefined;
  return (
    <header
      className={s.header}
      data-variant={variant}
      data-clear={(shown && CLEARS_HEADER.has(variant)) || variant === 'top'}
      data-moved={shown && MOVES_SITE.has(variant)}
      data-origin={movedBy(shown, variant, leaving)}
    >
      <Link to="/" className={s.brand} aria-label="PointsPilot home">
        <LogoMark size={34} />
        <span className={s.word}>PointsPilot</span>
      </Link>
      <div className={s.end}>
        {wallet && (
          // The visible text is the accessible name ("Balance 48,250 pts"), so what is read and
          // what is seen match; the destination is added for screen readers only.
          <Link to="/wallet" className={s.bal}>
            <span className={s.balK}>Balance</span>
            <span className={s.balN}>
              <Odometer value={wallet.availablePoints} announce />
            </span>
            <span className={s.balU}>pts</span>
            <span className="sr-only">. Open wallet</span>
          </Link>
        )}
        {(!bottom || exiting) && (
          <button
            type="button"
            className={s.menuBtn}
            data-menu-trigger={exiting ? undefined : ''}
            data-surface={surfaceGone ? 'gone' : 'on'}
            data-motion={exiting ? 'out' : entering ? 'in' : undefined}
            inert={exiting}
            aria-expanded={open}
            aria-controls={MENU_ID}
            aria-label={open ? 'Close menu' : 'Menu'}
            onClick={toggle}
            onPointerEnter={preload}
            onFocus={preload}
          >
            {!surfaceGone && (Surface ? <Surface className={s.surface} /> : <span className={s.surface} />)}
            <span className={s.roll} data-open={open} aria-hidden="true">
              <span>Menu</span>
              <span>Close</span>
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
