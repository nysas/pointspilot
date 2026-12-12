import { LIMITS, ToolNameSchema } from '../../lib/schemas';
import type { ChatFinishReason, LlmCallRecord } from '../../types';
import { getReward, summarizeReward } from '../catalog';
import type { Config } from '../config';
import { estimateModelInput } from '../llm/tool-spec';
import { estimateTokens, type ModelEvent, type ModelMessage, type Provider } from '../llm/types';
import type { ChatMemory, Store } from '../store';
import { followUpQuantity, type recommendationConstraints } from './constraints';
import { type createToolDispatcher, reviseProposal } from './dispatch';
import { CACHEABLE_SYSTEM_PROMPT, type prepareContext } from './context';
import { createGroundingFilter, type Evidence, type Figure } from './grounding';
import { chatLogger } from './metrics';
import { mentionsNoMatch, noMatchResponse } from './no-match';
import { createStreamRedactor, redactValue } from './privacy';
import type { ChatStream } from './stream';
import { respectsPreferences, toolRegistry } from './tools';
import { topicScore } from './topics';
import { presentVerifiedRewards, searchAffordable } from './verified-reply';

const MAX_ROUNDS = 5;
const REFUSAL = 'I can help with rewards, points and redemption questions. What would you like to explore?';
export const FALLBACK = 'I couldn’t verify that selection. Try a reward name or browse the catalogue.';

interface RoundRun {
  config: Config;
  store: Store;
  provider: Provider;
  call: LlmCallRecord;
  stream: ChatStream;
  context: ReturnType<typeof prepareContext>;
  contextRewardId?: string;
  constraints: ReturnType<typeof recommendationConstraints>;
  memory: ChatMemory;
  startedAt: Date;
  identity: readonly string[];
  evidence: Evidence;
  ids: Set<string>;
  system: string;
  signal: AbortSignal;
  dispatch: ReturnType<typeof createToolDispatcher>;
  hindi: boolean;
  recommend: boolean;
}

export async function runRounds({
  config,
  store,
  provider,
  call,
  stream,
  context,
  contextRewardId,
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
}: RoundRun) {
  const { latestText, lastRewardIds, historicalRewards, lastProposal } = context;
  const { delivery, maxPoints, topic, excludeElectronics } = constraints;
  const messages: ModelMessage[] = [...context.messages];
  let finishReason: ChatFinishReason = 'stop';
  let measuredRounds = 0;
  let retryAttempts = 0;
  try {
    const redactedFigures: Figure[] = [];
    let unverifiedNames = 0;
    const invalid = new Set<string>();
    let taggedForExpiry = false;
    let searched = false;
    let foundCandidate = false;
    let policyAnswered = false;
    let recommendationAnswered = false;
    let sentRewardCards = false;
    let providerSearched = false;
    let remainingOutput =
      provider.name === 'anthropic' ? config.ANTHROPIC_MAX_OUTPUT_TOKENS : config.LLM_MAX_OUTPUT_TOKENS;
    const quantity = lastProposal ? followUpQuantity(latestText) : undefined;
    const revision =
      lastProposal && quantity !== undefined ? { rewardId: lastProposal.rewardId, quantity } : undefined;
    if (revision) {
      taggedForExpiry = await reviseProposal(revision, dispatch, stream, hindi);
      return {
        finishReason,
        searched,
        foundCandidate,
        policyAnswered,
        recommendationAnswered,
        taggedForExpiry,
      };
    }

    const wallet = recommend ? await dispatch('getWallet', {}) : undefined;
    const availablePoints = store.wallet().availablePoints;
    const prefetched =
      wallet?.ok && 'availablePoints' in wallet.output && 'expiringSoon' in wallet.output
        ? {
            wallet: wallet.output,
            rewards: (await searchAffordable(dispatch, availablePoints, constraints)).map(summarizeReward),
          }
        : undefined;
    if (prefetched) {
      searched = true;
      foundCandidate = prefetched.rewards.length > 0;
      evidence.addToolOutput(prefetched.wallet);
      evidence.addToolOutput(prefetched.rewards);
      system +=
        '\nVerified catalogue matches for this request (in ranked order): ' +
        JSON.stringify(prefetched.rewards) +
        '\nUse presentRewards to display the matching options. Do not recommend unavailable items in prose.';
    }

    rounds: for (
      let round = 0;
      finishReason === 'stop' && round < MAX_ROUNDS && remainingOutput > 0;
      round++
    ) {
      signal.throwIfAborted();
      call.rounds++;
      let roundText = '';
      let roundShown = '';
      const redactor = createStreamRedactor(identity);
      const grounding = createGroundingFilter(
        evidence,
        (figure) => redactedFigures.push(figure),
        () => {
          unverifiedNames++;
        },
        recommend ? 'hide' : 'label',
      );
      const show = async (text: string) => {
        if (!roundShown.trim() && !text.trim()) {
          roundShown += text;
          return;
        }
        const first = !roundShown.trim();
        roundShown += text;
        if (first && stream.sentToken) await stream.paragraph(text);
        else await stream.token(text);
      };
      const estimatedInput = estimateModelInput(system, messages);
      let complete: Extract<ModelEvent, { type: 'complete' }> | undefined;
      try {
        for await (const event of provider.stream({
          system,
          systemCachePrefix: CACHEABLE_SYSTEM_PROMPT,
          messages,
          signal,
          maxOutputTokens: remainingOutput,
          onRetry: () => {
            retryAttempts++;
          },
          context: {
            latestText,
            lastRewardIds,
            historicalRewards,
            contextRewardId,
            preferences: memory.preferences,
            constraints,
            now: startedAt,
            prefetched,
          },
        })) {
          signal.throwIfAborted();
          if (event.type === 'token') {
            stream.providerToken(event.text);
            roundText += event.text;
            await show(grounding.push(redactor.push(event.text)));
          } else {
            complete = event;
            break;
          }
        }
      } catch (error) {
        if (!signal.aborted) await show(grounding.push(redactor.finish()) + grounding.finish());
        throw error;
      } finally {
        if (complete?.usage && provider.name !== 'mock') measuredRounds++;
        const output =
          complete?.usage?.outputTokens ??
          estimateTokens(roundText + (complete?.calls.length ? JSON.stringify(complete.calls) : ''));
        call.inputTokens += complete?.usage?.inputTokens ?? estimatedInput;
        call.outputTokens += output;
        remainingOutput -= output;
      }
      if (!complete) throw new Error('Provider stream ended without a completion');
      await show(grounding.push(redactor.finish()) + grounding.finish());
      finishReason = complete.finishReason;
      if (finishReason === 'refusal' && !foundCandidate && (!stream.sentToken || provider.name !== 'mock')) {
        const refusal = hindi ? 'मैं रिवॉर्ड, पॉइंट और रिडेम्पशन से जुड़े सवालों में मदद कर सकती हूँ।' : REFUSAL;
        await stream.note(refusal);
      }
      if (finishReason === 'max_tokens') {
        await stream.note(
          hindi
            ? 'जवाब पूरा नहीं हो पाया। कृपया फिर से कोशिश करें।'
            : 'I couldn’t finish that reply. Please try again.',
        );
      }
      if (finishReason !== 'stop' || !complete.calls.length) break;
      // The model sees its reply as the customer did, with unverified figures already replaced.
      messages.push({ role: 'assistant', text: roundShown, calls: complete.calls });

      const failedThisRound = new Set<string>();
      for (const tool of complete.calls) {
        signal.throwIfAborted();
        const parsed = ToolNameSchema.safeParse(tool.name);
        if (!parsed.success) {
          messages.push({
            role: 'tool',
            id: tool.id,
            name: tool.name,
            ok: false,
            output: { error: 'Unknown tool.' },
          });
          continue;
        }
        const name = parsed.data;
        const input = redactValue(tool.input, identity);
        const result = await dispatch(name, input);
        const output = result.ok ? result.output : { error: result.error };
        const spec = toolRegistry[name];
        if (result.ok && spec.evidence) evidence.addToolOutput(output);
        if (result.ok && result.foundCandidate !== undefined) {
          searched = true;
          foundCandidate ||= result.foundCandidate;
          providerSearched = true;
        }
        if (result.ok && spec.expiry) taggedForExpiry = true;
        messages.push({ role: 'tool', name, id: tool.id, ok: result.ok, output });
        if (result.ok && result.foundCandidate === false && topic && !stream.sentPart) {
          const note = noMatchResponse(store, memory, constraints, hindi);
          if (note) {
            if (!mentionsNoMatch(stream.text)) await stream.note(note);
            recommendationAnswered = true;
            break rounds;
          }
        }
        if (result.ok && result.policy) {
          const passage = result.policy[0];
          const support = hindi
            ? 'रिवॉर्ड सहायता के लिए अपने कार्ड के पीछे दिए नंबर पर अपने बैंक को कॉल करें।'
            : 'Call the number on the back of your card and ask your bank for rewards support.';
          const answer = passage
            ? passage.text + '\n\nSource: ' + passage.title + ' · revision ' + passage.revision + '.'
            : (hindi ? 'यह जानकारी नियमों में नहीं मिली। ' : 'I couldn’t find that in the terms. ') + support;
          await stream.note(answer);
          policyAnswered = true;
          break rounds;
        }
        if (result.ok && spec.rendersPart && result.part) {
          await stream.part(result.part);
          sentRewardCards ||= result.part.type === 'reward_cards';
          taggedForExpiry = true;
        }
        if (!result.ok && spec.rendersPart) {
          if (failedThisRound.has(name)) continue;
          failedThisRound.add(name);
          if (invalid.has(name)) {
            // Keep prior valid parts and grounded candidates available for a later turn.
            const alternatives = [...ids]
              .flatMap((id) => {
                const reward = getReward(id);
                return reward?.inStock &&
                  reward.pointsCost <= Math.min(store.wallet().availablePoints, maxPoints ?? Infinity) &&
                  reward.deliveryDays <= (delivery?.days ?? Infinity) &&
                  respectsPreferences(reward, memory.preferences, excludeElectronics) &&
                  topicScore(reward, topic) > 0
                  ? [reward.name]
                  : [];
              })
              .slice(0, 2);
            const fallback = hindi
              ? 'मैं इन विकल्पों की पुष्टि नहीं कर पाई। किसी रिवॉर्ड का नाम लिखें या कैटलॉग देखें।'
              : FALLBACK;
            const next = alternatives.length
              ? hindi
                ? ` आप इनके बारे में पूछ सकते हैं: ${alternatives.join(', ')}।`
                : ` You can ask about ${alternatives.join(' or ')}.`
              : '';
            await stream.note(fallback + next);
            break rounds;
          }
          invalid.add(name);
          call.validationRetries++;
        } else if (result.ok) {
          invalid.delete(name);
        }
      }
      if (round === MAX_ROUNDS - 1 || remainingOutput <= 0) {
        finishReason = 'max_tokens';
        if (!stream.sentToken && !stream.sentPart)
          await stream.token(hindi ? 'कृपया किसी रिवॉर्ड का नाम लिखें या कैटलॉग देखें।' : FALLBACK);
      }
    }

    if (prefetched && !sentRewardCards && !policyAnswered && !recommendationAnswered) {
      const candidates = providerSearched
        ? await searchAffordable(dispatch, store.wallet().availablePoints, constraints)
        : prefetched.rewards;
      const rewardIds = candidates.slice(0, LIMITS.presentRewardsMax).map(({ id }) => id);
      if (await presentVerifiedRewards(dispatch, stream, rewardIds)) {
        taggedForExpiry = true;
        if (finishReason === 'refusal') finishReason = 'stop';
      }
    }

    if (redactedFigures.length || unverifiedNames) {
      call.grounding = { redactedFigures: redactedFigures.length, unverifiedNames };
      chatLogger(
        config,
        {
          event: 'grounding_mismatch',
          requestId: call.requestId,
          redactedFigures: redactedFigures.map(({ kind, value }) => `${kind}:${value}`),
          unverifiedNames,
        },
        'info',
      );
    }

    return {
      finishReason,
      searched,
      foundCandidate,
      policyAnswered,
      recommendationAnswered,
      taggedForExpiry,
    };
  } finally {
    call.retryAttempts = retryAttempts;
    call.tokenSource = !measuredRounds ? 'estimated' : measuredRounds === call.rounds ? 'measured' : 'mixed';
  }
}
