import type { RewardCategory } from '../../types';

const intents = {
  warranty: /\bwarrant(?:y|ies)\b|वारंटी/iu,
  returns:
    /\b(?:return(?:s|ing)?|replacement[s]?|damaged|faulty|broken|wrong item|change of mind)\b|वापस|लौटा|बदलाव|क्षतिग्रस्त/iu,
  cancellation: /\b(?:cancel\w*|refund\w*)\b|रद्द|रिफंड/iu,
  delivery: /\b(?:shipping|dispatch|delivery|deliver\w*)\b|डिलीवरी/iu,
  expiry: /\bexpir\w*\b|समाप्त|एक्सपायर/iu,
  exchange: /\bexchang\w*\b|साइज़ बदल/iu,
  reschedule: /\breschedul\w*\b|तारीख़ बदल/iu,
} as const;

export type PolicyIntent = keyof typeof intents;

export const policyIntent = (text: string) =>
  (Object.keys(intents) as PolicyIntent[]).find((kind) => intents[kind].test(text));

export const isPolicyQuestion = (text: string) =>
  /\b(?:policy|policies|terms|returns?|refunds?|warranty|exchange|replacement|reschedul\w*|cancel\w*|blackout dates|gift card rules)\b|\b(?:arrived|arrives|received|delivered)\b.{0,28}\b(?:damaged|broken|faulty)\b|वापस|लौटा|नीति|वारंटी|रद्द/iu.test(
    text,
  );

const categories = {
  home: /\b(?:air fryers?|kitchen|home appliance)\b|एयर फ्रायर|रसोई/iu,
  electronics: /\b(?:electronics?|earbuds?|speaker|headphones?)\b|इलेक्ट्रॉनिक्स/iu,
  fashion: /\b(?:fashion|clothing|shoes?)\b|जूते|जूतों/iu,
  dining: /\b(?:dining|restaurants?|meal)\b|रेस्तरां/iu,
  travel: /\b(?:travel|flights?|airlines?)\b|यात्रा/iu,
  'gift-cards': /\bgift cards?\b|गिफ़्ट कार्ड/iu,
  experiences: /\bexperiences?\b|अनुभव/iu,
} satisfies Record<RewardCategory, RegExp>;

export const policyCategory = (text: string) =>
  (Object.keys(categories) as RewardCategory[]).find((category) => categories[category].test(text));
