/** Formatting shared by the browser and the server. Indian digit grouping everywhere (brief §4.1). */
import type { RewardCategory } from '../types';

const pointsFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inrFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** 125000 → "1,25,000" */
export const formatPoints = (n: number): string => pointsFmt.format(Math.round(n));

/** 125000 → "1,25,000 points"; 1 → "1 point" */
export const formatPointsLabel = (n: number): string =>
  `${formatPoints(n)} ${Math.round(n) === 1 ? 'point' : 'points'}`;

/** 7399 → "₹7,399" */
export const formatInr = (n: number): string => inrFmt.format(n);

export const CATEGORY_LABELS: Record<RewardCategory, string> = {
  travel: 'Travel',
  electronics: 'Electronics',
  dining: 'Dining',
  'gift-cards': 'Gift cards',
  home: 'Home',
  fashion: 'Fashion',
  experiences: 'Experiences',
};

const DAY_MS = 86_400_000;

/** Whole days from `from` until `iso`, never negative. */
export const daysUntil = (iso: string, from: Date = new Date()): number =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - from.getTime()) / DAY_MS));

/**
 * Delivery dates are counted in calendar days in India Standard Time. A reward with
 * `deliveryDays: n` arrives on the IST calendar date n days after today. IST has no daylight
 * saving, so adding whole days never shifts the date.
 */
export const IST_TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

/** The IST calendar day as a whole-day count since 1970-01-01. */
export const istDayNumber = (at: Date): number => Math.floor((at.getTime() + IST_OFFSET_MS) / DAY_MS);

/** 0 = Sunday … 6 = Saturday, in IST. */
export const istWeekday = (at: Date): number => (istDayNumber(at) + 4) % 7;

/** The arrival moment for a delivery time, `deliveryDays` calendar days from `from`. */
export const arrivalDate = (deliveryDays: number, from: Date = new Date()): Date =>
  new Date(from.getTime() + deliveryDays * DAY_MS);

/** "Fri, 12 Dec": the IST date a delivery time lands on. */
export const arrivalDay = (deliveryDays: number, from: Date = new Date()): string =>
  arrivalDate(deliveryDays, from).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: IST_TIME_ZONE,
  });

/** "Instant, by email" or "Arrives by Fri, 12 Dec" */
export const deliveryLabel = (deliveryDays: number, from: Date = new Date()): string =>
  deliveryDays === 0 ? 'Instant, by email' : `Arrives by ${arrivalDay(deliveryDays, from)}`;

/** Whole IST calendar days from `from` until a YYYY-MM-DD date, or undefined when it has passed. */
export const calendarDaysUntil = (isoDate: string, from: Date = new Date()): number | undefined => {
  const target = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(target)) return undefined;
  const days = Math.floor(target / DAY_MS) - istDayNumber(from);
  return days >= 0 ? days : undefined;
};

/** "31 Dec 2026" */
export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Rupee value of one point for a reward, e.g. 0.4 → "₹0.40" */
export const valuePerPoint = (cashValueInr: number, pointsCost: number): string =>
  `₹${(cashValueInr / pointsCost).toFixed(2)}`;
