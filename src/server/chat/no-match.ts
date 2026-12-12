import { formatPoints } from '../../lib/format';
import { findRewards } from '../catalog';
import type { ChatMemory, Store } from '../store';
import type { recommendationConstraints } from './constraints';
import { respectsPreferences } from './tools';
import { topicAlternative, topicScore } from './topics';

export function noMatchResponse(
  store: Store,
  memory: ChatMemory,
  { topic, maxPoints, delivery, excludeElectronics }: ReturnType<typeof recommendationConstraints>,
  hindi: boolean,
) {
  const pool = findRewards({
    inStock: true,
    maxPoints: Math.min(maxPoints ?? Infinity, store.wallet().availablePoints),
    maxDeliveryDays: delivery?.days,
  });
  if (
    topic &&
    pool.some(
      (reward) =>
        respectsPreferences(reward, memory.preferences, excludeElectronics) && topicScore(reward, topic) > 0,
    )
  )
    return undefined;
  const budget = maxPoints === undefined ? '' : ' within ' + formatPoints(maxPoints) + ' points';
  const by = delivery ? ' by ' + delivery.by : '';
  if (!topic) {
    return hindi
      ? 'इन सीमाओं में कोई उपलब्ध रिवॉर्ड नहीं मिला। बजट या डिलीवरी की तारीख़ बदलकर देखें।'
      : 'No in-stock rewards matched' + budget + by + '. Try changing your budget or delivery date.';
  }
  const alternatives = pool
    .filter(
      (reward) =>
        (topic.dietary || respectsPreferences(reward, memory.preferences, excludeElectronics)) &&
        topicAlternative(reward, topic) > 0,
    )
    .sort((a, b) => topicAlternative(b, topic) - topicAlternative(a, topic) || b.pointsCost - a.pointsCost)
    .slice(0, topic.dietary ? 1 : 2);
  const note = hindi
    ? 'आपकी सीमाओं में ' + topic.hindiLabel + ' के लिए कोई सटीक रिवॉर्ड नहीं मिला।'
    : 'No in-stock rewards matched your request for ' + topic.label + budget + by + '.';
  if (!alternatives.length)
    return (
      note +
      (hindi
        ? ' दूसरा बजट, विषय या डिलीवरी की तारीख़ आज़माएँ।'
        : ' You could try a different budget, topic or delivery date.')
    );
  const names = alternatives.map(({ name }) => name).join(hindi ? ' या ' : ' or ');
  if (topic.dietary) {
    const dietary = topic.dietary === 'vegan' ? 'vegan' : 'vegetarian';
    const hindiDietary = topic.dietary === 'vegan' ? 'वीगन' : 'शाकाहारी';
    return (
      note +
      (hindi
        ? ' विकल्प के तौर पर ' +
          names +
          ' से खाना मँगाने के लिए क्रेडिट मिलता है। ऑर्डर करने से पहले ' +
          hindiDietary +
          ' विकल्प की पुष्टि करें।'
        : ' As an alternative, ' +
          names +
          ' gives you credit to order from a restaurant. Confirm ' +
          dietary +
          ' options with the restaurant before ordering.')
    );
  }
  return note + (hindi ? ' नज़दीकी विकल्प हैं ' + names + '।' : ' The closest alternatives are ' + names + '.');
}

export const mentionsNoMatch = (text: string) =>
  /\b(?:no (?:in-stock |available )?(?:matches|rewards?|options?)|(?:couldn[’']t|could not|can[’']t|didn[’']t|did not) find (?:an? |any )?(?:in-stock |available )?(?:match|rewards?|options?)|nothing (?:fits?|matches?))\b|(?:कोई|एक भी).{0,45}(?:नहीं मिला|नहीं है|मेल नहीं)/iu.test(
    text,
  );
