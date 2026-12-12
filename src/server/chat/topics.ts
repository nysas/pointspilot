import { REWARDS } from '../data/rewards';
import type { Reward, RewardCategory } from '../../types';
import { isPolicyQuestion } from '../rag/intent';

interface Topic {
  name?: string;
  tags?: string[];
  category?: RewardCategory;
  dietary?: 'vegetarian' | 'vegan';
  label: string;
  hindiLabel: string;
}

const vegan = /\b(?:vegan|plant[- ]based)\b|वीगन/iu;
const vegetarian = /\b(?:vegetarian|veg)\b|शाकाहारी/iu;
const meal = /\b(?:dining|restaurants?|dinner|lunch|meals?|food|brunch)\b|रेस्तरां|भोजन|रात का खाना/iu;
const topics: [RegExp, Topic][] = [
  [
    /\b(?:shoes?|sneakers?|footwear|trainers)\b|जूता|जूते|जूतों|शूज़|स्नीकर्स|फुटवियर/iu,
    { tags: ['shoes'], label: 'shoes', hindiLabel: 'जूते' },
  ],
  [
    /\b(?:runners?|running|marathon|jogging)\b|दौड़/iu,
    { tags: ['running'], label: 'running', hindiLabel: 'दौड़' },
  ],
  [
    /\b(?:cook(?:s|ing)?|kitchen|baking)\b|खाना बना|रसोई|कुकिंग/iu,
    { tags: ['cooking', 'kitchen', 'baking'], label: 'home cooking', hindiLabel: 'खाना बनाने' },
  ],
  [meal, { category: 'dining', label: 'dining', hindiLabel: 'खान-पान' }],
  [
    /\b(?:electronics|tech gift|gadgets?)\b|इलेक्ट्रॉनिक्स/iu,
    { category: 'electronics', label: 'electronics', hindiLabel: 'इलेक्ट्रॉनिक्स' },
  ],
  [
    /\b(?:travel|trips?|vacation)\b|यात्रा|सफ़र/iu,
    { category: 'travel', label: 'travel', hindiLabel: 'यात्रा' },
  ],
  [
    /\b(?:fashion|clothing|apparel)\b|फ़ैशन|फैशन|कपड़े/iu,
    { category: 'fashion', label: 'fashion', hindiLabel: 'फ़ैशन' },
  ],
  [
    /\b(?:gift cards?|shopping vouchers?)\b|गिफ़्ट कार्ड/iu,
    { category: 'gift-cards', label: 'gift cards', hindiLabel: 'गिफ़्ट कार्ड' },
  ],
  [
    /\b(?:books?|readers?|reading)\b|किताब|पढ़ने/iu,
    { tags: ['books', 'reading'], label: 'reading', hindiLabel: 'पढ़ने' },
  ],
  [/\b(?:coffee|café)\b|कॉफ़ी|कॉफी/iu, { tags: ['coffee'], label: 'coffee', hindiLabel: 'कॉफ़ी' }],
  [/\b(?:hikes?|hiking|trekking)\b|ट्रेकिंग/iu, { tags: ['hiking'], label: 'hiking', hindiLabel: 'ट्रेकिंग' }],
  [/\b(?:gym|workout|fitness)\b|फ़िटनेस|फिटनेस/iu, { tags: ['fitness'], label: 'fitness', hindiLabel: 'फ़िटनेस' }],
];

const productWords = (text: string) =>
  (text.toLowerCase().match(/[a-z]+/gu) ?? []).map((word) =>
    word.replace(/(?<=(?:ss|ch|sh|x|z))es$/u, '').replace(/(?<!s)s$/u, ''),
  );
const nameKey = (text: string) => ' ' + productWords(text).join(' ') + ' ';
const productNames = REWARDS.map((reward) => {
  const name = (reward.name.split(',')[0] ?? reward.name).replace(/\s+[×₹\d].*$/u, '');
  return { reward, words: productWords(name).slice(-2) };
});

export function catalogueRewardNamed(target: string) {
  const key = nameKey(target);
  const exact = REWARDS.find(
    (reward) => nameKey(reward.name) === key || nameKey(reward.name.split(',')[0] ?? reward.name) === key,
  );
  if (exact) return exact;
  const aliases = productNames.filter(({ words }) => words.length > 1 && key === ` ${words.join(' ')} `);
  return aliases.length === 1 ? aliases[0]?.reward : undefined;
}

function namedRewardTopic(text: string): Topic | undefined {
  const words = nameKey(text);
  const match = productNames.find(
    (item) => item.words.length > 1 && words.includes(' ' + item.words.join(' ') + ' '),
  );
  if (!match) return undefined;
  const name = match.words.join(' ');
  return { name, label: name, hindiLabel: match.reward.name };
}

export function hasDietaryEvidence(reward: Reward, requirement: Topic['dietary'] = 'vegetarian') {
  const facts = [reward.name, ...reward.tags].join(' ');
  return vegan.test(facts) || (requirement === 'vegetarian' && vegetarian.test(facts));
}

export function recommendationTopic(text: string, previous?: string): Topic | undefined {
  if (
    isPolicyQuestion(text) ||
    /\b(?:compare|redeem|order|balance|wallet)\b|तुलना|रिडीम|रिडेम्पशन|बैलेंस/iu.test(text)
  )
    return undefined;

  // Carry the topic forward only when the constraints parser identified a continuation.
  const find = (query: string) => {
    const requested = query.replace(
      /\b(?:no|avoid|exclude|skip|drop my) electronics(?: preference)?\b/giu,
      '',
    );
    if (meal.test(requested)) {
      if (vegan.test(requested))
        return {
          category: 'dining',
          dietary: 'vegan',
          label: 'vegan dining',
          hindiLabel: 'वीगन भोजन',
        } satisfies Topic;
      if (vegetarian.test(requested))
        return {
          category: 'dining',
          dietary: 'vegetarian',
          label: 'vegetarian dining',
          hindiLabel: 'शाकाहारी भोजन',
        } satisfies Topic;
    }
    const shopping =
      /\b(?:i(?:['’]d| would) like|(?:i|we) (?:want|need)|can i (?:get|have)|do you (?:have|carry|stock)|in stock|availability|are there|looking for|any|find|show|suggest|recommend)\b/iu;
    if (shopping.test(requested)) {
      const match = namedRewardTopic(requested);
      if (match) return match;
    }
    const known = topics.find(([pattern]) => pattern.test(requested))?.[1];
    if (known) return known;
    const need =
      /\b(?:gift|something|ideas|options|rewards?) for (?:a |an )?([\p{L}\p{M}-]+)/iu.exec(requested) ??
      /\b(?:find|show|suggest|recommend|looking for) (?:me )?(?:some |a |an )?([\p{L}\p{M}-]+)/iu.exec(
        requested,
      );
    const subject = need?.[1]?.toLowerCase();
    if (
      !subject ||
      /^(?:me|my|the|some|any|anything|something|rewards?|items?|options?|gifts?|good|what|under|within|up|instant|available|in|who|by|no)$/u.test(
        subject,
      )
    )
      return undefined;
    const noun = subject.endsWith('s') ? subject.slice(0, -1) : subject;
    return { tags: [noun, subject], label: subject, hindiLabel: subject };
  };
  return find(text) ?? (previous ? find(previous) : undefined);
}

export function topicScore(reward: Reward, topic?: Topic): number {
  if (!topic) return 1;
  if (topic.category && topic.category !== reward.category) return 0;
  if (topic.dietary && !hasDietaryEvidence(reward, topic.dietary)) return 0;
  if (topic.name) return Number(nameKey(reward.name).includes(' ' + topic.name + ' '));
  if (!topic.tags) return 1;
  const name = new Set(reward.name.toLowerCase().match(/[\p{L}\p{M}-]+/gu));
  return topic.tags.reduce(
    (score, tag) => score + (reward.tags.includes(tag) ? 3 : 0) + (name.has(tag) ? 2 : 0),
    0,
  );
}

export function topicAlternative(reward: Reward, topic: Topic): number {
  if (topic.dietary) return Number(reward.category === 'dining' && reward.tags.includes('quick'));
  if (topic.tags?.includes('shoes')) {
    if (reward.category === 'fashion' && reward.tags.includes('running')) return 2;
    if (reward.category === 'gift-cards' && reward.tags.includes('shopping')) return 1;
  }
  if (topic.category && topic.category !== 'gift-cards') return 0;
  return Number(reward.category === 'gift-cards' && reward.tags.includes('flexible'));
}
