import { REWARD_ID } from '../../lib/schemas';
import type { Reward, UserWallet } from '../../types';
import { getReward } from '../catalog';
import { REWARDS } from '../data/rewards';

export const UNVERIFIED = '[unverified figure]';
export const UNVERIFIED_REWARD = '[unverified reward]';
const QUANTITIES = [1, 2, 3, 4, 5];

/** A points figure ("18,500 points", "18.5k pts") or a rupee amount ("₹7,399", "Rs 500"). */
const FIGURE =
  /(?:₹|\b(?:rs|inr)\.?)\s*([\d०-९][\d०-९,]*(?:\.[\d०-९]+)?)(\s*(?:k|lakh|lac)\b)?|([\d०-९][\d०-९,]*(?:\.[\d०-९]+)?)(\s*(?:(?:k|lakh|lac|thousand)\b|हज़ार|हजार|लाख))?\s*(?:points?\b|pts\b|पॉइंट|अंक)/giu;
// Wait for whitespace after punctuation so a provider delta ending in "0." cannot split a decimal.
const CLAUSE_END = /(?<!\b(?:Rs|Mr|Ms|Dr))[.!?।;](?=\s)|\n/u;
const MAX_CLAUSE = 320;
// These connective words are safe to show while the rest of a clause is still arriving.
const SAFE_PREFIX =
  /^(\s*(?:(?:I|we|these|those|here|can|could|may|help|with|there|are|is|how|for|if|would|please|will|like)\s+)+)/iu;
const NUMBER = /([\d०-९][\d०-९,]*(?:\.[\d०-९]+)?)(?:\s*(k\b|lakh\b|lac\b|thousand\b|हज़ार|हजार|लाख))?/giu;

function scale(raw: string, unit = '') {
  const value = Number(
    raw.replaceAll(',', '').replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966)),
  );
  const factor = /^(?:k|thousand|हज़ार|हजार)$/iu.test(unit.trim())
    ? 1000
    : /^(?:lakh|lac|लाख)$/iu.test(unit.trim())
      ? 100_000
      : 1;
  return value * factor;
}

export interface Figure {
  kind: 'points' | 'inr';
  value: number;
}

type RewardFigure = {
  rewardId: string;
  field: 'pointsCost' | 'cashValueInr' | 'valuePerPoint';
  value: number;
};

const escape = (text: string) => text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const aliases = new Map<string, string>();
const ambiguous = new Set<string>();
for (const reward of REWARDS) {
  const short = reward.name.split(',')[0] ?? reward.name;
  const suffix = short
    .replace(/\s+[×₹\d].*$/u, '')
    .split(/\s+/u)
    .slice(-2)
    .join(' ');
  for (const alias of [reward.name, short, suffix]) {
    if (alias.length < 6) continue;
    const name = alias.toLowerCase();
    const previous = aliases.get(name);
    if (previous && previous !== reward.id) ambiguous.add(name);
    aliases.set(name, reward.id);
  }
}
for (const name of ambiguous) aliases.delete(name);
const rewardNames = new RegExp(
  '\\b(' +
    [...aliases.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|') +
    ')(?:s|es)?(?![\\p{L}\\p{N}])',
  'giu',
);
const boldName = /\*\*([^*\n]{3,60})\*\*/gu;
const properName = /\b\p{Lu}[\p{L}\p{N}-]+(?:\s+\p{Lu}[\p{L}\p{N}-]+){1,5}(?:\s+\d+\b)?/gu;

interface Mention {
  id?: string;
  index: number;
  length: number;
}

export function mentionsIn(text: string): Mention[] {
  const mentions: Mention[] = [...text.matchAll(rewardNames)].map((match) => ({
    id: aliases.get((match[1] ?? match[0]).toLowerCase()),
    index: match.index,
    length: match[0].length,
  }));
  for (const pattern of [boldName, properName]) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1] ?? match[0];
      if (name.endsWith(':') || !/^\p{Lu}[\p{L}-]+\s+\p{Lu}/u.test(name)) continue;
      if (pattern === properName && /^(?:Hello|Hi|Hey|Dear)\s+\p{Lu}\p{L}*$/u.test(name)) continue;
      if (
        mentions.some(
          ({ index, length }) => match.index < index + length && index < match.index + match[0].length,
        )
      )
        continue;
      mentions.push({ index: match.index, length: match[0].length });
    }
  }
  return mentions;
}

function distance(text: string, mention: Mention, figure: { index: number; length: number }) {
  const before = mention.index < figure.index;
  const end = before ? mention.index + mention.length : figure.index + figure.length;
  const start = before ? figure.index : mention.index;
  const between = text.slice(end, start);
  // Prefer the reward in the same grammatical clause over a closer name across a conjunction.
  const crossed = /\band\b|\bwhile\b|\bversus\b|[;.!?]/iu.test(between);
  return Math.max(0, start - end) + (crossed ? MAX_CLAUSE : 0);
}

export class Evidence {
  private readonly pointAmounts = new Set<number>();
  private readonly cashAmounts = new Set<number>();
  private readonly customerNumbers = new Set<number>();
  private readonly expiryRemainders = new Set<number>();
  private readonly quoteQuantities = new Map<string, number>();
  private readonly rates = new Set<number>();
  private readonly rewards = new Map<string, Reward>();
  private wallet?: Pick<UserWallet, 'availablePoints' | 'expiringSoon'>;
  /** IDs the customer has already seen in this chat, for name checks only. */
  private readonly known = new Set<string>();

  constructor(wallet: Pick<UserWallet, 'availablePoints' | 'expiringSoon'>, customerText: string[]) {
    this.setWallet(wallet);
    for (const text of customerText) {
      for (const match of text.matchAll(NUMBER)) this.customerNumbers.add(scale(match[1] ?? '', match[2]));
    }
  }

  setWallet(wallet: Pick<UserWallet, 'availablePoints' | 'expiringSoon'>) {
    this.wallet = wallet;
    const { availablePoints, expiringSoon } = wallet;
    this.pointAmounts.add(availablePoints);
    let expiring = 0;
    for (const lot of expiringSoon) {
      expiring += lot.points;
      this.pointAmounts.add(lot.points);
      this.pointAmounts.add(availablePoints - lot.points);
    }
    this.pointAmounts.add(expiring);
    for (const reward of this.rewards.values()) this.derive(reward);
  }

  /** Rewards already on screen in this chat: their names are known, their prices still need a lookup. */
  addKnown(ids: Iterable<string>) {
    for (const id of ids) this.known.add(id);
  }

  /** Accept computed figures from typed results and resolve reward IDs to catalogued fields. */
  addToolOutput(output: unknown) {
    if (output && typeof output === 'object') {
      if (
        'availablePoints' in output &&
        typeof output.availablePoints === 'number' &&
        'expiringSoon' in output &&
        Array.isArray(output.expiringSoon)
      ) {
        this.setWallet({
          availablePoints: output.availablePoints,
          expiringSoon: output.expiringSoon as UserWallet['expiringSoon'],
        });
      }
      if (
        'rewardId' in output &&
        typeof output.rewardId === 'string' &&
        'quantity' in output &&
        typeof output.quantity === 'number' &&
        'pointsDebited' in output
      )
        this.quoteQuantities.set(output.rewardId, output.quantity);
      if (
        'expiringPoints' in output &&
        typeof output.expiringPoints === 'number' &&
        'options' in output &&
        Array.isArray(output.options)
      ) {
        this.pointAmounts.add(output.expiringPoints);
        for (const option of output.options as unknown[]) {
          if (!option || typeof option !== 'object') continue;
          if ('totalPoints' in option && typeof option.totalPoints === 'number')
            this.pointAmounts.add(option.totalPoints);
          if ('extraPoints' in option && typeof option.extraPoints === 'number')
            this.pointAmounts.add(option.extraPoints);
          if ('leftover' in option && typeof option.leftover === 'number') {
            this.expiryRemainders.add(option.leftover);
            this.pointAmounts.add(option.leftover);
          }
        }
      }
    }
    const visit = (value: unknown, depth: number) => {
      if (depth > 6) return;
      if (typeof value === 'string' && REWARD_ID.test(value)) {
        const reward = getReward(value);
        if (reward) this.addReward(reward);
      } else if (Array.isArray(value)) for (const item of value) visit(item, depth + 1);
      else if (value && typeof value === 'object')
        for (const item of Object.values(value)) visit(item, depth + 1);
    };
    visit(output, 0);
  }

  private addReward(reward: Reward) {
    if (this.rewards.has(reward.id)) return;
    for (const other of this.rewards.values()) {
      this.pointAmounts.add(reward.pointsCost + other.pointsCost);
      this.cashAmounts.add(reward.cashValueInr + other.cashValueInr);
    }
    this.rewards.set(reward.id, reward);
    this.derive(reward);
  }

  private derive(reward: Reward) {
    this.rates.add(Math.round((reward.cashValueInr / reward.pointsCost) * 100));
    for (const quantity of QUANTITIES) {
      const cost = reward.pointsCost * quantity;
      this.pointAmounts.add(cost);
      this.cashAmounts.add(reward.cashValueInr * quantity);
      if (this.wallet) this.pointAmounts.add(Math.abs(this.wallet.availablePoints - cost));
    }
  }

  allows({ kind, value }: Figure) {
    if (kind === 'points') return this.pointAmounts.has(value);
    // Rupee value per point, rounded to paise.
    return this.cashAmounts.has(value) || (value < 10 && this.rates.has(Math.round(value * 100)));
  }

  knows(mention: Mention) {
    return !!mention.id && (this.rewards.has(mention.id) || this.known.has(mention.id));
  }

  allowsRewardFigure({ rewardId, field, value }: RewardFigure) {
    const reward = this.rewards.get(rewardId);
    if (!reward) return false;
    if (field === 'valuePerPoint') {
      return Math.round((reward.cashValueInr / reward.pointsCost) * 100) === Math.round(value * 100);
    }
    return reward[field] === value;
  }

  allowsClaim(figure: Figure, context: ClaimContext) {
    const { kind, value } = figure;
    const { claim, nearest, mentioned, quantity } = context;
    const balance = this.wallet?.availablePoints;
    const lots = this.wallet?.expiringSoon ?? [];
    const reward = nearest ? (nearest.id ? this.rewards.get(nearest.id) : undefined) : this.onlyReward();
    const costs = (candidate: Reward) =>
      candidate.pointsCost * (quantity ?? this.quoteQuantities.get(candidate.id) ?? 1);

    switch (claim) {
      case 'balance':
        return kind === 'points' && value === balance;
      case 'after':
        return (
          kind === 'points' &&
          balance !== undefined &&
          reward !== undefined &&
          balance >= costs(reward) &&
          value === balance - costs(reward)
        );
      case 'shortfall':
        return (
          kind === 'points' &&
          balance !== undefined &&
          reward !== undefined &&
          costs(reward) > balance &&
          value === costs(reward) - balance
        );
      case 'expiry':
        return (
          kind === 'points' &&
          (lots.some((lot) => lot.points === value) ||
            value === lots.reduce((sum, lot) => sum + lot.points, 0))
        );
      case 'expiryLeft':
        return kind === 'points' && this.expiryRemainders.has(value);
      case 'budget':
        return (
          kind === 'points' &&
          (value === balance || this.customerNumbers.has(value) || this.customerNumbers.has(value + 1))
        );
      case 'savings': {
        const compared = [...new Set(mentioned.flatMap(({ id }) => (id ? [id] : [])))];
        const candidates = [...this.rewards.values()];
        const prices = (candidate: Reward) => (kind === 'inr' ? candidate.cashValueInr : costs(candidate));
        return candidates.some((a) =>
          candidates.some(
            (b) =>
              a.id !== b.id &&
              compared.every((id) => id === a.id || id === b.id) &&
              (!nearest?.id || nearest.id === a.id || nearest.id === b.id) &&
              prices(a) !== prices(b) &&
              Math.abs(prices(a) - prices(b)) === value,
          ),
        );
      }
      case 'price': {
        if (!reward) return false;
        if (kind === 'points' && quantity !== undefined) return value === costs(reward);
        return this.allowsRewardFigure({ rewardId: reward.id, field: context.field, value });
      }
      default:
        return kind === 'inr' && this.allows(figure);
    }
  }

  private onlyReward() {
    if (this.quoteQuantities.size === 1) {
      const id = this.quoteQuantities.keys().next().value;
      if (id) return this.rewards.get(id);
    }
    return this.rewards.size === 1 ? this.rewards.values().next().value : undefined;
  }
}

type Claim =
  'balance' | 'after' | 'shortfall' | 'savings' | 'expiry' | 'expiryLeft' | 'budget' | 'price' | 'other';
interface ClaimContext {
  claim: Claim;
  nearest?: Mention;
  mentioned: Mention[];
  field: RewardFigure['field'];
  quantity?: number;
}

type PositionedFigure = Figure & { index: number; length: number };

function classifyClaim(text: string, figure: PositionedFigure, nearest?: Mention): Claim {
  const prefix = text.slice(Math.max(0, figure.index - 80), figure.index).trimEnd();
  const suffix = text.slice(figure.index + figure.length, figure.index + figure.length + 65).trimStart();
  if (
    /^(?:short\b|more (?:points|to|for)\b|कम हैं)/iu.test(suffix) ||
    /\b(?:shortfall(?: is| of)?|need(?:s)? (?:another|an extra)|short by)[:\s]*$/iu.test(prefix)
  )
    return 'shortfall';
  if (
    /^(?:cheaper|fewer|less than the|savings)\b/iu.test(suffix) ||
    /\b(?:save(?:s|d)?|saving(?:s of)?|difference(?: is| of)?|cheaper by)[:\s]*$/iu.test(prefix)
  )
    return 'savings';
  if (
    /\b(?:leav(?:e[sd]?|ing)|remain(?:s|ing)?)\s*$/iu.test(prefix) &&
    /^of (?:your )?.{0,30}expir/iu.test(suffix)
  )
    return 'expiryLeft';
  if (
    /^(?:expire\b|expiring\b|समाप्त|एक्सपायर)/iu.test(suffix) ||
    /\bexpiring (?:points )?(?:total|balance)(?: is)?[:\s]*$/iu.test(prefix)
  )
    return 'expiry';
  if (
    /^(?:left(?: over)?\b|remaining\b|(?:in your wallet )?after\b|बचेंगे|बाकी)/iu.test(suffix) ||
    /(?:\b(?:balance after|remaining balance|new balance|leav(?:e[sd]?|ing)(?: you with)?|left(?: over)?)|बचा बैलेंस)(?: (?:is|of|with))?[:\s]*$/iu.test(
      prefix,
    ) ||
    /\bafter (?:redeeming|spending|redemption|checkout|(?:the|this) redemption)[^,:]{0,45}[,:]\s*you(?: will| would|[’']ll)? have$/iu.test(
      prefix,
    )
  )
    return 'after';
  if (
    /(?:\byou (?:(?:currently|now) )?(?:have|hold)|\byou[’']ve (?:currently )?got|\b(?:your )?wallet (?:has|holds|contains)|आपके पास|बैलेंस)[:\s]*$/iu.test(
      prefix,
    ) ||
    /\b(?:your (?:(?:current|available|total) )?points(?: (?:tally|total|standing|available))?|(?:points )?(?:balance|tally|standing)|points (?:total|available))(?:(?: is| are)(?: at)?| of| stands? at| sits? at| comes? to)?(?: (?:currently|now))?[:\s]*$/iu.test(
      prefix,
    ) ||
    /^(?:available|in your (?:wallet|account)|to spend)\b/iu.test(suffix)
  )
    return 'balance';
  if (/\b(?:budget(?: of| is)?|under|below|within|up to|at most|less than)[:\s]*$/iu.test(prefix))
    return 'budget';
  if (
    nearest ||
    /\b(?:costs?|priced at|price(?: is| of)?|worth|cash value(?: is| of)?|redeem for|catalogue lists)[:\s]*$/iu.test(
      prefix,
    )
  )
    return 'price';
  return 'other';
}

function statedQuantity(text: string) {
  const raw =
    /(?:\b(?:redeem(?:ing)?|quantity(?: of)?|buying|for)\s+|[×x]\s*)([1-5]|one|two|three|four|five)\b(?![,.]\d)/iu.exec(
      text,
    )?.[1];
  if (!raw) return undefined;
  const words = ['one', 'two', 'three', 'four', 'five'];
  return Number(raw) || words.indexOf(raw.toLowerCase()) + 1;
}

/** Finds figures in a finished piece of text. */
export function figuresIn(text: string): PositionedFigure[] {
  return [...text.matchAll(FIGURE)].map((match) => ({
    kind: match[1] !== undefined ? 'inr' : 'points',
    value: scale(match[1] ?? match[3] ?? '', match[2] ?? match[4]),
    index: match.index,
    length: match[0].length,
  }));
}

/**
 * Check each bounded clause before showing it. A named price is a claim about a specific
 * reward field, even if that figure is valid elsewhere in the current tool results.
 */
export function createGroundingFilter(
  evidence: Evidence,
  onRedact: (figure: Figure) => void,
  onWithholdName: () => void = () => {},
  availability?: 'hide' | 'label',
) {
  let pending = '';
  let nearby: Mention | undefined;
  const scrub = (text: string) => {
    const mentions = mentionsIn(text);
    if (availability === 'hide' && mentions.some(({ id }) => id && getReward(id)?.inStock === false))
      return '';
    const replacements: { index: number; length: number; replacement: string }[] = [];
    for (const mention of mentions) {
      if (!evidence.knows(mention)) {
        onWithholdName();
        replacements.push({ ...mention, replacement: UNVERIFIED_REWARD });
      } else if (availability === 'label' && mention.id && getReward(mention.id)?.inStock === false) {
        const end = mention.index + mention.length;
        if (!/^(?:\*\*|_)?\s+(?:is |are )?(?:currently )?out of stock\b/iu.test(text.slice(end))) {
          replacements.push({ index: end, length: 0, replacement: ' (out of stock)' });
        }
      }
    }
    const figures = figuresIn(text);
    for (const match of text.matchAll(NUMBER)) {
      const index = match.index;
      const length = match[0].length;
      if (figures.some((figure) => index < figure.index + figure.length && figure.index < index + length))
        continue;
      const figure: PositionedFigure = {
        kind: 'points',
        value: scale(match[1] ?? '', match[2]),
        index,
        length,
      };
      if (['balance', 'after', 'shortfall', 'savings', 'price'].includes(classifyClaim(text, figure)))
        figures.push(figure);
    }
    for (const figure of figures) {
      if (
        mentions.some(
          (name) => figure.index >= name.index && figure.index + figure.length <= name.index + name.length,
        )
      )
        continue;
      const nearest =
        mentions.toSorted((a, b) => distance(text, a, figure) - distance(text, b, figure))[0] ?? nearby;
      const suffix = text.slice(figure.index + figure.length, figure.index + figure.length + 26);
      const field =
        figure.kind === 'points'
          ? 'pointsCost'
          : /^\s*(?:a|per)\s+point\b/iu.test(suffix)
            ? 'valuePerPoint'
            : 'cashValueInr';
      // A prior sentence can resolve "It costs...", but cannot turn an unlabeled amount into a price.
      const claim = classifyClaim(
        text,
        figure,
        mentions.length || figure.kind === 'inr' ? nearest : undefined,
      );
      const allowed = evidence.allowsClaim(figure, {
        claim,
        field,
        nearest,
        mentioned: mentions,
        quantity: statedQuantity(text),
      });
      if (allowed) continue;
      onRedact(figure);
      replacements.push({ ...figure, replacement: UNVERIFIED });
    }
    // Keep the nearest subject at a size boundary, or for a follow-up sentence ("It costs ...").
    nearby = mentions.at(-1) ?? nearby;
    let cursor = 0;
    let result = '';
    for (const { index, length, replacement } of replacements.toSorted((a, b) => a.index - b.index)) {
      if (index < cursor) continue;
      result += text.slice(cursor, index) + replacement;
      cursor = index + length;
    }
    return result + text.slice(cursor);
  };
  return {
    push(text: string) {
      pending += text;
      let result = '';
      let boundary = pending.search(CLAUSE_END);
      while (boundary >= 0 || pending.length > MAX_CLAUSE) {
        const space = pending.lastIndexOf(' ', MAX_CLAUSE);
        const cut = boundary >= 0 ? boundary + 1 : space > 0 ? space + 1 : MAX_CLAUSE;
        result += scrub(pending.slice(0, cut));
        pending = pending.slice(cut);
        boundary = pending.search(CLAUSE_END);
      }
      const prefix = availability === 'hide' ? '' : (SAFE_PREFIX.exec(pending)?.[0] ?? '');
      pending = pending.slice(prefix.length);
      return result + prefix;
    },
    finish() {
      const out = scrub(pending);
      pending = '';
      return out;
    },
  };
}
