/** What a redemption was worth, compared with the rest of the catalogue. Pure, so it is unit-tested. */
import type { Reward } from '../../types';

export interface RedemptionValue {
  points: number;
  valueInr: number;
  /** Rupees per point. */
  perPoint: number;
  /** Share of catalogue rewards with a strictly lower rupee value per point, 0 to 100. */
  betterThanPct: number;
}

export function redemptionValue(
  reward: Pick<Reward, 'pointsCost' | 'cashValueInr'>,
  quantity: number,
  catalogue: Pick<Reward, 'pointsCost' | 'cashValueInr'>[],
  pointsDebited = reward.pointsCost * quantity,
): RedemptionValue {
  const rate = (r: Pick<Reward, 'pointsCost' | 'cashValueInr'>) => r.cashValueInr / r.pointsCost;
  const valueInr = reward.cashValueInr * quantity;
  const perPoint = valueInr / pointsDebited;
  // Compare in paise so rounding noise never counts as "better".
  const paise = Math.round(perPoint * 10_000);
  const lower = catalogue.filter((r) => Math.round(rate(r) * 10_000) < paise).length;
  return {
    points: pointsDebited,
    valueInr,
    perPoint,
    betterThanPct: catalogue.length ? Math.round((lower / catalogue.length) * 100) : 0,
  };
}
