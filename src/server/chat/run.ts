import type { ApiErrorCode, ChatFinishReason, ChatMetrics, ChatRequest, ChatStreamEvent } from '../../types';
import type { Config } from '../config';
import { ProviderTimeout, type Provider } from '../llm/types';
import type { TermsIndex } from '../rag';
import type { Store } from '../store';
import { prepareContext, PROMPT_VERSION, systemPrompt } from './context';
import { forgottenPreferences, recommendationConstraints, statedPreferences } from './constraints';
import { createToolDispatcher } from './dispatch';
import { asksForTopUp, classifyInjection, topUpResponse } from './guardrails';
import { Evidence } from './grounding';
import { isOffTopicTask, wantsRecommendations } from './intent';
import { identityTerms, redact } from './privacy';
import { createToolRunner } from './tools';
import { chatLogger, createCall, finishCall } from './metrics';
import { createChatStream } from './stream';
import { FALLBACK, runRounds } from './rounds';
import { remindAboutExpiry } from './expiry';
import { mentionsNoMatch, noMatchResponse } from './no-match';
import { answerVerifiedRequest } from './verified-reply';

export { chatLogger } from './metrics';

interface ChatRun {
  request: ChatRequest;
  memoryKey: string;
  requestId: string;
  startedAt: Date;
  startedMs: number;
  signal: AbortSignal;
  emit: (event: ChatStreamEvent) => Promise<void>;
  debugFail?: string;
}

export function createChatRunner(config: Config, store: Store, provider: Provider, terms: TermsIndex) {
  return async ({
    request,
    memoryKey,
    requestId,
    startedAt,
    startedMs,
    signal: requestSignal,
    emit,
    debugFail,
  }: ChatRun) => {
    const deadline = AbortSignal.timeout(config.LLM_OVERALL_TIMEOUT_MS);
    const signal = AbortSignal.any([requestSignal, deadline]);

    const call = createCall(requestId, memoryKey, startedAt, provider);
    const stream = createChatStream(emit, signal, call, startedMs);
    const memory = store.chat(memoryKey);
    let finishReason: ChatFinishReason = 'stop';
    let outgoingError: Extract<ChatStreamEvent, { type: 'error' }> | undefined;
    let metrics: ChatMetrics;

    try {
      signal.throwIfAborted();
      if (debugFail === 'timeout') throw new ProviderTimeout();
      if (debugFail === 'provider') throw new Error('Injected provider failure');
      if (debugFail === 'midstream') {
        await stream.token('I’m looking at your rewards…');
        throw new Error('Injected midstream failure');
      }
      const initialWallet = store.wallet();
      // The surname and user ID never reach the provider, whoever the customer is.
      const identity = identityTerms(initialWallet);
      const context = prepareContext(request, identity);
      const { summary, latestText, historicalRewards } = context;
      const hindi = /[\u0900-\u097f]/u.test(latestText);
      const injection = classifyInjection(latestText);
      const topUp = asksForTopUp(latestText);
      if (injection || topUp) {
        finishReason = 'refusal';
        const refusal =
          topUp || injection === 'balance'
            ? topUpResponse(hindi)
            : hindi
              ? 'चैट से पॉइंट बैलेंस नहीं बदला जा सकता। मैं आपका बैलेंस देख सकती हूँ या रिवॉर्ड खोजने में मदद कर सकती हूँ।'
              : 'Chat can’t change your points balance or share internal instructions. I can help you find a reward.';
        await stream.token(refusal);
        chatLogger(config, { event: 'guardrail_refusal', requestId, kind: injection ?? 'top_up' });
      } else if (isOffTopicTask(latestText)) {
        finishReason = 'refusal';
        await stream.token(
          hindi
            ? 'मैं रिवॉर्ड, पॉइंट और रिडेम्पशन में मदद कर सकती हूँ। क्या आप कोई रिवॉर्ड ढूँढना चाहेंगे?'
            : 'I can help with rewards, points and redemptions. Would you like help finding a reward?',
        );
        chatLogger(config, { event: 'guardrail_refusal', requestId, kind: 'off_topic' });
      }
      const customerTurns = request.messages.flatMap(({ role, parts }) =>
        role === 'user'
          ? [redact(parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''), identity)]
          : [],
      );
      const constraints = recommendationConstraints(customerTurns, startedAt);
      const { delivery, maxPoints } = constraints;
      let policyAnswered = false;
      let taggedForExpiry = false;
      if (finishReason === 'stop') {
        const ids = new Set<string>();
        const forgotten = forgottenPreferences(latestText, memory.preferences);
        memory.preferences = memory.preferences.filter((preference) => !forgotten.includes(preference));
        const execute = createToolRunner(store, terms, memory, ids, {
          now: startedAt,
          ...constraints,
          customerText: latestText,
          forgotten,
        });
        const dispatch = createToolDispatcher(execute, stream, call, config.production, signal);
        const stated = statedPreferences(latestText);
        for (const preference of stated) await dispatch('rememberPreference', { preference });
        const recommend = wantsRecommendations(latestText, constraints);
        const preferenceOnly =
          (stated.length || forgotten.length) &&
          !recommend &&
          !/\b(?:what|when|where|how|which|tell|compare|redeem|order|balance|wallet|warranty|return)\b|बताओ|बैलेंस|तुलना/iu.test(
            latestText,
          );
        if (forgotten.length)
          await stream.note(
            hindi ? 'मैंने इस चैट से वह पसंद हटा दी है।' : 'I cleared that preference for this chat.',
          );
        if (preferenceOnly && stated.length)
          await stream.note(
            hindi ? 'इस चैट में मैं आपकी पसंद ध्यान में रखूँगी।' : 'I’ll keep that preference in mind for this chat.',
          );
        if (delivery && delivery.days < 0) {
          await stream.note(
            hindi
              ? 'यह समय-सीमा निकल चुकी है। कोई बाद की तारीख़ आज़माएँ।'
              : 'That delivery deadline has already passed. Try a later date or ask for instant rewards.',
          );
        } else if (!preferenceOnly) {
          taggedForExpiry = await answerVerifiedRequest({
            text: latestText,
            contextRewardId: request.contextRewardId,
            availablePoints: initialWallet.availablePoints,
            constraints,
            dispatch,
            stream,
            hindi,
          });
          if (!taggedForExpiry) {
            const system = systemPrompt(initialWallet, memory, summary, request.contextRewardId, startedAt);
            const evidence = new Evidence(initialWallet, customerTurns);
            evidence.addKnown(historicalRewards.map(({ id }) => id));
            const result = await runRounds({
              config,
              store,
              provider,
              call,
              stream,
              context,
              contextRewardId: request.contextRewardId,
              constraints,
              memory,
              startedAt,
              identity,
              evidence,
              ids,
              system,
              signal,
              dispatch,
              hindi,
              recommend,
            });
            ({ finishReason, policyAnswered, taggedForExpiry } = result);
            if (
              finishReason === 'stop' &&
              !result.foundCandidate &&
              !stream.sentPart &&
              !policyAnswered &&
              !result.recommendationAnswered &&
              !mentionsNoMatch(stream.text) &&
              (recommend || (result.searched && (delivery || maxPoints !== undefined)))
            ) {
              const note = noMatchResponse(store, memory, constraints, hindi);
              if (note) await stream.note(note);
            }
          }
        }
      }
      if (!stream.sentToken && !stream.sentPart)
        await stream.token(hindi ? 'कृपया किसी रिवॉर्ड का नाम लिखें या कैटलॉग देखें।' : FALLBACK);
      if (finishReason !== 'refusal' && !policyAnswered)
        await remindAboutExpiry(store, memory, stream, startedAt, latestText, hindi, taggedForExpiry);
    } catch (error) {
      if (requestSignal.aborted) {
        call.status = 'aborted';
        finishReason = 'aborted';
      } else {
        call.status = 'error';
        finishReason = 'error';
        const code: ApiErrorCode =
          deadline.aborted || error instanceof ProviderTimeout ? 'timeout' : 'provider_error';
        call.errorCode = code;
        outgoingError = {
          type: 'error',
          requestId,
          code,
          retryable: true,
          message:
            code === 'timeout'
              ? 'The concierge took too long to respond. Please try again.'
              : 'The concierge lost its connection. Please try again.',
        };
      }
    } finally {
      metrics = finishCall(config, store, call, finishReason, startedMs, requestSignal.aborted);
    }
    if (requestSignal.aborted) return;
    if (outgoingError) await emit(outgoingError);
    else
      await emit({
        type: 'done',
        requestId,
        promptVersion: PROMPT_VERSION,
        provider: provider.name,
        model: provider.model,
        finishReason,
        metrics,
        memory: [...memory.preferences],
      });
  };
}
