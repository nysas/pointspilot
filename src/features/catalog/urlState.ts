/**
 * Catalogue filter state lives in the URL (FR-10), e.g. /catalog?category=travel&max=20000&days=3.
 * `days` is the delivery deadline in IST calendar days from today (0 = instant only).
 * These pure functions convert between URLSearchParams and RewardQuery; useCatalogParams wires them to the router.
 */
import { useCallback, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useLatest } from '../../lib/hooks';
import { LIMITS, REWARD_CATEGORIES, REWARD_SORTS } from '../../lib/schemas';
import type { RewardCategory, RewardQuery, RewardSort } from '../../types';

export interface CatalogFilters {
  q: string;
  category: RewardCategory | null;
  min: number | null;
  max: number | null;
  /** Arrives within this many calendar days. Null means any delivery time. */
  days: number | null;
  sort: RewardSort;
  page: number;
}

export const DEFAULT_FILTERS: CatalogFilters = {
  q: '',
  category: null,
  min: null,
  max: null,
  days: null,
  sort: 'featured',
  page: 1,
};

const int = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export function parseFilters(p: URLSearchParams): CatalogFilters {
  const category = p.get('category');
  const sort = p.get('sort');
  let min = int(p.get('min'));
  let max = int(p.get('max'));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  const days = int(p.get('days'));
  return {
    q: (p.get('q') ?? '').slice(0, 80),
    category: (REWARD_CATEGORIES as readonly string[]).includes(category ?? '')
      ? (category as RewardCategory)
      : null,
    min,
    max,
    days: days !== null && days <= LIMITS.deliveryDaysMax ? days : null,
    sort: (REWARD_SORTS as readonly string[]).includes(sort ?? '') ? (sort as RewardSort) : 'featured',
    page: Math.max(1, int(p.get('page')) ?? 1),
  };
}

/** Only non-default values are written, so URLs stay short and shareable. */
export function filtersToParams(f: CatalogFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.category) p.set('category', f.category);
  if (f.min !== null) p.set('min', String(f.min));
  if (f.max !== null) p.set('max', String(f.max));
  if (f.days !== null) p.set('days', String(f.days));
  if (f.sort !== 'featured') p.set('sort', f.sort);
  if (f.page > 1) p.set('page', String(f.page));
  return p;
}

export function filtersToQuery(f: CatalogFilters): RewardQuery {
  return {
    query: f.q.trim() || undefined,
    category: f.category ?? undefined,
    minPoints: f.min ?? undefined,
    maxPoints: f.max ?? undefined,
    maxDeliveryDays: f.days ?? undefined,
    sort: f.sort,
    page: f.page,
    pageSize: LIMITS.pageSizeDefault,
  };
}

export const activeFilterCount = (f: CatalogFilters): number =>
  [f.q.trim(), f.category, f.min, f.max, f.days].filter((v) => v !== null && v !== '').length;

export function useCatalogParams() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params), [params]);
  const owner = useId();
  const location = useLocation();
  const navigationType = useNavigationType();
  const setParamsRef = useLatest(setParams);
  const pending = useRef({ filters, revision: 0 });
  useLayoutEffect(() => {
    const write = location.state as { catalogOwner?: string; revision?: number } | null;
    // A committed intermediate URL must not undo a newer filter edit still in the router.
    if (
      navigationType !== 'POP' &&
      write?.catalogOwner === owner &&
      write.revision !== undefined &&
      write.revision < pending.current.revision
    )
      return;
    pending.current.filters = filters;
  }, [filters, location.state, navigationType, owner]);

  /** Any change except paging resets to page 1. Typing replaces history; clicks push it. */
  const navigate = useCallback(
    (next: CatalogFilters, replace = false) => {
      const revision = pending.current.revision + 1;
      pending.current = { filters: next, revision };
      setParamsRef.current(filtersToParams(next), {
        replace,
        preventScrollReset: true,
        state: { catalogOwner: owner, revision },
      });
    },
    [owner, setParamsRef],
  );
  const update = useCallback(
    (patch: Partial<CatalogFilters>, opts: { replace?: boolean } = {}) => {
      navigate({ ...pending.current.filters, ...patch, page: patch.page ?? 1 }, opts.replace);
    },
    [navigate],
  );
  const reset = useCallback(() => navigate(DEFAULT_FILTERS), [navigate]);
  return { filters, update, reset };
}
