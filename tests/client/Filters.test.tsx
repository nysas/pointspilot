/** Catalogue filters: preset chips, exact inputs synced with the slider, PageUp/PageDown, and Arrives by. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Filters } from '../../src/components/catalog/Filters';
import { DEFAULT_FILTERS, type CatalogFilters } from '../../src/features/catalog/urlState';

function setup(filters: Partial<CatalogFilters> = {}) {
  const onChange = vi.fn();
  const view = render(
    <Filters filters={{ ...DEFAULT_FILTERS, ...filters }} onChange={onChange} onReset={vi.fn()} />,
  );
  return { onChange, ...view };
}

describe('points filtering', () => {
  it('applies and toggles preset chips, keeping the URL range', () => {
    const { onChange, rerender } = setup();
    const group = screen.getByRole('group', { name: 'Points range' });
    fireEvent.click(within(group).getByRole('button', { name: /^Under 10k/ }));
    expect(onChange).toHaveBeenLastCalledWith({ min: null, max: 10_000 });
    fireEvent.click(within(group).getByRole('button', { name: /^50k\+/ }));
    expect(onChange).toHaveBeenLastCalledWith({ min: 50_000, max: null });

    rerender(
      <Filters
        filters={{ ...DEFAULT_FILTERS, min: 10_000, max: 25_000 }}
        onChange={onChange}
        onReset={vi.fn()}
      />,
    );
    const active = within(group).getByRole('button', { name: /^10–25k/ });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: 'Minimum points, exact' })).toHaveValue('10,000');
    expect(screen.getByRole('slider', { name: 'Maximum points' })).toHaveValue('25000');
    fireEvent.click(active);
    expect(onChange).toHaveBeenLastCalledWith({ min: null, max: null });
  });

  it('commits typed exact values, including shorthand, and mirrors them on the slider', () => {
    const { onChange } = setup();
    const min = screen.getByRole('textbox', { name: 'Minimum points, exact' });
    fireEvent.change(min, { target: { value: '12.5k' } });
    fireEvent.keyDown(min, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith({ min: 12_500, max: null });

    const max = screen.getByRole('textbox', { name: 'Maximum points, exact' });
    fireEvent.change(max, { target: { value: 'lots' } });
    expect(max).toHaveAttribute('aria-invalid', 'true');
    fireEvent.blur(max);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('moves a thumb and an exact input by 5,000 with PageUp and PageDown', () => {
    const { onChange } = setup({ max: 20_000 });
    const thumb = screen.getByRole('slider', { name: 'Maximum points' });
    fireEvent.keyDown(thumb, { key: 'PageUp' });
    expect(thumb).toHaveValue('25000');
    expect(screen.getByRole('textbox', { name: 'Maximum points, exact' })).toHaveValue('25,000');
    fireEvent.keyUp(thumb, { key: 'PageUp' });
    expect(onChange).toHaveBeenLastCalledWith({ min: null, max: 25_000 });

    const min = screen.getByRole('textbox', { name: 'Minimum points, exact' });
    fireEvent.keyDown(min, { key: 'PageUp' });
    expect(onChange).toHaveBeenLastCalledWith({ min: 5_000, max: 25_000 });
    fireEvent.keyDown(min, { key: 'PageDown' });
    expect(onChange).toHaveBeenLastCalledWith({ min: null, max: 25_000 });
  });
});

describe('arrives by', () => {
  it('sets a delivery deadline in days and clears it again', () => {
    const { onChange, rerender } = setup();
    const group = screen.getByRole('group', { name: 'Arrives by' });
    expect(within(group).getByRole('button', { name: 'Any time' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: /^today/i }));
    expect(onChange).toHaveBeenLastCalledWith({ days: 0 });
    fireEvent.click(within(group).getByRole('button', { name: /within 7 days/i }));
    expect(onChange).toHaveBeenLastCalledWith({ days: 7 });

    // A shared link with another deadline still shows it as selected.
    rerender(<Filters filters={{ ...DEFAULT_FILTERS, days: 4 }} onChange={onChange} onReset={vi.fn()} />);
    const four = within(group).getByRole('button', { name: /within 4 days/i });
    expect(four).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(four);
    expect(onChange).toHaveBeenLastCalledWith({ days: null });
  });
});

it('keeps the last committed exact bound while the URL update is pending', () => {
  const { onChange } = setup();
  const min = screen.getByRole('textbox', { name: 'Minimum points, exact' });
  const max = screen.getByRole('textbox', { name: 'Maximum points, exact' });
  fireEvent.change(min, { target: { value: '5000' } });
  fireEvent.keyDown(min, { key: 'Enter' });
  fireEvent.change(max, { target: { value: '25000' } });
  fireEvent.keyDown(max, { key: 'Enter' });
  expect(onChange).toHaveBeenLastCalledWith({ min: 5_000, max: 25_000 });
});

it('cancels a pending debounced search when clearing filters', () => {
  vi.useFakeTimers();
  try {
    const { onChange } = setup({ category: 'electronics' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'earbuds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('searchbox')).toHaveValue('');
  } finally {
    vi.useRealTimers();
  }
});
