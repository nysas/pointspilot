/**
 * Reads a delivery deadline from a customer's message ("arrives by Friday", "this week",
 * "within 3 days", "शुक्रवार तक") as whole IST calendar days from now. The count matches
 * `deliveryLabel`: a reward with `deliveryDays <= days` arrives on or before the deadline.
 */
import { arrivalDay, istDayNumber, istWeekday } from '../../lib/format';
import { LIMITS } from '../../lib/schemas';

export interface DeliveryWindow {
  /** Calendar days from today (IST). 0 means today, so only instant rewards qualify. */
  days: number;
  /** "Fri, 18 Dec", the deadline as the cards would print it. */
  by: string;
  /** Where the phrase sits in the text, so callers can ignore its numbers. */
  start: number;
  end: number;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
  रविवार: 0,
  सोमवार: 1,
  मंगलवार: 2,
  बुधवार: 3,
  गुरुवार: 4,
  शुक्रवार: 5,
  शनिवार: 6,
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** Words that make a time phrase about delivery rather than about something else. */
const DELIVERY_CUE =
  /\b(?:arriv\w*|deliver\w*|ship\w*|reach\w*|get (?:it|them|there)|have (?:it|them)|need (?:it|them)|in (?:time|hand)|by|before|until|till)\b|पहुँच|पहुंच|डिलीवरी|मिल (?:जाए|जाये|सके)|तक/iu;
const EXPIRY = /\bexpir\w*|समाप्त|एक्सपायर/iu;

const weekdayNames = Object.keys(WEEKDAYS).join('|');
const monthNames = MONTHS.join('|');
const count = `(\\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')})`;

type Rule = {
  pattern: RegExp;
  days: (match: RegExpExecArray, now: Date) => number | undefined;
  cue?: boolean;
};

const untilWeekday = (target: number, now: Date) => (target - istWeekday(now) + 7) % 7;

const RULES: Rule[] = [
  {
    // "by 18 Dec", "before 18th December"
    pattern: new RegExp(
      `\\b(?:by|before|until|till)\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})[a-z]*\\b`,
      'iu',
    ),
    days: (m, now) => untilDate(Number(m[1]), MONTHS.indexOf((m[2] ?? '').slice(0, 3).toLowerCase()), now),
  },
  {
    // "by Dec 18"
    pattern: new RegExp(
      `\\b(?:by|before|until|till)\\s+(${monthNames})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`,
      'iu',
    ),
    days: (m, now) => untilDate(Number(m[2]), MONTHS.indexOf((m[1] ?? '').slice(0, 3).toLowerCase()), now),
  },
  {
    // "by next Friday": the Friday after this one when today is Friday
    pattern: new RegExp(`\\b(?:by|before|until|till)\\s+next\\s+(${weekdayNames})\\b`, 'iu'),
    days: (m, now) => untilWeekday(WEEKDAYS[(m[1] ?? '').toLowerCase()] ?? 0, now) || 7,
  },
  {
    // "by Friday", "before this Sat". "on Friday" and "for Friday" are too often about something else.
    pattern: new RegExp(`\\b(?:by|before|until|till)\\s+(?:this\\s+|the\\s+)?(${weekdayNames})\\b`, 'iu'),
    days: (m, now) => untilWeekday(WEEKDAYS[(m[1] ?? '').toLowerCase()] ?? 0, now),
  },
  {
    // "शुक्रवार तक" (by Friday)
    pattern: new RegExp(`(${weekdayNames})\\s*(?:से पहले|तक)`, 'u'),
    days: (m, now) => untilWeekday(WEEKDAYS[m[1] ?? ''] ?? 0, now),
  },
  {
    pattern:
      /\b(?:by|before|until|till)\s+(?:the\s+)?(?:end of (?:the |this )?week|weekend|this weekend)\b/iu,
    days: (m, now) => untilWeekday(/weekend/i.test(m[0]) ? 6 : 0, now),
  },
  {
    pattern: /\bthis weekend\b/iu,
    days: (_m, now) => untilWeekday(6, now),
    cue: true,
  },
  {
    pattern: /\b(?:this|within the|within a|in a|in one) week\b|इस (?:हफ़्ते|हफ्ते|सप्ताह)/iu,
    days: (m, now) => (/^(?:this|इस)/iu.test(m[0]) ? untilWeekday(0, now) : 7),
    cue: true,
  },
  {
    pattern: /\b(?:within|in|under|inside(?: of)?|less than)\s+(a|one|two|2)\s+(?:weeks?|fortnight)\b/iu,
    days: (m) => (/^(?:a|one)$/i.test(m[1] ?? '') ? 7 : 14),
    cue: true,
  },
  {
    pattern: new RegExp(
      `\\b(?:within|in|under|inside(?: of)?|less than|next)\\s+${count}\\s+(?:(business|working|calendar)\\s+)?days?\\b`,
      'iu',
    ),
    days: (m, now) => {
      const count = NUMBER_WORDS[(m[1] ?? '').toLowerCase()] ?? Number(m[1]);
      const days = count - Number(/^(?:under|less than)\b/iu.test(m[0]));
      if (!/^(?:business|working)$/iu.test(m[2] ?? '') || days <= 0) return days;
      let remaining = days;
      let elapsed = 0;
      const weekday = istWeekday(now);
      // Catalogue delivery is in calendar days. Working days are Monday to Saturday (IST).
      while (remaining > 0) {
        elapsed++;
        if ((weekday + elapsed) % 7 !== 0) remaining--;
      }
      return elapsed;
    },
  },
  {
    // "3 दिन में" (within 3 days)
    pattern: /(\d{1,2})\s*दिन(?:ों)?\s*(?:में|के अंदर|के भीतर)/u,
    days: (m) => Number(m[1]),
    cue: true,
  },
  {
    pattern: /\bday after tomorrow\b|परसों/iu,
    days: () => 2,
    cue: true,
  },
  {
    pattern: /\b(?:by |before )?(?<!after )tomorrow\b|कल तक/iu,
    days: () => 1,
    cue: true,
  },
  {
    pattern: /\b(?:by |before )?(?:today|tonight)\b|\bsame[- ]day\b|आज ही|आज तक/iu,
    days: () => 0,
    cue: true,
  },
];

function untilDate(day: number, month: number, now: Date) {
  if (month < 0 || day < 1 || day > 31) return undefined;
  const today = istDayNumber(now);
  const year = new Date((today + 0.5) * 86_400_000).getUTCFullYear();
  for (const y of [year, year + 1]) {
    const target = Date.UTC(y, month, day) / 86_400_000;
    if (new Date(target * 86_400_000).getUTCDate() !== day) return undefined;
    if (target >= today) return target - today;
  }
  return undefined;
}

/**
 * The earliest delivery deadline in the text, or undefined when there is none. Phrases about
 * points expiring ("expire this week") are not delivery deadlines and are ignored.
 */
export function parseDeliveryWindow(text: string, now: Date = new Date()): DeliveryWindow | undefined {
  const normalized = text.normalize('NFKC');
  const aboutExpiry = EXPIRY.test(normalized) && !/\barriv|\bdeliver|पहुँच|डिलीवरी/iu.test(normalized);
  if (aboutExpiry) return undefined;
  const cue = DELIVERY_CUE.test(normalized);
  let best: DeliveryWindow | undefined;
  for (const rule of RULES) {
    if (rule.cue && !cue) continue;
    for (const match of normalized.matchAll(new RegExp(rule.pattern, rule.pattern.flags + 'g'))) {
      const inclusive = rule.days(match, now);
      if (inclusive === undefined || !Number.isInteger(inclusive)) continue;
      const strict = /^before\b|से पहले$/iu.test(match[0]);
      const days = inclusive - Number(strict);
      if (days < -1 || days > LIMITS.deliveryDaysMax) continue;
      if (best && best.days <= days) continue;
      best = { days, by: arrivalDay(days, now), start: match.index, end: match.index + match[0].length };
    }
  }
  return best;
}
