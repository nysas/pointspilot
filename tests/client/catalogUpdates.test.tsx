import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, it } from 'vitest';
import { useCatalogParams } from '../../src/features/catalog/urlState';

it('merges three updates issued before React can render any of them', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={['/catalog?page=2']}>{children}</MemoryRouter>
  );
  const { result } = renderHook(() => ({ ...useCatalogParams(), search: useLocation().search }), { wrapper });
  act(() => {
    const { update } = result.current;
    update({ category: 'electronics' });
    update({ sort: 'points-asc' });
    update({ max: 25_000 });
  });
  expect(result.current.filters).toMatchObject({
    category: 'electronics',
    sort: 'points-asc',
    max: 25_000,
    page: 1,
  });
  expect(Object.fromEntries(new URLSearchParams(result.current.search))).toEqual({
    category: 'electronics',
    sort: 'points-asc',
    max: '25000',
  });
});
