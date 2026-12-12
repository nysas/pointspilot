import OpenAI from 'openai';
import type { Config } from '../config';
import type { RewardCategory } from '../../types';
import { passages, POLICY_REVISION } from './corpus';
import { policyCategory, policyIntent } from './intent';

type Embed = (texts: string[], signal?: AbortSignal) => Promise<number[][]>;

function localEmbedding(text: string) {
  const bins = Array<number>(512).fill(0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    if (word.length < 3) continue;
    const padded = `^${word}$`;
    const grams = [word, ...Array.from({ length: padded.length - 2 }, (_, i) => padded.slice(i, i + 3))];
    grams.forEach((gram, index) => {
      let hash = 2166136261;
      for (const char of gram) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
      const bin = (hash >>> 0) % bins.length;
      bins[bin] = (bins[bin] ?? 0) + (index === 0 ? 3 : 1);
    });
  }
  return bins;
}

function normalized(values: number[]) {
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return magnitude ? values.map((value) => value / magnitude) : values;
}

export function createTermsIndex(config: Config) {
  const client =
    config.provider !== 'mock' && config.EMBEDDINGS_PROVIDER === 'openai' && config.OPENAI_API_KEY
      ? new OpenAI({ apiKey: config.OPENAI_API_KEY, maxRetries: 1, timeout: config.LLM_TIMEOUT_MS })
      : undefined;
  const local: Embed = async (texts) => texts.map(localEmbedding);
  const remote: Embed = async (texts, signal) => {
    if (!client) return local(texts);
    const result = await client.embeddings.create(
      { model: 'text-embedding-3-small', input: texts },
      { signal },
    );
    return result.data.sort((a, b) => a.index - b.index).map(({ embedding }) => embedding);
  };
  const corpus = passages.map(({ title, text }) => `${title}. ${text}`);
  let remoteIndex: Promise<number[][]> | undefined;
  const localIndex = corpus.map((text) => normalized(localEmbedding(text)));

  const termsIn = (text: string) =>
    new Set(
      (text.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [])
        .filter(
          (term) =>
            !/^(?:what|when|does|with|about|from|could|policy|terms|reward|please|catalogue|find|this|that|tell|have)$/u.test(
              term,
            ),
        )
        .map((term) => term.replace(/(?:ing|ed|s)$/u, '')),
    );
  const passageTerms = corpus.map(termsIn);
  return {
    async search(query: string, category: RewardCategory | undefined, signal: AbortSignal, question = query) {
      signal.throwIfAborted();
      category ??= policyCategory(query);
      const intent = policyIntent(question) ?? policyIntent(query);
      const cite = (passage: (typeof passages)[number]) => ({
        title: passage.title,
        text: /[\u0900-\u097f]/u.test(question) ? (passage.hindi ?? passage.text) : passage.text,
        revision: POLICY_REVISION,
      });
      if (intent) {
        const exact = passages.find(
          (passage) =>
            (passage.intent === intent || passage.relatedIntent === intent) && passage.category === category,
        );
        const general = passages.find((passage) => passage.intent === intent && !passage.category);
        // A warranty paragraph that refers customers elsewhere is not a returns policy.
        const passage = exact ?? general;
        if (passage) return [cite(passage)];
        // Without a category, a policy specific to the requested subject can still be unambiguous.
        const candidates = passages.filter((candidate) => candidate.intent === intent);
        if (!category && candidates.length === 1 && intent === 'warranty') return candidates.map(cite);
        return [];
      }
      let index = localIndex;
      let input = normalized(localEmbedding(query));
      if (client) {
        try {
          remoteIndex ??= remote(corpus)
            .then((vectors) => vectors.map(normalized))
            .catch((error: unknown) => {
              remoteIndex = undefined;
              throw error;
            });
          const [indexed, [vector]] = await Promise.all([remoteIndex, remote([query], signal)]);
          if (vector) {
            index = indexed;
            input = normalized(vector);
          }
        } catch {
          signal.throwIfAborted();
        }
      }
      const queryTerms = termsIn(query);
      return passages
        .flatMap((passage, i) => {
          if (passage.category && category !== passage.category) return [];
          const score = index[i]?.reduce((sum, value, j) => sum + value * (input[j] ?? 0), 0) ?? 0;
          const overlap = [...queryTerms].filter((term) => passageTerms[i]?.has(term)).length;
          // Require lexical evidence as well as vector similarity. Category boosts only break ties.
          if (score < 0.16 || overlap === 0 || (overlap === 1 && score < 0.25)) return [];
          return [{ passage, score: score + (category && passage.category === category ? 0.08 : 0) }];
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(({ passage }) => cite(passage));
    },
  };
}

export type TermsIndex = ReturnType<typeof createTermsIndex>;
