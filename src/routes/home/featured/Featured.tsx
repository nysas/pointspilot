/**
 * Featured rewards (FR-01: featured rewards). A horizontal strip of up to ten picks, each priced
 * against the balance, ending in a link to the whole catalogue. With motion it is pinned and the page
 * scroll slides it sideways with a progress rail; with reduced motion it is a plain scrolling row.
 */
import { useRef, useState, type CSSProperties, type FocusEvent } from 'react';
import { Link } from 'react-router-dom';
import { PixelType } from '../../../components/mosaic/PixelType';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useFeatured } from '../../../features/catalog/queries';
import { useWallet } from '../../../features/wallet/queries';
import { useReducedMotion } from '../../../lib/hooks';
import { getLenis } from '../../../lib/smooth';
import sh from '../shared.module.css';
import s from './Featured.module.css';
import { StripItem } from './StripItem';
import { useStripScroll } from './useStripScroll';

export function Featured() {
  const featured = useFeatured(10);
  const wallet = useWallet();
  const reduced = useReducedMotion();
  const sec = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState<string | null>(null);
  // Pictures start as light images; the first hover swaps in the live mosaic and it stays, so it can settle back.
  const [woken, setWoken] = useState<ReadonlySet<string>>(() => new Set());
  const items = featured.data?.items ?? [];
  const n = items.length;
  const pinned = !reduced && n > 0;
  const bal = wallet.data?.availablePoints;

  useStripScroll(sec, track, count, pinned, n);

  const wake = (id: string) => {
    setHot(id);
    setWoken((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };
  const sleep = () => setHot(null);

  /**
   * Keyboard focus on a pinned item: the strip is moved by the page scroll, so scroll the page to
   * where this item sits mid-screen. Without this, Tab lands on items still off to the right, and
   * the browser would instead scroll the clipped frame sideways.
   */
  const reveal = (e: FocusEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    const t = track.current;
    const sc = sec.current;
    stick.current?.scrollTo({ left: 0 });
    if (!t || !sc || !el.matches(':focus-visible')) return;
    // The plain row (reduced motion) snaps item starts: the browser's minimal "nearest" scroll
    // would be snapped straight back, so align the focused item to its snap point.
    if (!pinned) {
      el.scrollIntoView({ block: 'nearest', inline: 'start' });
      return;
    }
    const dist = t.scrollWidth - window.innerWidth;
    if (dist <= 0) return;
    const p = Math.min(1, Math.max(0, (el.offsetLeft + el.offsetWidth / 2 - window.innerWidth / 2) / dist));
    const y = sc.getBoundingClientRect().top + window.scrollY + p * (sc.offsetHeight - window.innerHeight);
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
  };

  return (
    <section
      ref={sec}
      className={`${s.strip} ${pinned ? s.pinned : ''}`}
      aria-labelledby="featured-title"
      style={{ '--n': Math.max(n, 4) } as CSSProperties}
    >
      <div ref={stick} className={s.stripStick}>
        <div className={s.stripWord} aria-hidden="true">
          <PixelType text="FEATURED" ink="water" className={s.pixelWide} />
        </div>
        <div className={s.stripHead}>
          <h2 id="featured-title" className={sh.h2}>
            Featured rewards
          </h2>
          <Link to="/catalog" className={sh.textlink}>
            See the whole catalogue
          </Link>
        </div>
        {featured.isError ? (
          <p className={s.stripMsg}>
            Featured rewards did not load.{' '}
            <button type="button" className={sh.textlink} onClick={() => void featured.refetch()}>
              Try again
            </button>
          </p>
        ) : !featured.isPending && n === 0 ? (
          <p className={s.stripMsg}>No featured rewards right now.</p>
        ) : (
          <div ref={track} className={s.stripTrack} onFocus={reveal}>
            {featured.isPending
              ? Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className={s.stripItem}>
                    <Skeleton h={220} />
                  </div>
                ))
              : items.map((r, i) => (
                  <StripItem
                    key={r.id}
                    r={r}
                    i={i}
                    n={n}
                    bal={bal}
                    woken={woken.has(r.id)}
                    hot={hot === r.id}
                    onWake={wake}
                    onSleep={sleep}
                  />
                ))}
            <Link to="/catalog" className={s.stripEnd}>
              <span className={s.stripEndBig}>All {featured.data?.total ?? ''}</span>
              <span className={s.k}>Open the catalogue</span>
            </Link>
          </div>
        )}
        {pinned && n > 0 && (
          <div className={s.rail} aria-hidden="true">
            <span className={s.railCount}>
              <span ref={count}>01</span> / {String(n).padStart(2, '0')}
            </span>
            <span className={s.railTiles}>
              {items.map((r, i) => (
                <i key={r.id} style={{ '--i': i } as CSSProperties} />
              ))}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
