import { parseDeliveryWindow } from './delivery';
import type { DeliveryWindow } from './delivery';
import { recommendationTopic } from './topics';

const budget =
  /(?:\b(under|below|less than|up to|at most|no more than|maximum|max|cap(?: it)? at|ceiling(?: of)?)\s*|(?:\b(?:around|about|budget(?: of)?|have|make (?:it|that)(?=\s*[:=]?\s*(?:\d[\d,.]*\s*(?:k\b|thousand\b|lakh\b|points?\b|pts\b)|\d[\d,]{2,}\b)))\s*[:=]?\s*)|^)(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand\b|lakh\b|हज़ार|हजार|लाख)?\s*(points?\b|pts\b|पॉइंट)?/iu;
const hindiNumbers: Record<string, number> = {
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  दस: 10,
  बारह: 12,
  पंद्रह: 15,
  पन्द्रह: 15,
  बीस: 20,
  पच्चीस: 25,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  साठ: 60,
  सत्तर: 70,
  अस्सी: 80,
  नब्बे: 90,
  सौ: 100,
};
const hindiBudget = new RegExp(
  String.raw`(?<![\p{L}\p{M}\d,])(\d[\d,]*(?:\.\d+)?|${Object.keys(hindiNumbers).join('|')})(?=k\b|(?![\p{L}\p{M}\d,]))\s*(k\b|thousand\b|lakh\b|हज़ार|हजार|लाख)?\s*(पॉइंट(?:्स)?|पॉइण्ट(?:्स)?|अंक)?\s*(से कम|तक)?`,
  'giu',
);
const electronicsExclusion =
  /\b(?:no|avoid|exclude|skip|without|anything (?:but|except)|other than)\s+(?:any\s+)?(?:electronics|gadgets?|tech gifts?)\b|इलेक्ट्रॉनिक्स नहीं/giu;
const normalizeDigits = (text: string) =>
  text.normalize('NFKC').replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966));
const continuation =
  /\b(?:make (?:that|it)|instead|same (?:budget|deadline|gift|options)|those|from the last|keep the|raise the|lower the|tighten)\b/iu;

function pointsCap(text: string) {
  text = normalizeDigits(text);
  const parsed = budget.exec(text);
  const hindi = [...text.matchAll(hindiBudget)].find((match) => match[3] || match[4]);
  const amount = hindi?.[1] ?? parsed?.[2];
  if (!amount || (!hindi && parsed?.index === 0 && /^\d/u.test(text) && !parsed[3] && !parsed[4]))
    return undefined;
  const unit = hindi?.[2] ?? parsed?.[3] ?? '';
  const factor = /^(?:k|thousand|हज़ार|हजार)$/iu.test(unit)
    ? 1000
    : /^(?:lakh|लाख)$/iu.test(unit)
      ? 100_000
      : 1;
  const value = Math.floor((hindiNumbers[amount] ?? Number(amount.replaceAll(',', ''))) * factor);
  if (!Number.isSafeInteger(value)) return undefined;
  const exclusive = /^(?:under|below|less than|से कम)$/iu.test(hindi?.[4] ?? parsed?.[1] ?? '');
  return Math.max(0, value - Number(exclusive));
}

export function recommendationConstraints(userTurns: string[], now: Date) {
  const latest = normalizeDigits(userTurns.at(-1) ?? '');
  const withoutExclusions = (text: string) => text.replace(electronicsExclusion, '');
  const requested = withoutExclusions(latest);
  const older = continuation.test(latest) ? userTurns.slice(0, -1) : [];
  const withoutDeadline = (text: string, window: DeliveryWindow | undefined) =>
    window ? text.slice(0, window.start) + ' ' + text.slice(window.end) : text;
  const delivery = parseDeliveryWindow(latest, now);
  const priorDelivery = older.findLast((text) => parseDeliveryWindow(text, now));
  const maxPoints = pointsCap(withoutDeadline(latest, delivery));
  const inheritedBudget = older
    .map((text) => pointsCap(withoutDeadline(text, parseDeliveryWindow(text, now))))
    .findLast((cap) => cap !== undefined);
  const keepDeadline =
    !/\b(?:any delivery|no deadline|delivery (?:can wait|doesn.t matter)|no rush)\b/iu.test(latest);
  const previous = older.at(-1);
  return {
    maxPoints: maxPoints ?? inheritedBudget,
    delivery:
      delivery ?? (keepDeadline && priorDelivery ? parseDeliveryWindow(priorDelivery, now) : undefined),
    topic: recommendationTopic(requested, previous && withoutExclusions(previous)),
    excludeElectronics: statedPreferences(latest).includes('No electronics'),
  };
}

export function statedPreferences(text: string) {
  const stated: string[] = [];
  const changes = forgottenPreferences(text, ['Vegetarian', 'No electronics']);
  if (
    !changes.includes('Vegetarian') &&
    /\b(?:i am|i['’]m) (?:a )?vegetarian\b|^vegetarian(?:,?\s+please)?[.!,\s]*$|मैं शाकाहारी(?!\s+नहीं)/iu.test(
      text.trim(),
    )
  )
    stated.push('Vegetarian');
  if (!changes.includes('No electronics') && text.search(electronicsExclusion) >= 0)
    stated.push('No electronics');
  return stated;
}

export function forgottenPreferences(text: string, preferences: string[]) {
  const normalized = text.toLowerCase();
  if (
    /\b(?:forget|clear|remove|reset|drop|erase)\b.{0,25}\b(?:my |the |saved )?(?:preferences|preferences you saved)\b/u.test(
      normalized,
    )
  )
    return [...preferences];
  return preferences.filter((preference) => {
    if (/^no electronics$/iu.test(preference))
      return /\b(?:include|allow|open to|okay with|fine with)\b.{0,20}\belectronics\b|\belectronics (?:are|is) (?:okay|fine|back)|\b(?:forget|drop|remove|lift)\b.{0,30}\belectronics\b/u.test(
        normalized,
      );
    if (/^vegetarian$/iu.test(preference))
      return /\b(?:not|no longer) (?:a )?vegetarian\b|\b(?:forget|drop|remove)\b.{0,30}\bvegetarian\b/u.test(
        normalized,
      );
    return false;
  });
}

const quantityWords = {
  zero: 0,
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
const quantityValue = String.raw`(-?\d+(?:\.\d+)?|${Object.keys(quantityWords).join('|')})`;
const quantityFollowUp = new RegExp(
  String.raw`^(?:please\s+)?(?:(?:make (?:it|that)|i(?:'ll| will) (?:take|get|have)|change (?:it|the quantity) to|quantity)\s+${quantityValue}(?:\s+(?:of (?:them|those)|units))?|${quantityValue}\s+of (?:them|those))(?:\s+please)?[.!]?$`,
  'iu',
);

export function followUpQuantity(text: string) {
  const match = quantityFollowUp.exec(normalizeDigits(text).trim().replace(/[‘’]/gu, "'"));
  const value = (match?.[1] ?? match?.[2])?.toLowerCase();
  if (value === undefined) return undefined;
  return Object.hasOwn(quantityWords, value)
    ? quantityWords[value as keyof typeof quantityWords]
    : Number(value);
}
