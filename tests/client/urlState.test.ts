import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  DEFAULT_FILTERS,
  filtersToParams,
  filtersToQuery,
  parseFilters,
} from '../../src/features/catalog/urlState';

const p = (s: string) => parseFilters(new URLSearchParams(s));

describe('catalogue URL state (FR-10)', () => {
  it('parses a shareable URL', () => {
    expect(p('q=cooking&category=home&min=1000&max=20000&days=3&sort=points-asc&page=2')).toEqual({
      q: 'cooking',
      category: 'home',
      min: 1000,
      max: 20000,
      days: 3,
      sort: 'points-asc',
      page: 2,
    });
  });

  it('falls back to defaults for junk values', () => {
    expect(p('category=weapons&sort=random&min=-5&max=abc&days=1.5&page=0')).toEqual(DEFAULT_FILTERS);
    expect(p('days=61').days).toBeNull();
    expect(p('days=0').days).toBe(0);
  });

  it('swaps min and max when they are reversed', () => {
    expect(p('min=9000&max=100')).toMatchObject({ min: 100, max: 9000 });
  });

  it('caps the search text length', () => {
    expect(p(`q=${'a'.repeat(200)}`).q).toHaveLength(80);
  });

  it('writes only non-default values and round-trips', () => {
    const f = { ...DEFAULT_FILTERS, q: ' runner ', max: 15000 };
    const params = filtersToParams(f);
    expect(params.toString()).toBe('q=runner&max=15000');
    expect(parseFilters(params)).toEqual({ ...f, q: 'runner' });
    expect(filtersToParams(DEFAULT_FILTERS).toString()).toBe('');
  });

  it('maps to the API query', () => {
    expect(filtersToQuery({ ...DEFAULT_FILTERS, q: 'tea', category: 'dining', min: 5 })).toEqual({
      query: 'tea',
      category: 'dining',
      minPoints: 5,
      maxPoints: undefined,
      maxDeliveryDays: undefined,
      sort: 'featured',
      page: 1,
      pageSize: 24,
    });
  });

  it('round-trips the delivery deadline to the API query', () => {
    const f = { ...DEFAULT_FILTERS, days: 0 };
    expect(filtersToParams(f).toString()).toBe('days=0');
    expect(filtersToQuery(f).maxDeliveryDays).toBe(0);
    expect(parseFilters(filtersToParams(f))).toEqual(f);
  });

  it('counts active filters, not sort or page', () => {
    expect(activeFilterCount({ ...DEFAULT_FILTERS, sort: 'points-desc', page: 3 })).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, q: 'x', category: 'travel', max: 1 })).toBe(3);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, days: 0 })).toBe(1);
  });
});
