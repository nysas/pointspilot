import { formatInr, formatPoints } from '../../lib/format';
import { LIMITS } from '../../lib/schemas';
import type { Reward, RewardCategory } from '../../types';
import type { recommendationConstraints } from './constraints';
import type { createToolDispatcher } from './dispatch';
import { explicitRedemption, wantsContextDetails, wantsExpiryRescue } from './intent';
import type { ChatStream } from './stream';
import { catalogueRewardNamed } from './topics';

type Dispatch = ReturnType<typeof createToolDispatcher>;
type Constraints = ReturnType<typeof recommendationConstraints>;

export async function searchAffordable(
  dispatch: Dispatch,
  availablePoints: number,
  { maxPoints, delivery }: Constraints,
  category?: RewardCategory,
) {
  const cap = Math.min(availablePoints, maxPoints ?? Infinity);
  if (cap <= 0) return [];
  const result = await dispatch('searchCatalog', {
    category,
    maxPoints: cap,
    maxDeliveryDays: delivery?.days,
    limit: LIMITS.searchLimitMax,
  });
  return result.ok && Array.isArray(result.output)
    ? result.output.filter(
        (reward): reward is Reward => 'inStock' in reward && reward.inStock && reward.pointsCost <= cap,
      )
    : [];
}

export async function presentVerifiedRewards(dispatch: Dispatch, stream: ChatStream, rewardIds: string[]) {
  if (!rewardIds.length) return false;
  const result = await dispatch('presentRewards', { rewards: rewardIds.map((rewardId) => ({ rewardId })) });
  if (!result.ok || result.part?.type !== 'reward_cards') return false;
  await stream.part(result.part);
  return true;
}

async function presentExpiryRescue(dispatch: Dispatch, stream: ChatStream, hindi: boolean) {
  await dispatch('getWallet', {});
  const result = await dispatch('findExpiryRescue', {});
  if (!result.ok || !('options' in result.output)) return;
  const { expiringPoints, options, withinDays } = result.output;
  const best = options[0];
  if (!expiringPoints) {
    await stream.note(
      hindi
        ? `अगले ${withinDays} दिनों में आपके कोई पॉइंट समाप्त नहीं हो रहे हैं।`
        : `None of your points expire in the next ${withinDays} days.`,
    );
  } else if (!best || !(await presentVerifiedRewards(dispatch, stream, best.rewardIds))) {
    await stream.note(
      hindi
        ? 'इन सीमाओं में आपके समाप्त होने वाले पॉइंट के लिए कोई उपलब्ध रिवॉर्ड नहीं मिला।'
        : 'No in-stock rewards fit your expiring points within these limits.',
    );
  } else {
    const total = formatPoints(best.totalPoints);
    const extra = formatPoints(best.extraPoints);
    const left = formatPoints(best.leftover);
    await stream.note(
      hindi
        ? `कुल ${total} पॉइंट लगेंगे। ${left} समाप्त होने वाले पॉइंट बचेंगे और ${extra} सामान्य पॉइंट लगेंगे।`
        : `This option costs ${total} points. It leaves ${left} expiring points and uses ${extra} regular points.`,
    );
  }
}

export async function answerVerifiedRequest({
  text,
  contextRewardId,
  availablePoints,
  constraints,
  dispatch,
  stream,
  hindi,
}: {
  text: string;
  contextRewardId?: string;
  availablePoints: number;
  constraints: Constraints;
  dispatch: Dispatch;
  stream: ChatStream;
  hindi: boolean;
}) {
  if (wantsExpiryRescue(text)) {
    await presentExpiryRescue(dispatch, stream, hindi);
    return true;
  }

  const redemption = explicitRedemption(text);
  if (redemption) {
    const { target, quantity } = redemption;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > LIMITS.quantityMax) {
      await stream.note(hindi ? '1 से 5 के बीच कोई पूरी संख्या चुनें।' : 'Choose a whole quantity from 1 to 5.');
      return true;
    }
    await dispatch('getWallet', {});
    const lookup = await dispatch('searchCatalog', { query: target });
    const reward = catalogueRewardNamed(target);
    const matches = lookup.ok && Array.isArray(lookup.output) ? lookup.output : [];
    if (reward) {
      if (!matches.some((item) => 'id' in item && item.id === reward.id))
        await dispatch('getRewardDetails', { rewardId: reward.id });
      const quote = await dispatch('proposeRedemption', { rewardId: reward.id, quantity });
      if (quote.ok && quote.part) {
        await stream.part(quote.part);
        await stream.note(
          hindi
            ? 'तैयार होने पर कार्ड में रिडेम्पशन की पुष्टि करें।'
            : 'Review the points and confirm in the redemption card when you’re ready.',
        );
        return true;
      }
      if (!quote.ok || !('problem' in quote.output)) return false;
      const { problem, shortfall } = quote.output;
      if (problem === 'out_of_stock') {
        await stream.note(
          hindi ? `${reward.name} अभी स्टॉक में नहीं है।` : `${reward.name} is currently out of stock.`,
        );
      } else if (problem === 'insufficient_points' && shortfall !== undefined) {
        const short = formatPoints(shortfall);
        await stream.note(
          hindi
            ? `इस रिडेम्पशन के लिए ${short} पॉइंट कम हैं।`
            : `You’re ${short} points short for that redemption.`,
        );
      } else {
        return false;
      }
      const similar = await searchAffordable(dispatch, availablePoints, constraints, reward.category);
      const candidates = similar.filter(({ id }) => id !== reward.id);
      const alternatives = candidates.length
        ? candidates
        : (await searchAffordable(dispatch, availablePoints, constraints)).filter(
            ({ id }) => id !== reward.id,
          );
      if (
        !(await presentVerifiedRewards(
          dispatch,
          stream,
          alternatives.slice(0, LIMITS.presentRewardsMax).map(({ id }) => id),
        ))
      )
        await stream.note(hindi ? 'कैटलॉग में दूसरे रिवॉर्ड देखें।' : 'Browse the catalogue for another reward.');
      return true;
    }
    if (matches.length) return false;

    const alternatives = (await searchAffordable(dispatch, availablePoints, constraints)).slice(0, 2);
    const names = alternatives.map(({ name }) => name).join(hindi ? ' या ' : ' or ');
    await stream.note(
      hindi
        ? 'यह आइटम रिवॉर्ड कैटलॉग में नहीं है।' + (names ? ` उपलब्ध विकल्प हैं ${names}।` : '')
        : 'That item isn’t in the rewards catalogue.' +
            (names ? ` In-stock alternatives within your balance include ${names}.` : ''),
    );
    return true;
  }

  if (!contextRewardId || !wantsContextDetails(text)) return false;
  const details = await dispatch('getRewardDetails', { rewardId: contextRewardId });
  if (details.ok && 'pointsCost' in details.output) {
    const { name, pointsCost, cashValueInr, inStock } = details.output;
    const points = formatPoints(pointsCost);
    const cash = formatInr(cashValueInr);
    await stream.note(
      hindi
        ? `${name} के लिए ${points} पॉइंट चाहिए और इसका नकद मूल्य ${cash} है। यह ${inStock ? 'स्टॉक में है' : 'स्टॉक में नहीं है'}।`
        : `${name} costs ${points} points and has a cash value of ${cash}. It’s ${inStock ? 'in stock' : 'out of stock'}.`,
    );
  } else {
    await stream.note(hindi ? 'यह रिवॉर्ड कैटलॉग में नहीं मिला।' : 'That reward isn’t in the catalogue.');
  }
  return true;
}
