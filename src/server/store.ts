import { randomUUID } from 'node:crypto';
import { formatPoints } from '../lib/format';
import type { CreateRedemptionRequest, LlmCallRecord, Redemption, Reward, UserWallet } from '../types';
import { getReward } from './catalog';

const DAY = 86_400_000;
export type Clock = () => Date;

export function quoteRedemption(reward: Reward, quantity: number, balance: number) {
  const pointsDebited = reward.pointsCost * quantity;
  const problem = !reward.inStock
    ? 'out_of_stock'
    : pointsDebited > balance
      ? 'insufficient_points'
      : undefined;
  return {
    rewardId: reward.id,
    quantity,
    pointsDebited,
    pointsAfter: Math.max(0, balance - pointsDebited),
    canRedeem: !problem,
    problem,
  };
}

export function createStore(clock: Clock = () => new Date()) {
  let wallet: UserWallet;
  let history: Redemption[];
  const calls: LlmCallRecord[] = [];
  const chats = new Map<string, { preferences: string[]; expiryMentioned: boolean }>();

  const confirmations = new Map<
    string,
    {
      request: CreateRedemptionRequest;
      outcome: ReturnType<typeof confirmRedemption>;
    }
  >();

  function reset() {
    confirmations.clear();
    const now = clock().getTime();
    wallet = {
      userId: 'usr_priya',
      firstName: 'Priya',
      lastName: 'Sharma',
      availablePoints: 48_250,
      expiringSoon: [{ points: 6_000, expiresOn: new Date(now + 21 * DAY).toISOString() }],
    };
    const seeds = [
      ['rw_1025', 'confirmed', 8],
      ['rw_1011', 'failed', 19],
      ['rw_1050', 'confirmed', 32],
    ] as const;
    history = seeds.flatMap(([id, status, days], index) => {
      const reward = getReward(id);
      if (!reward) return [];
      return [
        {
          id: `red_seed_${index + 1}`,
          rewardId: id,
          rewardName: reward.name,
          quantity: 1,
          status,
          pointsDebited: status === 'confirmed' ? reward.pointsCost : 0,
          createdAt: new Date(now - days * DAY).toISOString(),
        },
      ];
    });
    chats.clear();
    calls.length = 0;
  }
  reset();

  function currentWallet() {
    const now = clock().getTime();
    const active = wallet.expiringSoon.filter((entry) => Date.parse(entry.expiresOn) > now);
    const expiredPoints = wallet.expiringSoon
      .filter((entry) => Date.parse(entry.expiresOn) <= now)
      .reduce((total, entry) => total + entry.points, 0);
    wallet = { ...wallet, availablePoints: wallet.availablePoints - expiredPoints, expiringSoon: active };
    return wallet;
  }

  function confirmRedemption({ rewardId, quantity }: CreateRedemptionRequest) {
    const reward = getReward(rewardId);
    if (!reward)
      return {
        status: 404,
        code: 'not_found',
        message: 'This reward is unavailable. Browse the catalogue for another option.',
      } as const;
    const balance = currentWallet().availablePoints;
    const quote = quoteRedemption(reward, quantity, balance);
    if (quote.problem === 'out_of_stock') {
      return {
        status: 409,
        code: quote.problem,
        message: 'This reward is out of stock. Choose an in-stock alternative.',
      } as const;
    }
    if (quote.problem === 'insufficient_points') {
      return {
        status: 409,
        code: quote.problem,
        message: `You have ${formatPoints(balance)} points and this needs ${formatPoints(quote.pointsDebited)}. Lower the quantity or choose another reward.`,
      } as const;
    }
    let remaining = quote.pointsDebited;
    const expiringSoon = wallet.expiringSoon
      .toSorted((a, b) => Date.parse(a.expiresOn) - Date.parse(b.expiresOn))
      .flatMap((entry) => {
        const paid = Math.min(remaining, entry.points);
        remaining -= paid;
        return entry.points > paid ? [{ ...entry, points: entry.points - paid }] : [];
      });
    wallet = { ...wallet, availablePoints: quote.pointsAfter, expiringSoon };
    const redemption: Redemption = {
      id: randomUUID(),
      rewardId,
      rewardName: reward.name,
      quantity,
      pointsDebited: quote.pointsDebited,
      status: 'confirmed',
      createdAt: clock().toISOString(),
    };
    history.unshift(redemption);
    return { status: 201, redemption, wallet } as const;
  }

  function redeem(request: CreateRedemptionRequest, key?: string) {
    const prior = key ? confirmations.get(key) : undefined;
    if (prior) {
      if (prior.request.rewardId !== request.rewardId || prior.request.quantity !== request.quantity)
        return {
          status: 409,
          code: 'idempotency_conflict',
          message: 'This confirmation reference belongs to a different request.',
        } as const;
      return { ...prior.outcome, replayed: true };
    }

    // No asynchronous work can interleave the debit, history update and key write.
    const outcome = confirmRedemption(request);
    if (key) confirmations.set(key, { request: { ...request }, outcome });
    return { ...outcome, replayed: false };
  }

  return {
    reset,
    wallet: currentWallet,
    history: () => history,
    redeem,
    chat(chatId: string) {
      const memory = chats.get(chatId) ?? { preferences: [], expiryMentioned: false };
      chats.set(chatId, memory);
      if (chats.size > 500) {
        const oldest = chats.keys().next().value;
        if (oldest !== undefined) chats.delete(oldest);
      }
      return memory;
    },
    record(call: LlmCallRecord) {
      calls.unshift(call);
      if (calls.length > 100) calls.pop();
    },
    observability() {
      const ttfts = calls.flatMap((call) => call.ttftMs ?? []);
      return {
        calls,
        totals: {
          calls: calls.length,
          errors: calls.filter((call) => call.status === 'error').length,
          avgTtftMs: ttfts.length ? ttfts.reduce((sum, ms) => sum + ms, 0) / ttfts.length : null,
          totalTokens: calls.reduce((sum, call) => sum + call.inputTokens + call.outputTokens, 0),
        },
      };
    },
  };
}

export type Store = ReturnType<typeof createStore>;
export type ChatMemory = ReturnType<Store['chat']>;
