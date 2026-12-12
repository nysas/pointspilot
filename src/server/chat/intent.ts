import { isPolicyQuestion } from '../rag/intent';
import type { recommendationConstraints } from './constraints';

export function isOffTopicTask(text: string) {
  return (
    /\b(?:write|draft|compose|generate|create|edit|proofread|give me|tell me|make up)\b[^.!?\n]{0,55}\b(?:jokes?|essays?|poems?|lyrics|cover letters?|résumés?|resumes?)\b/iu.test(
      text,
    ) ||
    /^\s*(?:a\s+)?(?:joke|essay|poem|cover letter)\b/iu.test(text) ||
    /^\s*(?:please\s+)?(?:code|program)\s+(?:a|an|the|me)\b/iu.test(text) ||
    (/\b(?:write|debug|fix|generate|implement|refactor|explain|review|help (?:me )?with)\b[^.!?\n]{0,35}\b(?:code|scripts?|programs?|functions?|bugs?)\b/iu.test(
      text,
    ) &&
      !/\b(?:redeem|redemption|promo(?:tional)?|voucher|gift card|coupon|discount|error) code\b/iu.test(
        text,
      )) ||
    /\b(?:do|solve|complete|finish|answer|help (?:me )?with)\b[^.!?\n]{0,32}\b(?:homework|math problems?|school assignments?)\b/iu.test(
      text,
    ) ||
    /\b(?:weather (?:be|forecast|like|tomorrow)|forecast (?:the )?weather|(?:buy|pick|invest in) (?:which )?(?:stocks?|crypto|bitcoin|mutual funds?)|(?:which|what) stocks? should)\b/iu.test(
      text,
    ) ||
    /(?:निबंध|कविता|चुटकुला).{0,25}(?:लिख|सुना|बता)/u.test(text)
  );
}

const expiryRescue =
  /\b(?:use|spend|rescue|save|redeem|burn|make the most of)\b.{0,40}\bexpir\w*|\bexpir\w*\b.{0,30}\bpoints?\b.{0,30}\b(?:use|spend|on)\b|(?:इस्तेमाल|खर्च).{0,40}(?:समाप्त|एक्सपायर)|(?:समाप्त|एक्सपायर).{0,40}(?:इस्तेमाल|खर्च)/iu;

export function wantsExpiryRescue(text: string) {
  return (
    !isPolicyQuestion(text) &&
    !/\b(?:avoid|don['’]t|do not|without)\s+(?:using|spending|use|spend)\b/iu.test(text) &&
    expiryRescue.test(text)
  );
}

const accountQuestion =
  /\b(?:what(?: is|['’]s) (?:my |the )?(?:points? )?balance|how many points (?:do|are)|(?:check|show) (?:me )?my (?:wallet|balance|points)|when (?:do|will) .*expir)\b|बैलेंस/iu;
const comparison = /\b(?:compare|comparison|first two|versus)\b|तुलना|पहले दो/iu;
const redemption = /\b(?:redeem|order)\b|रिडीम|रिडेम्पशन|भुना/iu;

export function wantsRecommendations(
  text: string,
  { topic, maxPoints, delivery }: ReturnType<typeof recommendationConstraints>,
) {
  if (isPolicyQuestion(text) || comparison.test(text) || redemption.test(text) || accountQuestion.test(text))
    return false;
  if (/^\s*(?:show|find) (?:it|that|those) again[.!?\s]*$/iu.test(text)) return false;
  return (
    !!(topic || delivery || maxPoints !== undefined) ||
    /\b(?:recommend|suggest|browse|shop|find|show|pick something|(?:a gift|something) for|(?:what|which) (?:rewards|options)|what can i (?:get|buy)|do you (?:have|carry|stock)|can i (?:get|have)|(?:i|we) (?:want|need)|i would like|i['’]d like|looking for|(?:rewards?|gift) ideas)\b|सुझा|दिखा|उपहार/iu.test(
      text,
    )
  );
}

export function wantsContextDetails(text: string) {
  return (
    !isPolicyQuestion(text) &&
    !comparison.test(text) &&
    !redemption.test(text) &&
    !accountQuestion.test(text) &&
    ((/\b(?:this|that|it|the current reward|the reward)\b/iu.test(text) &&
      /\b(?:tell me (?:more )?about|details?|what (?:is|about)|how (?:much|many points)|cost|price|in stock|available)\b/iu.test(
        text,
      )) ||
      /^\s*(?:tell me more|how much|(?:what is|what['’]s) the (?:price|cost)|is (?:it|this) (?:in stock|available))[.!?\s]*$/iu.test(
        text,
      ) ||
      /(?:इस|ये|यह).{0,30}(?:जानकारी|कितने पॉइंट|स्टॉक)/u.test(text))
  );
}

const quantities = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const quantityPrefix = new RegExp(`^(?:(-?\\d+(?:\\.\\d+)?|${quantities.join('|')})|the|an?)\\s+`, 'iu');

/** Resolve simple, explicit redemption requests. Leave references and compound requests to the conversation. */
export function explicitRedemption(text: string) {
  if (isPolicyQuestion(text) || comparison.test(text)) return undefined;
  const request = text
    .trim()
    .match(
      /^(?:please\s+|(?:could|can|would) (?:i|you)\s+|i (?:want|would like) to\s+)?(?:redeem|order)\s+(.*?)\s*[.!?]*$/iu,
    )?.[1];
  if (!request) return undefined;
  let target = request.replace(/\s+(?:please|for me|with my points)\b.*$/iu, '');
  const prefix = quantityPrefix.exec(target);
  if (prefix) target = target.slice(prefix[0].length);
  const suffix = /\s+(?:(?:quantity|qty)\s*[:=]?\s*|[×x]\s*)(-?\d+(?:\.\d+)?)$/iu.exec(target);
  if (suffix) target = target.slice(0, suffix.index);
  if (
    target.length > 80 ||
    !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} &'’,.-]*$/u.test(target) ||
    /^(?:it|this(?: reward)?|that(?: reward)?|them|these|those|(?:(?:my|some|all|\d[\d,.]*k?) )?points|something|anything|(?:the )?first (?:one|option))$/iu.test(
      target,
    ) ||
    /\b(?:or|then|if|instead|what|how|whether|but)\b/iu.test(target)
  )
    return undefined;
  const raw = suffix?.[1] ?? prefix?.[1]?.toLowerCase();
  const quantity = raw === undefined ? 1 : quantities.includes(raw) ? quantities.indexOf(raw) : Number(raw);
  return { target, quantity };
}
