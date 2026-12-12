/** Suggested prompts for an empty chat, adapted to the user's balance (FR-09). Pure, so it is unit-tested. */
import { formatDate, formatPoints } from '../../lib/format';
import type { UserWallet } from '../../types';

/** Rounds down to a friendly budget: 48,250 → 45,000; 9,800 → 9,000. */
export function friendlyBudget(points: number): number {
  const step = points >= 20_000 ? 5_000 : points >= 5_000 ? 1_000 : 500;
  return Math.max(step, Math.floor(points / step) * step);
}

const k = (n: number) => (n % 1000 === 0 ? `${n / 1000}k` : formatPoints(n));

const RESCUE_WINDOW_MS = 30 * 86_400_000;

export function suggestedPrompts(
  wallet: Pick<UserWallet, 'availablePoints' | 'expiringSoon'> | undefined,
  now: Date = new Date(),
): string[] {
  if (!wallet) {
    return [
      'Show me gift ideas for my mother',
      'Something for a runner',
      "What's the return policy on rewards?",
      'What are my points worth?',
    ];
  }
  const bal = wallet.availablePoints;
  const out: string[] = [];
  const soon = [...wallet.expiringSoon].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0];
  // Within 30 days the concierge can plan an exact rescue (findExpiryRescue on the server).
  if (soon && Date.parse(soon.expiresOn) - now.getTime() <= RESCUE_WINDOW_MS)
    out.push(`Use my ${formatPoints(soon.points)} expiring points`);
  else if (soon)
    out.push(`Help me use the ${formatPoints(soon.points)} points expiring on ${formatDate(soon.expiresOn)}`);

  if (bal >= 20_000) out.push('About 20k points, a gift for my mother. She loves cooking');
  else if (bal >= 3_000) out.push(`A gift for my mother under ${k(friendlyBudget(bal))} points`);

  if (bal >= 15_000) out.push('Something under 15k for a runner');
  else if (bal >= 3_000) out.push(`Something under ${k(friendlyBudget(bal))} points that arrives by Friday`);

  if (bal < 2_000) out.push('How can I earn points faster?');
  else out.push(`What's the best value I can get for ${formatPoints(bal)} points?`);

  out.push("What's the return policy on rewards?");
  return out.slice(0, 4);
}
