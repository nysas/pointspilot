import { describe, expect, it } from 'vitest';
import { friendlyBudget, suggestedPrompts } from '../../src/features/chat/suggestions';

describe('suggested prompts (FR-09)', () => {
  it('rounds budgets down to friendly numbers', () => {
    expect(friendlyBudget(48_250)).toBe(45_000);
    expect(friendlyBudget(9_800)).toBe(9_000);
    expect(friendlyBudget(2_740)).toBe(2_500);
    expect(friendlyBudget(100)).toBe(500);
  });

  it('leads with the expiring points and mentions the balance', () => {
    const wallet = {
      availablePoints: 48_250,
      expiringSoon: [
        { points: 2_000, expiresOn: '2027-02-01' },
        { points: 6_000, expiresOn: '2026-12-31' },
      ],
    };
    const out = suggestedPrompts(wallet, new Date('2026-11-01'));
    expect(out).toHaveLength(4);
    expect(out[0]).toBe('Help me use the 6,000 points expiring on 31 Dec 2026');
    // Within 30 days the chip asks for an exact rescue.
    expect(suggestedPrompts(wallet, new Date('2026-12-11'))[0]).toBe('Use my 6,000 expiring points');
    expect(out.some((s) => s.includes('48,250'))).toBe(true);
  });

  it('never suggests a budget above a small balance', () => {
    const out = suggestedPrompts({ availablePoints: 4_200, expiringSoon: [] });
    expect(out.join(' ')).not.toMatch(/20k|15k/);
    expect(out).toContain('A gift for my mother under 4k points');
  });

  it('suggests earning when the balance is tiny', () => {
    expect(suggestedPrompts({ availablePoints: 900, expiringSoon: [] })).toContain(
      'How can I earn points faster?',
    );
  });

  it('has generic prompts before the wallet loads', () => {
    expect(suggestedPrompts(undefined)).toHaveLength(4);
  });
});
