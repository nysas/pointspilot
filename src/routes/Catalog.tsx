/** J1, FR-02, FR-10: browse and filter. Filters combine, live in the URL, and update without a reload. */
import type { CSSProperties } from 'react';
import { Filters } from '../components/catalog/Filters';
import { RewardCard } from '../components/catalog/RewardCard';
import { PixelType } from '../components/mosaic/PixelType';
import { Button, ButtonLink } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { StateMessage } from '../components/ui/StateMessage';
import { useRewards } from '../features/catalog/queries';
import { filtersToQuery, useCatalogParams, type CatalogFilters } from '../features/catalog/urlState';
import { useWallet } from '../features/wallet/queries';
import { CATEGORY_LABELS, formatPoints } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';
import { getLenis } from '../lib/smooth';
import type { Reward } from '../types';
import s from './Catalog.module.css';

/**
 * When a points range finds nothing, the closest in-stock rewards just outside it (same category)
 * suggest a band to widen to. Searches by word are left alone: the server decides what matches.
 */
function nearestBand(items: Reward[], f: CatalogFilters) {
  if (f.q || (f.min === null && f.max === null)) return null;
  const pool = items.filter((r) => r.inStock && (!f.category || r.category === f.category));
  const lo = f.min ?? 0;
  const hi = f.max ?? Infinity;
  const below = Math.max(-1, ...pool.filter((r) => r.pointsCost < lo).map((r) => r.pointsCost));
  const above = Math.min(Infinity, ...pool.filter((r) => r.pointsCost > hi).map((r) => r.pointsCost));
  if (below < 0 && above === Infinity) return null;
  const down = above === Infinity || (below >= 0 && lo - below <= above - hi);
  const min = down ? Math.floor(below / 500) * 500 : f.min;
  const max = down ? f.max : Math.ceil(above / 500) * 500;
  const count = pool.filter((r) => r.pointsCost >= (min ?? 0) && r.pointsCost <= (max ?? Infinity)).length;
  return { min: min || null, max, count };
}

export default function Catalog() {
  useDocumentTitle('Catalogue');
  const { filters, update, reset } = useCatalogParams();
  const rewards = useRewards(filtersToQuery(filters));
  // Whole-catalogue counts for the header (44 items; cached and shared with the home page).
  const all = useRewards({ sort: 'points-asc', pageSize: 60 });
  const wallet = useWallet();
  const balance = wallet.data?.availablePoints;
  const page = rewards.data;
  const pages = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1;
  const from = page && page.total ? (page.page - 1) * page.pageSize + 1 : 0;
  const to = page ? Math.min(page.total, page.page * page.pageSize) : 0;
  const items = all.data?.items ?? [];
  const inStock = items.filter((r) => r.inStock).length;
  const within =
    balance === undefined ? null : items.filter((r) => r.inStock && r.pointsCost <= balance).length;

  // Glide back to the top of the results, clear of the header and (when it is stuck) the filter bar.
  const band = page && page.total === 0 ? nearestBand(items, filters) : null;

  const goPage = (n: number) => {
    update({ page: n });
    const el = document.getElementById('results');
    if (!el) return;
    const header = document.querySelector('header')?.getBoundingClientRect().height ?? 64;
    const bar = document.querySelector<HTMLElement>('[role="search"]');
    const stuckBar = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(el, { offset: -(header + stuckBar + 8), duration: 0.9 });
    else el.scrollIntoView({ block: 'start' });
  };

  const summary = page
    ? page.total === 0
      ? 'No rewards match'
      : [
          `Showing ${from === 1 && to === page.total ? page.total : `${from} to ${to} of ${page.total}`} ${page.total === 1 ? 'reward' : 'rewards'}`,
          filters.category ? ` in ${CATEGORY_LABELS[filters.category]}` : '',
          filters.min !== null || filters.max !== null
            ? filters.max === null
              ? ` from ${formatPoints(filters.min ?? 0)} points`
              : ` between ${formatPoints(filters.min ?? 0)} and ${formatPoints(filters.max)} points`
            : '',
          filters.q ? ` matching "${filters.q}"` : '',
        ].join('')
    : '';

  return (
    <div>
      <header className={`${s.wrap} ${s.head}`}>
        <h1 className={s.title}>Catalogue</h1>
        <p className={s.count}>
          <span>
            <b>{all.data ? all.data.total : '–'}</b> rewards
          </span>
          <span>
            <b>{all.data ? inStock : '–'}</b> in stock
          </span>
          {within !== null && (
            <span>
              <b>{all.data ? within : '–'}</b> within your {formatPoints(balance ?? 0)}
            </span>
          )}
        </p>
      </header>

      <Filters
        filters={filters}
        counts={page?.categoryCounts}
        balance={balance}
        total={page?.total}
        onChange={update}
        onReset={reset}
      />

      <section id="results" className={`${s.wrap} ${s.results}`} aria-label="Results">
        <div className={s.resultsBar}>
          <p aria-live="polite" aria-atomic="true">
            {rewards.isPending ? 'Loading rewards…' : summary}
          </p>
          {rewards.isFetching && !rewards.isPending && (
            <span className={s.updating}>
              <span className={s.updTiles} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Updating
            </span>
          )}
        </div>

        {rewards.isPending ? (
          <div className={s.grid} aria-busy="true" aria-label="Loading rewards">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className={`${s.cell} ${s.skel}`}>
                <Skeleton h={0} style={{ aspectRatio: '4 / 3', height: 'auto' }} />
                <Skeleton w="40%" h={12} />
                <Skeleton w="80%" h={22} />
                <Skeleton w="50%" h={26} />
              </div>
            ))}
          </div>
        ) : rewards.isError && !page ? (
          <StateMessage
            kind="error"
            title="The catalogue did not load"
            actions={<Button onClick={() => void rewards.refetch()}>Try again</Button>}
          >
            {rewards.error.message}
          </StateMessage>
        ) : page && page.total === 0 ? (
          <div className={s.empty}>
            <div className={s.emptyWord}>
              <PixelType text="NONE" ink="water" fall erode={0.3} label="" />
            </div>
            <h2>Nothing in the pond matches that</h2>
            <p>
              {filters.q
                ? `No reward mentions "${filters.q}" here. Try fewer words, a wider points range, or ask the concierge.`
                : 'Widen the points range or pick another category. Searches look at names, brands and tags.'}
            </p>
            <div className={s.emptyCtas}>
              {band && (
                <Button onClick={() => update({ min: band.min, max: band.max, page: 1 })}>
                  Try {formatPoints(band.min ?? 0)} to{' '}
                  {band.max === null ? `${formatPoints(150_000)}+` : formatPoints(band.max)} points (
                  {band.count})
                </Button>
              )}
              <Button variant={band ? 'secondary' : 'primary'} onClick={reset}>
                Reset the filters
              </Button>
              <ButtonLink
                to={
                  filters.q
                    ? `/concierge?q=${encodeURIComponent(`Something like ${filters.q}`)}`
                    : '/concierge'
                }
                variant="secondary"
              >
                Ask the concierge instead
              </ButtonLink>
            </div>
          </div>
        ) : page ? (
          <>
            {/* Keyed by what is shown: a new set of results wipes in again, tile by tile. */}
            <ul
              key={page.items.map((r) => r.id).join()}
              className={`${s.grid} ${rewards.isPlaceholderData ? s.stale : ''}`}
              aria-label="Rewards"
            >
              {page.items.map((r, i) => (
                <li key={r.id} className={s.cell} style={{ '--i': Math.min(i, 12) } as CSSProperties}>
                  <RewardCard reward={r} balance={balance} eager={i < 4} headingLevel={2} />
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <nav className={s.pager} aria-label="Pages">
                <button
                  type="button"
                  className={s.step}
                  onClick={() => goPage(page.page - 1)}
                  disabled={page.page <= 1}
                >
                  <i className={`${s.arrow} ${s.back}`} aria-hidden="true" />
                  Previous
                </button>
                <ol className={s.pages}>
                  {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                    <li key={n}>
                      <button
                        type="button"
                        aria-current={n === page.page ? 'page' : undefined}
                        onClick={() => goPage(n)}
                      >
                        {/* Named from its visible text, so "Page 01 of 03" contains the "01" on screen. */}
                        <span className="sr-only">Page </span>
                        {String(n).padStart(2, '0')}
                        <span className="sr-only"> of {String(pages).padStart(2, '0')}</span>
                      </button>
                    </li>
                  ))}
                </ol>
                <button
                  type="button"
                  className={s.step}
                  onClick={() => goPage(page.page + 1)}
                  disabled={page.page >= pages}
                >
                  Next
                  <i className={s.arrow} aria-hidden="true" />
                </button>
                <p className={s.pageOf} aria-hidden="true">
                  {from}–{to} of {page.total}
                </p>
              </nav>
            )}
          </>
        ) : null}
      </section>
    </div>
  );
}
