import { call, calls, type Decision, type MockTurn } from './turn';
import { namedTarget } from './turn';
import { policyCategory } from '../../rag/intent';
export function policy({
  last,
  historicalRewards,
  text,
  latestText,
  contextRewardId,
  searches,
  found,
  say,
}: MockTurn): Decision {
  const target = namedTarget(text);
  const namedPolicy = /\b(?:return policy|terms|warranty|returns) for\s+/u.test(text);
  const historical = historicalRewards.find((reward) =>
    target.includes(reward.name.toLowerCase().split(',')[0] ?? reward.name),
  );
  if (!last('searchTerms')) {
    if (!contextRewardId && !historical && namedPolicy && !policyCategory(text) && !searches.length)
      return calls(call('searchCatalog', { query: target, limit: 3 }));
    const rewardId = contextRewardId ?? historical?.id ?? found(searches[0])[0]?.id;
    if (!rewardId && namedPolicy && !policyCategory(text))
      return say(
        'I couldn’t find that reward in the catalogue. Check the name before looking up its policy.',
        'यह रिवॉर्ड कैटलॉग में नहीं मिला। नीति देखने से पहले उसका नाम जाँचें।',
      );
    return calls(call('searchTerms', { query: latestText.slice(0, 200), rewardId }));
  }
  return say(
    'Check the reward details or contact rewards support for the policy.',
    'नीति के लिए रिवॉर्ड का विवरण देखें या सपोर्ट से पूछें।',
  );
}
