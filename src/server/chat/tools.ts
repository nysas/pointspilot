import { arrivalDay, calendarDaysUntil } from '../../lib/format';
import type { z } from 'zod';
import {
  LIMITS,
  FindExpiryRescueInputSchema,
  GetRewardDetailsInputSchema,
  GetWalletInputSchema,
  PresentComparisonInputSchema,
  PresentRewardsInputSchema,
  ProposeRedemptionInputSchema,
  RememberPreferenceInputSchema,
  SearchCatalogInputSchema,
  SearchTermsInputSchema,
} from '../../lib/schemas';
import type { Reward, ToolName, UserWallet } from '../../types';
import { findRewards, getReward, summarizeReward } from '../catalog';
import type { TermsIndex } from '../rag';
import { policyCategory } from '../rag/intent';
import { quoteRedemption } from '../store';
import type { ChatMemory, Store } from '../store';
import { forgottenPreferences, type recommendationConstraints } from './constraints';
import { hasDietaryEvidence, topicScore } from './topics';
import { cardReason, validatedCardReason } from './reasons';
import { comparisonRows, rich, type PartResult } from './parts';

type ToolSuccess<Output> = {
  ok: true;
  output: Output;
  part?: Extract<PartResult<Output>, { ok: true }>['part'];
  policy?: Awaited<ReturnType<TermsIndex['search']>>;
  foundCandidate?: boolean;
  publicOutput?: unknown;
};
type ToolFailure = { ok: false; error: string };
type ToolResult<Output> = ToolSuccess<Output> | ToolFailure;

const failure = (error: string): ToolFailure => ({ ok: false, error });
const result = <Output>(output: Output): ToolSuccess<Output> => ({ ok: true, output });
type QuoteOutput = ReturnType<typeof quoteRedemption> & { shortfall?: number };
const missingReward = { error: 'not_found' } as const;

export function respectsPreferences(reward: Reward, preferences: string[], excludeElectronics = false) {
  const skipElectronics =
    excludeElectronics || preferences.some((preference) => /no electronics|इलेक्ट्रॉनिक्स नहीं/i.test(preference));
  const vegetarian = preferences.some((preference) => /vegetarian|शाकाहारी/i.test(preference));
  if (skipElectronics && reward.category === 'electronics') return false;
  if (!vegetarian || reward.category !== 'dining') return true;
  return hasDietaryEvidence(reward) || /spice|coffee|tea/i.test(reward.name);
}

const DAY = 86_400_000;

export interface RescueOption {
  rewardIds: string[];
  totalPoints: number;
  /** Expiring points this option leaves unspent. */
  leftover: number;
  /** Regular points needed on top of the expiring ones. */
  extraPoints: number;
}

/**
 * Picks one reward or a pair of distinct rewards that spends `target` expiring points as exactly
 * as possible. Options at or under the target come first, least left over, then fewer items, then
 * better value per point. Only when nothing fits under the target do options that top up with
 * regular points appear, smallest top-up first. Totals never exceed the balance.
 */
export function rankExpiryRescue(candidates: Reward[], target: number, balance: number, limit = 3) {
  const pool = candidates.filter((reward) => reward.inStock && reward.pointsCost <= balance);
  const options: (RescueOption & { value: number })[] = [];
  const add = (rewards: Reward[]) => {
    const totalPoints = rewards.reduce((sum, reward) => sum + reward.pointsCost, 0);
    if (totalPoints > balance) return;
    const cash = rewards.reduce((sum, reward) => sum + reward.cashValueInr, 0);
    options.push({
      rewardIds: rewards.map((reward) => reward.id),
      totalPoints,
      leftover: Math.max(0, target - totalPoints),
      extraPoints: Math.max(0, totalPoints - target),
      value: cash / totalPoints,
    });
  };
  pool.forEach((first, index) => {
    add([first]);
    for (const second of pool.slice(index + 1)) add([first, second]);
  });
  const within = options.filter((option) => option.extraPoints === 0);
  const ranked = within.length
    ? within.toSorted(
        (a, b) => a.leftover - b.leftover || a.rewardIds.length - b.rewardIds.length || b.value - a.value,
      )
    : options.toSorted(
        (a, b) =>
          a.extraPoints - b.extraPoints || a.rewardIds.length - b.rewardIds.length || b.value - a.value,
      );
  return ranked.slice(0, limit).map(({ value: _value, ...option }) => option);
}

export function expiringWithin(wallet: Pick<UserWallet, 'expiringSoon'>, now: Date, days: number) {
  const lots = wallet.expiringSoon
    .filter((lot) => Date.parse(lot.expiresOn) - now.getTime() <= days * DAY)
    .toSorted((a, b) => Date.parse(a.expiresOn) - Date.parse(b.expiresOn));
  return { points: lots.reduce((sum, lot) => sum + lot.points, 0), expiresOn: lots[0]?.expiresOn };
}

type ToolRunnerOptions = Partial<ReturnType<typeof recommendationConstraints>> & {
  now?: Date;
  customerText?: string;
  forgotten?: string[];
};

type ToolContext = ToolRunnerOptions & {
  store: Store;
  terms: TermsIndex;
  memory: ChatMemory;
  grounded: Set<string>;
  now: Date;
  search: { budget?: number; deadline?: number };
};

function groundedRewards(ids: string[], grounded: Set<string>) {
  if (new Set(ids).size !== ids.length || ids.some((id) => !grounded.has(id) || !getReward(id)))
    return undefined;
  return ids.flatMap((id) => getReward(id) ?? []);
}

function defineTool<Name extends ToolName, Schema extends z.ZodType, Output>(
  labelKey: Name,
  spec: {
    schema: Schema;
    description: string;
    invalidInput: string;
    evidence: boolean;
    expiry: boolean;
    rendersPart: boolean;
    execute: (
      input: z.output<Schema>,
      context: ToolContext,
      signal: AbortSignal,
    ) => ToolResult<Output> | Promise<ToolResult<Output>>;
  },
) {
  return {
    ...spec,
    labelKey,
    async run(input: unknown, context: ToolContext, signal: AbortSignal): Promise<ToolResult<Output>> {
      signal.throwIfAborted();
      const parsed = spec.schema.safeParse(input);
      return parsed.success ? spec.execute(parsed.data, context, signal) : failure(spec.invalidInput);
    },
  };
}

export const toolRegistry = {
  searchCatalog: defineTool('searchCatalog', {
    schema: SearchCatalogInputSchema,
    description:
      'Find catalogue rewards by search words, category, point range and delivery deadline. ' +
      'For "by Friday" or "this week", pass arrivesBy as the IST date or maxDeliveryDays as calendar days ' +
      'from today (0 = instant only). Returns up to ten matches.',
    invalidInput:
      'Use a short query, valid category, positive maximum points, maxDeliveryDays from 0 to 60 ' +
      'or an arrivesBy date, and a limit from 1 to 10.',
    evidence: true,
    expiry: false,
    rendersPart: false,
    execute(input, { store, now, topic, maxPoints, delivery, memory, excludeElectronics, grounded, search }) {
      const { limit = LIMITS.searchLimitDefault, arrivesBy, ...query } = input;
      if (arrivesBy !== undefined) {
        const days = calendarDaysUntil(arrivesBy, now);
        if (days === undefined || days > LIMITS.deliveryDaysMax)
          return failure('arrivesBy must be today or a later date within 60 days (IST).');
        query.maxDeliveryDays = Math.min(days, query.maxDeliveryDays ?? days);
      }
      search.budget = topic
        ? Math.min(maxPoints ?? Infinity, store.wallet().availablePoints)
        : (maxPoints ?? query.maxPoints);
      search.deadline = delivery?.days ?? query.maxDeliveryDays;
      if (search.deadline !== undefined && search.deadline < 0)
        return { ...result([]), foundCandidate: false };
      const matches = findRewards({
        ...query,
        category: topic
          ? topic.category
          : excludeElectronics && query.category === 'electronics'
            ? undefined
            : query.category,
        inStock: topic ? true : undefined,
        query:
          topic ||
          (excludeElectronics && /\b(?:electronics|gadgets?|tech gifts?)\b/iu.test(query.query ?? ''))
            ? undefined
            : query.query,
        maxPoints: topic
          ? search.budget
          : maxPoints === undefined
            ? query.maxPoints
            : Math.min(maxPoints, query.maxPoints ?? maxPoints),
        maxDeliveryDays:
          search.deadline === undefined
            ? query.maxDeliveryDays
            : Math.min(search.deadline, query.maxDeliveryDays ?? search.deadline),
      })
        .filter(
          (reward) =>
            respectsPreferences(reward, memory.preferences, excludeElectronics) &&
            topicScore(reward, topic) > 0,
        )
        .sort((a, b) => {
          const practical = topic?.tags?.includes('cooking')
            ? Number(b.category === 'home') - Number(a.category === 'home')
            : 0;
          return practical || topicScore(b, topic) - topicScore(a, topic);
        })
        .slice(0, limit);
      for (const reward of matches) grounded.add(reward.id);
      return {
        ...result(matches),
        foundCandidate: matches.some(({ inStock }) => inStock),
        publicOutput: matches.map(summarizeReward),
      };
    },
  }),
  getRewardDetails: defineTool('getRewardDetails', {
    schema: GetRewardDetailsInputSchema,
    description: 'Look up an exact reward ID for details and stock.',
    invalidInput: 'Provide a rewardId string.',
    evidence: true,
    expiry: true,
    rendersPart: false,
    execute(input, { grounded }) {
      const reward = getReward(input.rewardId);
      if (reward) grounded.add(reward.id);
      return { ...result(reward ?? missingReward), publicOutput: reward && summarizeReward(reward) };
    },
  }),
  getWallet: defineTool('getWallet', {
    schema: GetWalletInputSchema,
    description: 'Read the current balance and expiring points.',
    invalidInput: 'getWallet takes an empty object.',
    evidence: true,
    expiry: true,
    rendersPart: false,
    execute(_input, { store }) {
      const { firstName, availablePoints, expiringSoon } = store.wallet();
      return result({ firstName, availablePoints, expiringSoon });
    },
  }),
  proposeRedemption: defineTool('proposeRedemption', {
    schema: ProposeRedemptionInputSchema,
    description:
      'Preview points and availability for a reward and quantity. Customer confirmation happens in the UI.',
    invalidInput: 'Provide a rewardId and a quantity from 1 to 5.',
    evidence: true,
    expiry: false,
    rendersPart: true,
    execute(input, { grounded, store }) {
      const { rewardId, quantity } = input;
      const reward = getReward(rewardId);
      if (!reward) return result<QuoteOutput | typeof missingReward>(missingReward);
      if (!grounded.has(rewardId)) return failure('Look up this reward before proposing it.');
      const balance = store.wallet().availablePoints;
      const quote = quoteRedemption(reward, quantity, balance);
      return quote.canRedeem
        ? rich({ type: 'redemption_proposal', rewardId, quantity, pointsAfter: quote.pointsAfter }, quote)
        : result<QuoteOutput>({ ...quote, shortfall: Math.max(0, quote.pointsDebited - balance) });
    },
  }),
  presentRewards: defineTool('presentRewards', {
    schema: PresentRewardsInputSchema,
    description:
      'Show one to four grounded reward cards in order, with a short personalized reason for each.',
    invalidInput: 'Provide one to four rewards with a valid rewardId and a short reason each.',
    evidence: false,
    expiry: false,
    rendersPart: true,
    execute(
      input,
      { grounded, store, now, topic, maxPoints, delivery, memory, excludeElectronics, customerText, search },
    ) {
      const rewardIds = input.rewards.map(({ rewardId }) => rewardId);
      const rewards = groundedRewards(rewardIds, grounded);
      if (!rewards) return failure('Use distinct reward IDs from earlier results in this request.');
      if (rewards.some((reward) => topicScore(reward, topic) === 0))
        return failure('Choose rewards that match the customer’s requested topic.');
      if (rewards.some((reward) => !respectsPreferences(reward, memory.preferences, excludeElectronics)))
        return failure('Choose rewards that respect the preferences stated in this chat.');
      const cap = Math.min(
        store.wallet().availablePoints,
        maxPoints ?? (topic ? Infinity : (search.budget ?? Infinity)),
      );
      if (rewards.some((reward) => reward.pointsCost > cap))
        return failure('Choose rewards within the points budget.');
      const late = delivery && rewards.find((reward) => reward.deliveryDays > delivery.days);
      if (delivery && late)
        return failure(
          `${late.name} arrives ${late.deliveryDays ? `by ${arrivalDay(late.deliveryDays, now)}` : 'instantly'}, ` +
            `after the customer's deadline of ${delivery.by}. Search again with maxDeliveryDays: ${delivery.days}.`,
        );
      const searchDelivery = search.deadline;
      if (searchDelivery !== undefined && rewards.some((reward) => reward.deliveryDays > searchDelivery))
        return failure('Choose rewards that arrive within the delivery deadline.');
      const hindi = /[\u0900-\u097f]/u.test(customerText ?? '');
      const reasons = Object.fromEntries(
        rewards.map((reward) => [
          reward.id,
          validatedCardReason(
            input.rewards.find(({ rewardId }) => rewardId === reward.id)?.reason,
            reward,
            hindi,
          ) ??
            cardReason(
              reward,
              rewards,
              topic,
              hindi,
              search.deadline !== undefined || delivery !== undefined,
            ),
        ]),
      );
      const preferences = memory.preferences.filter(
        (preference) =>
          /^no electronics$/iu.test(preference) ||
          (/^vegetarian$/iu.test(preference) && rewards.every((reward) => reward.category === 'dining')),
      );
      const deadline =
        delivery?.by ?? (search.deadline === undefined ? undefined : arrivalDay(search.deadline, now));
      return rich(
        {
          type: 'reward_cards',
          rewardIds,
          reasons,
          constraints: { maxPoints: cap, deadline, preferences },
        },
        { rewardIds },
      );
    },
  }),
  presentComparison: defineTool('presentComparison', {
    schema: PresentComparisonInputSchema,
    description:
      'Compare two to four grounded rewards in order. Use empty rows for standard facts. ' +
      'The server derives Best for from catalogue tags when requested.',
    invalidInput: 'Provide two to four distinct reward IDs and one value per reward in each row.',
    evidence: false,
    expiry: false,
    rendersPart: true,
    execute(input, { grounded }) {
      const { rewardIds, rows } = input;
      const rewards = groundedRewards(rewardIds, grounded);
      if (!rewards) return failure('Look up distinct reward IDs before comparing them.');
      return rich(
        {
          type: 'comparison',
          rewardIds,
          rows: comparisonRows(
            rewards,
            rows.some(({ label }) => /^best for$/iu.test(label)),
          ),
        },
        { rewardIds },
      );
    },
  }),
  searchTerms: defineTool('searchTerms', {
    schema: SearchTermsInputSchema,
    description: 'Find policy passages and source titles. Include the reward ID when known.',
    invalidInput: 'Use a short policy query and an optional rewardId.',
    evidence: false,
    expiry: false,
    rendersPart: false,
    async execute(input, { terms, customerText }, signal) {
      const reward = input.rewardId ? getReward(input.rewardId) : undefined;
      if (input.rewardId && !reward)
        return result<Awaited<ReturnType<TermsIndex['search']>> | typeof missingReward>(missingReward);
      const question = customerText ?? input.query;
      const query = input.query === question ? question : question + '\n' + input.query;
      const policy = await terms.search(
        query,
        reward?.category ?? policyCategory(question),
        signal,
        question,
      );
      return {
        ...result(policy),
        policy,
        publicOutput: policy.map(({ title, revision }) => ({ title, revision })),
      };
    },
  }),
  rememberPreference: defineTool('rememberPreference', {
    schema: RememberPreferenceInputSchema,
    description: 'Save one explicit preference for the current conversation.',
    invalidInput: 'Provide a preference between 2 and 80 characters.',
    evidence: false,
    expiry: false,
    rendersPart: false,
    execute(input, { memory, customerText, forgotten }) {
      const { preference } = input;
      if (
        forgotten?.some((saved) => saved.toLowerCase() === preference.toLowerCase()) ||
        (customerText && forgottenPreferences(customerText, [preference]).length)
      )
        return failure('The customer asked to remove this preference.');
      if (!memory.preferences.some((saved) => saved.toLowerCase() === preference.toLowerCase())) {
        memory.preferences.push(preference);
        if (memory.preferences.length > LIMITS.preferencesMax) memory.preferences.shift();
      }
      return result({ saved: preference });
    },
  }),
  findExpiryRescue: defineTool('findExpiryRescue', {
    schema: FindExpiryRescueInputSchema,
    description:
      'Plan how to spend points that expire soon (default: within 30 days). Returns ranked options of one ' +
      'reward or a pair, computed by the server, with the points left over. Present the first option.',
    invalidInput: 'Pass {} or a withinDays value from 1 to 90.',
    evidence: true,
    expiry: true,
    rendersPart: false,
    execute(input, { store, now, memory, excludeElectronics, grounded, maxPoints, delivery, topic }) {
      const withinDays = input.withinDays ?? LIMITS.expiryWindowDays;
      const wallet = store.wallet();
      const expiring = expiringWithin(wallet, now, withinDays);

      const candidates = findRewards({ inStock: true, maxDeliveryDays: delivery?.days }).filter(
        (reward) =>
          respectsPreferences(reward, memory.preferences, excludeElectronics) &&
          topicScore(reward, topic) > 0,
      );
      const options = expiring.points
        ? rankExpiryRescue(
            candidates,
            expiring.points,
            Math.min(wallet.availablePoints, maxPoints ?? Infinity),
          )
        : [];
      const ids = [...new Set(options.flatMap((option) => option.rewardIds))];
      for (const id of ids) grounded.add(id);
      return result({
        expiringPoints: expiring.points,
        ...(expiring.expiresOn ? { expiresOn: expiring.expiresOn } : {}),
        withinDays,
        availablePoints: wallet.availablePoints,
        options,
        ...(ids.length
          ? {
              rewards: ids.flatMap((id) => {
                const reward = getReward(id);
                return reward ? [summarizeReward(reward)] : [];
              }),
            }
          : {}),
      });
    },
  }),
} satisfies { [Name in ToolName]: { labelKey: Name } };

export type ToolInput<Name extends keyof typeof toolRegistry> = z.input<
  (typeof toolRegistry)[Name]['schema']
>;
export type ToolOutput<Name extends keyof typeof toolRegistry> = Extract<
  Awaited<ReturnType<(typeof toolRegistry)[Name]['run']>>,
  { ok: true }
>['output'];

export function createToolRunner(
  store: Store,
  terms: TermsIndex,
  memory: ChatMemory,
  grounded: Set<string>,
  options: ToolRunnerOptions = {},
) {
  const context = { ...options, now: options.now ?? new Date(), store, terms, memory, grounded, search: {} };
  return (name: ToolName, input: unknown, signal: AbortSignal) =>
    toolRegistry[name].run(input, context, signal);
}
