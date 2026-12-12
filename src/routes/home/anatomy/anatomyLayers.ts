/**
 * The words behind "How a redemption works" (FR-01 context for FR-06): five layers that explain one
 * real redemption against the real balance, and where each layer's stretch sits in the section scroll.
 */
import { deliveryLabel, formatDate, formatPoints } from '../../../lib/format';
import type { ExpiringPoints, Reward } from '../../../types';

/** The steps play out between these fractions of the section's scroll. */
export const STEP_FROM = 0.18;
export const STEP_SPAN = 0.72;

export interface Layer {
  name: string;
  text: string;
}

export function redemptionLayers(
  pick: Reward,
  bal: number,
  after: number,
  fromLapse: number,
  soon: ExpiringPoints | undefined,
): Layer[] {
  return [
    {
      name: 'A real catalogue entry',
      text: `Everything the concierge suggests comes from the catalogue by ID. Here that's the ${pick.name}, ${formatPoints(pick.pointsCost)} points and in stock.`,
    },
    {
      name: 'Checked against your balance',
      text:
        after >= 0
          ? `${formatPoints(bal)} less ${formatPoints(pick.pointsCost)} leaves ${formatPoints(after)}. You always see what's left before you confirm.`
          : `It costs ${formatPoints(pick.pointsCost)}; you have ${formatPoints(bal)}. Short by ${formatPoints(-after)}, so it can't be redeemed yet and the button says why.`,
    },
    {
      name: 'Earliest-expiring points go first',
      text: soon
        ? `${formatPoints(fromLapse)} of the ${formatPoints(pick.pointsCost)} would come from the points expiring on ${formatDate(soon.expiresOn)}.`
        : 'Points that expire soonest are always spent first. Nothing is close to expiring right now.',
    },
    {
      name: 'You confirm, nothing else does',
      text: 'The concierge can draft a redemption, but only you can confirm it: hold the button for about a second, or press it with the keyboard.',
    },
    {
      name: 'Written to your history',
      text: `It gets a reference and lands in your wallet history straight away. ${deliveryLabel(pick.deliveryDays)}.`,
    },
  ];
}
