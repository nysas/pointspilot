import { call, calls, type Decision, type MockTurn, namedTarget, present } from './turn';
import { z } from 'zod';
import { formatPoints } from '../../../lib/format';
import { LIMITS } from '../../../lib/schemas';

function wantedQuantity(text: string) {
  const before = text.match(
    /\b(?:redeem|order|get)\s+(-?\d+(?:\.\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/i,
  )?.[1];
  const after = text.match(/(?:\b(?:quantity|qty|x)\s*[:=]?\s*|×\s*)(-?\d+(?:\.\d+)?)\b/i)?.[1];
  const hindi = text.match(/(?:^|\s)(-?\d+(?:\.\d+)?)\s+(?:एयर|रनिंग|रिवॉर्ड)/u)?.[1];
  const words: Record<string, number> = {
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
  const quantity = after ?? before ?? hindi ?? '1';
  return words[quantity] ?? Number(quantity);
}

export function redeem(turn: MockTurn): Decision {
  const { last, historicalRewards, text, contextRewardId, searches, found, say, balance, wallet, details } =
    turn;
  const quantity = wantedQuantity(text);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > LIMITS.quantityMax)
    return say('Choose a whole quantity from 1 to 5.', '1 से 5 के बीच कोई पूरी संख्या चुनें।');
  const target = namedTarget(text);
  const historical = historicalRewards.find((reward) =>
    target.includes(reward.name.toLowerCase().split(',')[0] ?? reward.name),
  );
  const explicitTarget =
    target !== text && target.length > 0 && !/^(?:it|this|this reward|the first one)$/u.test(target);
  const selected = historical?.id ?? (!explicitTarget ? contextRewardId : undefined);
  if (!wallet)
    return calls(
      call('getWallet'),
      selected
        ? call('getRewardDetails', { rewardId: selected })
        : call('searchCatalog', { query: target, limit: 5 }),
    );
  const reward = details ?? found(searches[0])[0];
  if (!reward)
    return say(
      'I couldn’t find that reward in the catalogue. Try another reward name or ask for available options.',
      'यह रिवॉर्ड कैटलॉग में नहीं मिला। कोई दूसरा नाम लिखें या उपलब्ध विकल्प पूछें।',
    );
  const shortfall = reward.pointsCost * quantity - balance;
  if (!reward.inStock || shortfall > 0) {
    const explanation = reward.inStock
      ? say(
          `You’re ${formatPoints(shortfall)} points short for that redemption.`,
          `इस रिडेम्पशन के लिए ${formatPoints(shortfall)} पॉइंट कम हैं।`,
        ).text
      : say('That reward is currently out of stock.', 'यह रिवॉर्ड अभी स्टॉक में नहीं है।').text;
    if (last('presentRewards'))
      return say('You can choose one of the alternatives above.', 'आप ऊपर दिए विकल्पों में से चुन सकते हैं।');
    const offset = selected ? 0 : 1;
    if (searches.length === offset && balance > 0) {
      return {
        text: explanation,
        ...calls(call('searchCatalog', { maxPoints: balance, category: reward.category })),
      };
    }
    let alternatives = found(searches[offset]).filter((item) => item.inStock && item.id !== reward.id);
    if (alternatives.length === 0 && searches.length === offset + 1 && balance > 0) {
      return calls(call('searchCatalog', { maxPoints: balance }));
    }
    alternatives = alternatives.length
      ? alternatives
      : found(searches[offset + 1]).filter((item) => item.id !== reward.id && item.inStock);
    return alternatives.length
      ? present(alternatives, turn)
      : say(
          `${explanation} Try lowering the quantity or browsing the catalogue for another reward.`,
          `${explanation} मात्रा कम करें या कैटलॉग में दूसरा रिवॉर्ड देखें।`,
        );
  }
  if (!last('proposeRedemption')) return calls(call('proposeRedemption', { rewardId: reward.id, quantity }));
  const quote = z.object({ canRedeem: z.boolean() }).safeParse(last('proposeRedemption')?.output);
  return quote.data?.canRedeem
    ? say(
        'Review the points and confirm in the redemption card when you’re ready.',
        'पॉइंट की जाँच करें और तैयार होने पर कार्ड में रिडेम्पशन की पुष्टि करें।',
      )
    : say(
        'I couldn’t prepare that redemption. Please check the reward and try again.',
        'यह रिडेम्पशन तैयार नहीं हो सका। रिवॉर्ड की जाँच करके फिर कोशिश करें।',
      );
}
