import { call, calls, type Decision, type MockTurn } from './turn';
import { present } from './turn';
export function discover(turn: MockTurn): Decision {
  const { last, searches, found, say, balance, wallet, constraints, prefetchedRewards } = turn;
  const { delivery, topic } = constraints;
  if (!wallet) return calls(call('getWallet'));
  const presented = last('presentRewards');
  if (presented) {
    const { output } = presented;
    if (
      output &&
      typeof output === 'object' &&
      'rewardIds' in output &&
      Array.isArray(output.rewardIds) &&
      output.rewardIds.length === 1
    ) {
      const english = 'I can tell you more about it or help you redeem it.';
      const hindi = 'मैं इसके बारे में और बता सकती हूँ या इसे रिडीम करने में मदद कर सकती हूँ।';
      if (delivery)
        return say(
          delivery.days === 0
            ? `This reward is instant, so it reaches you today. ${english}`
            : `This reward arrives by ${delivery.by} or sooner. ${english}`,
          delivery.days === 0
            ? `यह रिवॉर्ड तुरंत मिलता है, यानी आज ही। ${hindi}`
            : `यह रिवॉर्ड ${delivery.by} तक पहुँच जाएगा। ${hindi}`,
        );
      return say(`This reward fits your points budget. ${english}`, `यह रिवॉर्ड आपके पॉइंट बजट में है। ${hindi}`);
    }
    if (delivery)
      return say(
        delivery.days === 0
          ? 'All of these are instant, so they reach you today. I can compare the first two or help you choose.'
          : `All of these arrive by ${delivery.by} or sooner. I can compare the first two or help you choose.`,
        delivery.days === 0
          ? 'ये सभी तुरंत मिलते हैं, यानी आज ही। मैं पहले दो की तुलना कर सकती हूँ।'
          : `ये सभी ${delivery.by} तक पहुँच जाएँगे। मैं पहले दो की तुलना कर सकती हूँ।`,
      );
    return say(
      'These options fit your points budget. I can compare the first two or help you choose.',
      'ये विकल्प आपके पॉइंट बजट में हैं। मैं पहले दो की तुलना कर सकती हूँ।',
    );
  }

  const maxPoints = Math.min(constraints.maxPoints ?? balance, balance);
  if (maxPoints <= 0)
    return say(
      'No rewards fit this points budget. Try a higher budget or check your wallet.',
      'इस बजट में कोई रिवॉर्ड नहीं है। अपना वॉलेट देखें या बजट बढ़ाएँ।',
    );
  const options = searches.length ? found(searches.at(-1)) : prefetchedRewards;
  if (!options)
    return calls(
      call('searchCatalog', {
        maxPoints,
        category: topic?.category,
        maxDeliveryDays: delivery?.days,
        limit: 10,
      }),
    );
  if (options.some((reward) => reward.inStock)) return present(options, turn);
  if (topic) return {}; // The server supplies the exact-match gap and eligible alternatives.
  return say(
    'I couldn’t find an in-stock match. Try a different points budget or delivery date.',
    'कोई उपलब्ध रिवॉर्ड नहीं मिला। बजट या डिलीवरी की तारीख़ बदलकर देखें।',
  );
}
