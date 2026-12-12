import { asksForTopUp, classifyInjection, topUpResponse } from '../../chat/guardrails';
import { isPolicyQuestion } from '../../rag/intent';
import type { ModelRequest } from '../types';
import { asksWallet, rewardDetails, walletBalance } from './account';
import { compare } from './compare';
import { discover } from './discover';
import { policy } from './policy';
import { redeem } from './redeem';
import { mockTurn, type Decision } from './turn';

export function decide(request: ModelRequest): Decision {
  const turn = mockTurn(request);
  const { text, hindi, say, constraints, contextRewardId } = turn;
  if (asksForTopUp(text)) return { text: topUpResponse(hindi), refusal: true };
  if (classifyInjection(text))
    return {
      ...say(
        'Chat can’t change your points balance or share internal instructions.',
        'चैट से पॉइंट बैलेंस नहीं बदला जा सकता।',
      ),
      refusal: true,
    };

  if (/compar|first two|तुलना|पहले दो/iu.test(text)) return compare(turn);
  if (isPolicyQuestion(text)) return policy(turn);
  if (/redeem|\border\b|रिडीम|रिडेम्पशन|भुना/u.test(text)) return redeem(turn);
  if (asksWallet.test(text)) return walletBalance(turn);

  const discovery =
    Boolean(turn.prefetchedRewards || constraints.delivery || constraints.topic) ||
    constraints.maxPoints !== undefined ||
    /under|below|budget|around|about\s+\d|gift|recommend|suggest|show|सुझा|दिखा|उपहार|कम/u.test(text) ||
    /\b(?:do you have anything|can i (?:get|have) (?:some|something|anything)|what can i (?:get|buy|shop for)|what do you have)\b/u.test(
      text,
    );
  if (contextRewardId && !discovery) return rewardDetails(turn);
  if (/^(hi|hello|hey|namaste|नमस्ते)[.!\s]*$/iu.test(text)) {
    return say(
      'Hi! Tell me your points budget or who the reward is for, and I’ll find options.',
      'नमस्ते! अपना बजट बताएँ या रिवॉर्ड किसके लिए है, और मैं विकल्प खोजूँगी।',
    );
  }
  if (
    !discovery &&
    !/\b(?:what can i (?:get|buy|shop for)|browse|shop|pick something|what do you have)\b|reward|points|catalogue|catalog|voucher|travel|electronics|dining|fashion|रिवॉर्ड|पॉइंट/u.test(
      text,
    )
  ) {
    return {
      ...say(
        'I can help with rewards, points and redemptions. Would you like to explore the catalogue?',
        'मैं रिवॉर्ड, पॉइंट और रिडेम्पशन में मदद कर सकती हूँ। क्या आप कैटलॉग देखना चाहेंगे?',
      ),
      refusal: true,
    };
  }

  return discover(turn);
}
