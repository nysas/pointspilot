import { call, calls, type Decision, type MockTurn } from './turn';

export function compare({ last, lastRewardIds, text, searches, found, say }: MockTurn): Decision {
  if (last('presentComparison'))
    return say(
      'Here’s how those options compare. Check the points and delivery rows for the main differences.',
      'यहाँ इन विकल्पों की तुलना है। पॉइंट और डिलीवरी की जानकारी देखें।',
    );
  const rewardIds = [...new Set(lastRewardIds)].slice(0, 2);
  const names = text.match(/compare\s+(.+?)\s+(?:and|with|vs\.?|versus)\s+(.+?)[?!.]*$/iu)?.slice(1);
  if (rewardIds.length === 2 && (!names || /first two|पहले दो/u.test(text))) {
    if (!last('getRewardDetails'))
      return calls(...rewardIds.map((rewardId) => call('getRewardDetails', { rewardId })));
    return calls(call('presentComparison', { rewardIds, rows: [] }));
  }
  if (names?.length === 2) {
    if (!searches.length)
      return calls(
        ...names.map((name) => call('searchCatalog', { query: name.replace(/^the\s+/i, ''), limit: 1 })),
      );
    const matches = searches.flatMap((search) => found(search).map(({ id }) => id));
    if (new Set(matches).size === 2)
      return calls(call('presentComparison', { rewardIds: matches, rows: [] }));
  }
  return say(
    'Show me which two rewards you’d like to compare, or ask me for recommendations first.',
    'बताएँ कि किन दो रिवॉर्ड की तुलना करनी है, या पहले सुझाव माँगें।',
  );
}
