/**
 * The sample conversation the home page plays back (FR-01: the concierge entry). The two lookups show
 * that answers come from the catalogue and the wallet; the picks are real catalogue rewards.
 */
import { formatPoints } from '../../../lib/format';
import type { Reward } from '../../../types';

export type Line =
  | { who: 'you' | 'pilot'; text: string }
  | { who: 'tool'; text: string; result: string }
  | { who: 'picks'; ids: string[] };

export function demoScript(byId: ReadonlyMap<string, Reward>, bal: number | undefined): Line[] {
  const ids = ['rw_1042', 'rw_1043', 'rw_1061'].filter((id) => byId.has(id));
  return [
    { who: 'you', text: 'About 20k points, a gift for my mother. She loves cooking.' },
    {
      who: 'tool',
      text: 'searchCatalog({ query: "cooking", maxPoints: 20000 })',
      result: `${ids.length || 'a few'} matches`,
    },
    {
      who: 'tool',
      text: 'getWallet()',
      result: bal !== undefined ? `${formatPoints(bal)} available` : 'ok',
    },
    {
      who: 'pilot',
      text: 'Three that suit a cook and stay under 20,000. The air fryer is the everyday pick; the masterclass is the one she will talk about.',
    },
    { who: 'picks', ids },
  ];
}
