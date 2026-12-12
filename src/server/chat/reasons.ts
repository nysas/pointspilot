import { LIMITS } from '../../lib/schemas';
import { createGroundingFilter, Evidence, figuresIn, mentionsIn } from './grounding';
import type { Reward, RewardCategory } from '../../types';
import type { recommendationTopic } from './topics';

type Topic = ReturnType<typeof recommendationTopic>;

/** Hindi words for catalogue tags and categories, so each Hindi reason fits its reward. */
const HINDI_TAGS: Record<string, string> = {
  adventure: 'रोमांच',
  airport: 'हवाई अड्डे पर आराम',
  baking: 'बेकिंग',
  beach: 'समुद्र तट की छुट्टी',
  bedroom: 'बेडरूम',
  books: 'किताबों',
  brunch: 'ब्रंच',
  budget: 'कम बजट',
  car: 'कार के सफ़र',
  celebration: 'जश्न',
  classic: 'क्लासिक अंदाज़',
  cleaning: 'घर की सफ़ाई',
  coffee: 'कॉफ़ी',
  comfort: 'आरामदायक सफ़र',
  cooking: 'खाना बनाने',
  couple: 'जोड़ों',
  creative: 'रचनात्मक शौक',
  daily: 'रोज़मर्रा के काम',
  date: 'डेट',
  decor: 'घर की सजावट',
  family: 'परिवार',
  fitness: 'फ़िटनेस',
  flexible: 'अपनी पसंद की ख़रीदारी',
  flight: 'हवाई यात्रा',
  food: 'अच्छे खाने',
  gift: 'तोहफ़े',
  handmade: 'हाथ के काम',
  health: 'सेहत',
  healthy: 'सेहतमंद खाने',
  hiking: 'ट्रेकिंग',
  holiday: 'छुट्टियों',
  home: 'घर',
  kitchen: 'रसोई',
  luggage: 'सफ़र के सामान',
  mother: 'माँ',
  movies: 'फ़िल्मों',
  music: 'संगीत',
  outdoors: 'बाहर घूमने',
  party: 'पार्टी',
  photography: 'फ़ोटोग्राफ़ी',
  plants: 'पौधों',
  quick: 'झटपट ऑर्डर',
  reading: 'पढ़ने',
  relax: 'सुकून',
  running: 'दौड़',
  shoes: 'जूतों',
  shopping: 'ख़रीदारी',
  'smart-home': 'स्मार्ट होम',
  summer: 'गर्मियों',
  sweet: 'मिठाई',
  'time-saver': 'समय की बचत',
  train: 'रेल यात्रा',
  travel: 'यात्रा',
  trip: 'सफ़र',
  weekend: 'वीकेंड',
  wellness: 'सेहत और सुकून',
  work: 'काम',
};
const HINDI_CATEGORY: Record<RewardCategory, (a: string, b?: string) => string> = {
  travel: (a, b) => `${b ? `${a} और ${b}` : a} के लिए यात्रा का अच्छा विकल्प।`,
  electronics: (a, b) => `${a} के लिए काम का गैजेट${b ? `, ${b} में भी उपयोगी` : ''}।`,
  dining: (a, b) => `${a}${b ? ` और ${b}` : ''} के शौकीनों के लिए खान-पान का तोहफ़ा।`,
  'gift-cards': (a) => `${a} के लिए लचीला गिफ़्ट कार्ड, तुरंत ईमेल पर।`,
  home: (a, b) => `${b ? `${a} और ${b}` : a} के लिए घर का उपयोगी सामान।`,
  fashion: (a, b) => `${a}${b ? ` और ${b}` : ''} के लिए फ़ैशन का विकल्प।`,
  experiences: (a, b) => `${b ? `${a} और ${b}` : a} के लिए एक यादगार अनुभव।`,
};

const ENGLISH_TAGS: Record<string, string> = {
  adventure: 'adventure seekers',
  airport: 'calmer airport waits',
  baking: 'home baking',
  beach: 'beach breaks',
  bedroom: 'a fresh bedroom',
  books: 'book lovers',
  brunch: 'a relaxed brunch',
  budget: 'a small budget',
  car: 'car journeys',
  celebration: 'celebrations',
  classic: 'classic style',
  cleaning: 'less cleaning',
  coffee: 'coffee lovers',
  comfort: 'comfortable travel',
  cooking: 'home cooks',
  couple: 'couples',
  creative: 'creative hobbies',
  daily: 'everyday use',
  date: 'a date night',
  decor: 'home decor',
  family: 'family time',
  fitness: 'fitness',
  flexible: 'shopping on their own terms',
  flight: 'flyers',
  food: 'food lovers',
  gift: 'gifting',
  handmade: 'handmade craft',
  health: 'health tracking',
  healthy: 'lighter cooking',
  hiking: 'hikers',
  holiday: 'a holiday',
  home: 'the home',
  kitchen: 'the kitchen',
  luggage: 'travel packing',
  mother: 'mothers',
  movies: 'movie nights',
  music: 'music on the go',
  outdoors: 'the outdoors',
  party: 'parties',
  photography: 'photography',
  plants: 'plant lovers',
  quick: 'a quick treat',
  reading: 'readers',
  relax: 'unwinding',
  running: 'runners',
  shoes: 'daily training',
  shopping: 'shopping',
  'smart-home': 'a smart home',
  summer: 'summer days',
  sweet: 'a sweet tooth',
  'time-saver': 'saving time',
  train: 'train trips',
  travel: 'travellers',
  trip: 'trips',
  weekend: 'weekends',
  wellness: 'wellness',
  work: 'work days',
};

/**
 * A reward's tags, most telling first: the focus tag, then tags the other shown rewards lack,
 * so two running jackets and shoes do not get the same line. "gift" is a last resort.
 */
function telling(reward: Pick<Reward, 'tags'>, shown: Pick<Reward, 'tags'>[], topic: Topic) {
  const frequency = (tag: string) => shown.filter((other) => other.tags.includes(tag)).length;
  // Only one focus tag leads, so the second word still tells siblings apart.
  const lead = (topic?.tags ?? []).find((tag) => reward.tags.includes(tag));
  const focusTags = lead ? [lead] : [];
  return reward.tags
    .map((tag, index) => ({ tag, index }))
    .toSorted(
      (a, b) =>
        Number(focusTags.includes(b.tag)) - Number(focusTags.includes(a.tag)) ||
        Number(a.tag === 'gift') - Number(b.tag === 'gift') ||
        frequency(a.tag) - frequency(b.tag) ||
        a.index - b.index,
    )
    .map(({ tag }) => tag);
}

/** A Hindi reason built from the reward's own tags and category. */
function hindiReason(reward: Pick<Reward, 'category'>, tags: string[]) {
  const [first, second] = tags.flatMap((tag) => HINDI_TAGS[tag] ?? []);
  return HINDI_CATEGORY[reward.category](first ?? 'आपकी ज़रूरत', second);
}

export function cardReason(
  reward: Pick<Reward, 'category' | 'tags' | 'deliveryDays'>,
  shown: Pick<Reward, 'tags'>[],
  topic: Topic,
  hindi: boolean,
  deadline: boolean,
) {
  const tags = telling(reward, shown, topic);
  if (hindi) {
    const delivery = deadline ? (reward.deliveryDays === 0 ? ' तुरंत मिलता है।' : ' समय-सीमा में पहुँचता है।') : '';
    const fit =
      topic?.tags?.includes('shoes') && tags.includes('running')
        ? 'दौड़ और रोज़ की ट्रेनिंग के लिए जूते।'
        : hindiReason(reward, tags);
    return fit + delivery;
  }
  const [primary, secondary] = tags.flatMap((tag) => ENGLISH_TAGS[tag] ?? []);
  const fit = primary
    ? 'A fit for ' + primary + (secondary ? ', especially for ' + secondary : '') + '.'
    : 'In stock in the catalogue.';
  const delivery = deadline
    ? reward.deliveryDays === 0
      ? ' Available immediately.'
      : ' Arrives within your deadline.'
    : '';
  return fit + delivery;
}

export function validatedCardReason(reason: string | undefined, reward: Reward, hindi: boolean) {
  const text = reason
    ?.normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/gu, '')
    .trim();
  if (!text || text.length < 3 || text.length > LIMITS.reasonChars || /[\r\n]/u.test(text)) return undefined;
  if (hindi) {
    const devanagari = text.match(/\p{Script=Devanagari}/gu)?.length ?? 0;
    const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
    if (!devanagari || latin > devanagari) return undefined;
  }
  if (mentionsIn(text).some(({ id }) => id && id !== reward.id)) return undefined;

  const evidence = new Evidence({ availablePoints: 0, expiringSoon: [] }, []);
  evidence.addToolOutput(reward);
  let unsupported = false;
  const flag = () => {
    unsupported = true;
  };
  const checker = createGroundingFilter(evidence, flag, flag);
  checker.push(text);
  checker.finish();

  // The card has dedicated fields for prices and other numeric catalogue facts.
  const withoutName = text.replaceAll(
    new RegExp(reward.name.replace(/[.*+?^$(){}|[\]\\]/gu, '\\$&'), 'giu'),
    '',
  );
  if (unsupported || figuresIn(text).length || /[\p{N}₹]/u.test(withoutName)) return undefined;
  if (reward.deliveryDays > 0 && /\b(?:instant(?:ly)?|overnight|same[- ]day)\b|तुरंत/iu.test(text))
    return undefined;
  return text;
}
