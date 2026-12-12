import { formatInr, formatPoints } from '../../../lib/format';
import { call, calls, type Decision, type MockTurn } from './turn';

export const asksWallet = /balance|how many points|wallet|\bexpir(?:y|e[sd]?|ing|ation)\b|बैलेंस|समाप्त/u;
export function walletBalance({ wallet, text, say, balance }: MockTurn): Decision {
  if (!wallet) return calls(call('getWallet'));
  const emptyExpiry = /\bexpir(?:y|e[sd]?|ing|ation)\b|समाप्त/u.test(text) && !wallet.expiringSoon.length;
  return say(
    'You have ' + formatPoints(balance) + ' points.' + (emptyExpiry ? ' No points are due to expire.' : ''),
    'आपके पास ' + formatPoints(balance) + ' पॉइंट हैं।' + (emptyExpiry ? ' कोई पॉइंट समाप्त होने वाला नहीं है।' : ''),
  );
}

export function rewardDetails({ last, contextRewardId, details, say }: MockTurn): Decision {
  if (!contextRewardId) return {};
  if (!last('getRewardDetails')) return calls(call('getRewardDetails', { rewardId: contextRewardId }));
  if (!details)
    return say(
      'That reward is unavailable. Try another catalogue item.',
      'यह रिवॉर्ड उपलब्ध नहीं है। कैटलॉग में कोई दूसरा रिवॉर्ड देखें।',
    );
  return say(
    `${details.name} costs ${formatPoints(details.pointsCost)} points and has a cash value of ${formatInr(details.cashValueInr)}. It’s ${details.inStock ? 'in stock' : 'out of stock'}.`,
    `${details.name} के लिए ${formatPoints(details.pointsCost)} पॉइंट चाहिए। यह ${details.inStock ? 'स्टॉक में है' : 'स्टॉक में नहीं है'}।`,
  );
}
