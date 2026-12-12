import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { chordTarget, hasCommandModifier, isTypingTarget } from '../../src/components/shell/shortcuts/keys';
import { Odometer } from '../../src/components/ui/Odometer';

describe('keyboard shortcuts', () => {
  it('maps g-chords to pages', () => {
    expect(chordTarget('c')).toBe('/catalog');
    expect(chordTarget('W')).toBe('/wallet');
    expect(chordTarget('a')).toBe('/concierge');
    expect(chordTarget('h')).toBe('/');
    expect(chordTarget('x')).toBeNull();
  });

  it('leaves keys alone while the user types in a field', () => {
    const text = document.createElement('input');
    const box = document.createElement('input');
    box.type = 'checkbox';
    const area = document.createElement('textarea');
    const button = document.createElement('button');
    expect(isTypingTarget(text)).toBe(true);
    expect(isTypingTarget(area)).toBe(true);
    expect(isTypingTarget(box)).toBe(false);
    expect(isTypingTarget(button)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('ignores Ctrl, Cmd and Alt combinations', () => {
    expect(hasCommandModifier({ ctrlKey: true, metaKey: false, altKey: false })).toBe(true);
    expect(hasCommandModifier({ ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
  });
});

describe('Odometer', () => {
  it('carries the figure as one text run, with the digit strips hidden', () => {
    render(
      <a href="/wallet">
        Balance <Odometer value={48250} announce /> pts
      </a>,
    );
    expect(screen.getByRole('link', { name: 'Balance 48,250 pts' })).toBeInTheDocument();
    // No "0 1 2 … 9" text anywhere: the strips are drawn from CSS-generated content.
    expect(document.body.textContent).not.toMatch(/0123456789|0\s*1\s*2\s*3/);
  });

  it('is hidden from assistive tech unless asked to announce', () => {
    const { container } = render(<Odometer value={1200} />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
