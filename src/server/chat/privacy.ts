import { redactSensitive } from '../../lib/privacy';
import type { UserWallet } from '../../types';

/**
 * Account identifiers the model never needs: the surname and the user ID. The first name is
 * deliberately shared with the model, so it is not listed. Derived from the wallet, so any
 * customer's identity is covered, not just the seeded one.
 */
export function identityTerms(wallet: Pick<UserWallet, 'userId' | 'lastName'>): string[] {
  return [wallet.lastName, wallet.userId].map((term) => term.trim()).filter((term) => term.length >= 2);
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const identityPatterns = new Map<string, RegExp>();
function identityPattern(terms: readonly string[]) {
  const key = terms.join('\u0000');
  let pattern = identityPatterns.get(key);
  if (!pattern) {
    // Word-bounded where the term starts or ends with a word character, so "Iyer" never matches "Iyengar".
    const parts = terms.map(
      (term) => `${/^\w/u.test(term) ? '\\b' : ''}${escapeRegExp(term)}${/\w$/u.test(term) ? '\\b' : ''}`,
    );
    pattern = new RegExp(parts.join('|'), 'giu');
    if (identityPatterns.size > 100) identityPatterns.clear();
    identityPatterns.set(key, pattern);
  }
  return pattern;
}

export function redact(text: string, identity: readonly string[] = []): string {
  const redacted = redactSensitive(text);
  return identity.length ? redacted.replace(identityPattern(identity), '[redacted identity]') : redacted;
}

export function createStreamRedactor(identity: readonly string[] = []) {
  let pending = '';

  return {
    push(text: string) {
      pending += text;
      const boundary = pending.search(/\S*$/u);
      const complete = pending.slice(0, boundary);
      // A sensitive value can span multiple provider deltas and space-separated words.
      const sensitiveTail = complete.search(
        /(?:\b(?:CVV2?|CVC2?|OTP|one[- ]time(?: (?:password|passcode))?|bearer)(?:\s+is\b)?[\s:=]*|\+?[\d०-९][\d०-९ -]*)\s+$/iu,
      );
      const cursor = sensitiveTail < 0 ? boundary : sensitiveTail;
      const safe = redact(pending.slice(0, cursor), identity);
      pending = pending.slice(cursor);
      return safe;
    },
    finish() {
      const safe = redact(pending, identity);
      pending = '';
      return safe;
    },
  };
}

// Tool arguments and remembered preferences may echo model input.
export function redactValue(value: unknown, identity: readonly string[] = []): unknown {
  if (typeof value === 'string') return redact(value, identity);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, identity));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [redact(key, identity), redactValue(item, identity)]),
    );
  }
  return value ?? null;
}
