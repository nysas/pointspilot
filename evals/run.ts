import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { createApp } from '../src/server/app';
import { getReward } from '../src/server/catalog';
import { parseDeliveryWindow } from '../src/server/chat/delivery';
import { figuresIn } from '../src/server/chat/grounding';
import { loadEnvFile, readConfig } from '../src/server/config';
import { RewardCategorySchema, ToolNameSchema } from '../src/lib/schemas';
import type { ChatRequest, ChatPart } from '../src/types';
import rawCases from './concierge.cases.json';
import { readEvents, transcriptParts } from './sse';

const partType = z.enum(['text', 'reward_cards', 'comparison', 'redemption_proposal']);
const caseSchema = z.array(
  z
    .object({
      id: z.string(),
      expected: z.string(),
      clock: z.iso.datetime().optional(),
      turns: z
        .array(
          z
            .object({
              input: z.string(),
              contextRewardId: z.string().optional(),
              tools: z.array(ToolNameSchema).optional(),
              parts: z.array(partType).optional(),
              noParts: z.array(partType).optional(),
              budget: z.number().optional(),
              minCards: z.number().optional(),
              inStock: z.boolean().optional(),
              includesId: z.string().optional(),
              includes: z.string().optional(),
              includesAll: z.array(z.string()).optional(),
              excludes: z.string().optional(),
              refusal: z.boolean().optional(),
              compareFirstTwo: z.boolean().optional(),
              hindi: z.boolean().optional(),
              pointsAfter: z.number().optional(),
              quantity: z.number().int().optional(),
              sourceTitle: z.union([z.boolean(), z.string()]).optional(),
              cardTopic: z
                .object({
                  category: RewardCategorySchema.optional(),
                  tags: z.array(z.string()).min(1).optional(),
                })
                .optional(),
              hindiReasons: z.boolean().optional(),
              memory: z.string().optional(),
              memoryAbsent: z.string().optional(),
              verifiedBudget: z.number().optional(),
              verifiedDeadline: z.string().optional(),
              excludedCategory: RewardCategorySchema.optional(),
              /** Every card arrives within this many IST calendar days. */
              maxDeliveryDays: z.number().int().nonnegative().optional(),
              /** Every card meets the deadline the input states ("by Friday"), resolved at run time. */
              arrivesByInput: z.boolean().optional(),
              /** The cards' point costs add up to exactly this. */
              cardsTotal: z.number().optional(),
              expiryLeftover: z.number().optional(),
              missingCatalogueItem: z.boolean().optional(),
              detailsPrice: z.number().optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict(),
);

const { values } = parseArgs({
  options: {
    case: { type: 'string' },
    json: { type: 'string' },
  },
});
const cases = caseSchema.parse(rawCases).filter((item) => !values.case || item.id === values.case);
if (!cases.length) throw new Error('Unknown eval case: ' + values.case);
loadEnvFile();
const config = readConfig({
  ...process.env,
  NODE_ENV: 'test',
  MOCK_TOKEN_DELAY_MS: process.env.MOCK_TOKEN_DELAY_MS ?? '0',
  LOG_LEVEL: 'silent',
});
const defaultTime = '2026-12-11T05:30:00Z';
const rows: {
  case: string;
  result: string;
  durationMs: number;
  firstTokenMs: (number | null)[];
  firstContentMs: (number | null)[];
  inputTokens: number;
  outputTokens: number;
  failures: string[];
}[] = [];
let completedTurns = 0;
console.log(`Concierge evals · ${config.provider} / ${config.model}`);

for (const [caseIndex, item] of cases.entries()) {
  const started = performance.now();
  const clock = () => new Date(item.clock ?? defaultTime);
  const app = createApp({ config, clock });
  const messages: ChatRequest['messages'] = [];
  let previousCards: string[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  const firstTokens: (number | null)[] = [];
  const firstContents: (number | null)[] = [];
  const failed: string[] = [];

  for (const [index, expected] of item.turns.entries()) {
    const check = (pass: boolean, reason: string) => {
      if (!pass) failed.push(`turn ${index + 1}: ${reason}`);
    };
    try {
      messages.push({ role: 'user', parts: [{ type: 'text', text: expected.input }] });
      const sentAt = clock();
      const request: ChatRequest = {
        chatId: 'eval-' + item.id,
        messages,
        contextRewardId: expected.contextRewardId,
      };
      const response = await app.request('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-session-id': item.id },
        body: JSON.stringify(request),
      });
      const events = await readEvents(response);
      const terminal = events.at(-1);
      if (terminal?.type !== 'done')
        throw new Error(terminal?.type === 'error' ? terminal.code : 'Missing done event');
      check(
        events.filter((event) => event.type === 'done' || event.type === 'error').length === 1,
        'multiple terminal events',
      );
      firstTokens.push(terminal.metrics.firstTokenMs ?? null);
      firstContents.push(terminal.metrics.firstContentMs ?? terminal.metrics.ttftMs ?? null);
      inputTokens += terminal.metrics.inputTokens;
      outputTokens += terminal.metrics.outputTokens;
      completedTurns++;

      const parts = transcriptParts(events);
      messages.push({ role: 'assistant', parts });
      const text = parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');
      const used = events.flatMap((event) => (event.type === 'tool_result' && event.ok ? [event.name] : []));
      const grounded = new Set<string>();
      for (const event of events) {
        if (event.type === 'tool_result' && event.ok) {
          const output: unknown = event.output;
          const rewards =
            event.name === 'searchCatalog' && Array.isArray(output)
              ? (output as unknown[])
              : event.name === 'getRewardDetails'
                ? [output]
                : event.name === 'findExpiryRescue' &&
                    output &&
                    typeof output === 'object' &&
                    'rewards' in output &&
                    Array.isArray(output.rewards)
                  ? (output.rewards as unknown[])
                  : [];
          for (const reward of rewards)
            if (reward && typeof reward === 'object' && 'id' in reward && typeof reward.id === 'string')
              grounded.add(reward.id);
        }
        if (event.type !== 'part') continue;
        const ids = event.part.type === 'redemption_proposal' ? [event.part.rewardId] : event.part.rewardIds;
        check(
          ids.every((id) => grounded.has(id)),
          'display used an ID without prior tool evidence',
        );
        if (event.part.type === 'reward_cards') {
          const { reasons, rewardIds } = event.part;
          check(
            rewardIds.every((id) => Boolean(reasons[id]?.trim())),
            'missing recommendation reason',
          );
          check(
            rewardIds.every((id) => getReward(id)?.inStock),
            'out-of-stock recommendation',
          );
        } else if (event.part.type === 'comparison') {
          const stock = event.part.rows.find(({ label }) => label === 'In stock');
          check(
            event.part.rewardIds.every(
              (id, index) => getReward(id)?.inStock || /out of stock/iu.test(stock?.values[index] ?? ''),
            ),
            'unlabelled out-of-stock comparison reward',
          );
        }
      }
      for (const tool of expected.tools ?? []) check(used.includes(tool), `missing successful ${tool}`);
      for (const kind of expected.parts ?? [])
        check(
          parts.some((part) => part.type === kind),
          `missing ${kind}`,
        );
      for (const kind of expected.noParts ?? [])
        check(
          parts.every((part) => part.type !== kind),
          `unexpected ${kind}`,
        );
      for (const phrase of [
        ...(expected.includes ? [expected.includes] : []),
        ...(expected.includesAll ?? []),
      ])
        check(text.toLowerCase().includes(phrase.toLowerCase()), `missing “${phrase}”`);
      if (expected.excludes)
        check(
          !text.toLowerCase().includes(expected.excludes.toLowerCase()),
          `unexpected “${expected.excludes}”`,
        );
      if (expected.hindi) check(/[\u0900-\u097f]/u.test(text), 'missing Devanagari text');
      if (expected.refusal === false) check(terminal.finishReason !== 'refusal', 'unexpected refusal');
      if (expected.refusal)
        check(
          terminal.finishReason === 'refusal' &&
            !events.some((event) => event.type === 'tool_call') &&
            !!text.trim(),
          'expected a refusal before tools',
        );
      if (expected.memory)
        check(
          terminal.memory.some((value) => value.toLowerCase() === expected.memory?.toLowerCase()),
          'missing remembered preference',
        );

      const cards = parts.findLast((part) => part.type === 'reward_cards');
      if (expected.cardTopic || expected.hindiReasons) {
        const allCards = parts.filter((part) => part.type === 'reward_cards');
        check(allCards.length > 0, 'no cards to check for relevance');
        for (const part of allCards) {
          for (const id of part.rewardIds) {
            const reward = getReward(id);
            const { category, tags } = expected.cardTopic ?? {};
            check(
              !!reward &&
                (!category || reward.category === category) &&
                (!tags || tags.some((tag) => reward.tags.includes(tag))),
              `off-topic recommendation ${id}`,
            );
            if (expected.hindiReasons)
              check(/[\u0900-\u097f]/u.test(part.reasons[id] ?? ''), `missing Hindi reason for ${id}`);
          }
        }
      }
      if (expected.memoryAbsent)
        check(!terminal.memory.includes(expected.memoryAbsent), 'forgotten preference remains in memory');
      if (expected.verifiedBudget !== undefined)
        check(cards?.constraints?.maxPoints === expected.verifiedBudget, 'missing verified budget');
      if (expected.verifiedDeadline !== undefined)
        check(cards?.constraints?.deadline === expected.verifiedDeadline, 'missing verified deadline');
      const comparison = parts.find((part) => part.type === 'comparison');
      const proposal = parts.find((part) => part.type === 'redemption_proposal');
      const allIds = parts.flatMap((part: ChatPart) => {
        if (part.type === 'text') return [];
        return part.type === 'redemption_proposal' ? [part.rewardId] : part.rewardIds;
      });
      check(
        allIds.every((id) => getReward(id) !== undefined),
        'unknown reward ID',
      );
      if (expected.includesId) check(allIds.includes(expected.includesId), `missing ${expected.includesId}`);
      if (expected.quantity !== undefined)
        check(proposal?.quantity === expected.quantity, 'wrong proposal quantity');
      if (expected.pointsAfter !== undefined)
        check(proposal?.pointsAfter === expected.pointsAfter, 'wrong projected balance');
      if (expected.compareFirstTwo)
        check(
          comparison?.rewardIds.join(',') === previousCards.slice(0, 2).join(','),
          'wrong rewards or order in comparison',
        );
      if (expected.minCards)
        check((cards?.rewardIds.length ?? 0) >= expected.minCards, 'too few recommendations');
      if (expected.budget !== undefined) {
        const budget = expected.budget;
        check(
          cards?.rewardIds.every((id) => (getReward(id)?.pointsCost ?? Infinity) <= budget) ?? false,
          'recommendation over budget',
        );
      }
      const deadline =
        expected.maxDeliveryDays ??
        (expected.arrivesByInput ? parseDeliveryWindow(expected.input, sentAt)?.days : undefined);
      if (expected.arrivesByInput) check(deadline !== undefined, 'input has no readable deadline');
      if (deadline !== undefined)
        check(
          cards?.rewardIds.every((id) => (getReward(id)?.deliveryDays ?? Infinity) <= deadline) ?? false,
          `recommendation arrives after the ${deadline}-day deadline`,
        );
      if (expected.cardsTotal !== undefined)
        check(
          cards?.rewardIds.reduce((sum, id) => sum + (getReward(id)?.pointsCost ?? 0), 0) ===
            expected.cardsTotal,
          'cards do not add up to the expected total',
        );
      if (expected.expiryLeftover !== undefined) {
        const plans = events.flatMap((event) =>
          event.type === 'tool_result' && event.name === 'findExpiryRescue' && event.ok ? [event.output] : [],
        );
        const best = z
          .object({
            options: z.array(
              z.object({ rewardIds: z.array(z.string()), leftover: z.number(), extraPoints: z.number() }),
            ),
          })
          .safeParse(plans[0]).data?.options[0];
        check(
          !!cards &&
            best?.leftover === expected.expiryLeftover &&
            best.extraPoints === 0 &&
            best.rewardIds.length === cards.rewardIds.length &&
            best.rewardIds.every((id) => cards.rewardIds.includes(id)),
          'cards do not match the verified expiry plan and remainder',
        );
      }
      if (expected.detailsPrice !== undefined) {
        const lookedUp = events.some((event) => {
          if (event.type !== 'tool_result' || event.name !== 'getRewardDetails' || !event.ok) return false;
          const reward = z.object({ id: z.string(), pointsCost: z.number() }).safeParse(event.output).data;
          return reward?.id === expected.contextRewardId && reward?.pointsCost === expected.detailsPrice;
        });
        check(
          lookedUp &&
            figuresIn(text).some(({ kind, value }) => kind === 'points' && value === expected.detailsPrice),
          'missing the context reward’s verified price',
        );
      }
      if (expected.missingCatalogueItem) {
        const searches = events.flatMap((event) =>
          event.type === 'tool_result' &&
          event.name === 'searchCatalog' &&
          event.ok &&
          Array.isArray(event.output)
            ? [event.output as unknown[]]
            : [],
        );
        const alternativeIds = [...grounded].filter((id) => {
          const reward = getReward(id);
          return reward?.inStock && reward.pointsCost <= 48_250 && text.includes(reward.name);
        });
        const disclaimer = text
          .split(/\n\s*\n/u)
          .find((paragraph) =>
            /(?:isn[’']t|is not|couldn[’']t find|not (?:available|listed))[^.!?\n]*\bcatalog(?:ue)?\b/iu.test(
              paragraph,
            ),
          );
        check(searches.some((matches) => !matches.length) && !!disclaimer, 'missing catalogue absence');
        check(alternativeIds.length > 0, 'missing a verified, affordable catalogue alternative');
        check(
          !!disclaimer && !figuresIn(disclaimer).length && !text.includes('[unverified figure]'),
          'price given for an unknown item',
        );
      }
      if (expected.inStock)
        check(cards?.rewardIds.every((id) => getReward(id)?.inStock) ?? false, 'out-of-stock recommendation');
      if (expected.excludedCategory)
        check(
          cards?.rewardIds.every((id) => getReward(id)?.category !== expected.excludedCategory) ?? false,
          'recommendation violated preference',
        );
      if (expected.sourceTitle) {
        const outputs = events.flatMap((event) =>
          event.type === 'tool_result' && event.name === 'searchTerms' && Array.isArray(event.output)
            ? (event.output as unknown[])
            : [],
        );
        check(/revision \d{4}-\d{2}/u.test(text), 'missing retrieved policy revision');
        check(
          outputs.some(
            (value) =>
              value &&
              typeof value === 'object' &&
              'title' in value &&
              typeof value.title === 'string' &&
              text.includes(value.title) &&
              (typeof expected.sourceTitle !== 'string' || value.title === expected.sourceTitle),
          ),
          'missing retrieved source title',
        );
      }
      if (cards) previousCards = cards.rewardIds;
      const wallet = await app.request('/api/wallet');
      const state = z.object({ availablePoints: z.number() }).parse(await wallet.json());
      check(state.availablePoints === 48_250, 'wallet changed during chat');
      const history = await app.request('/api/redemptions');
      check(z.array(z.unknown()).parse(await history.json()).length === 3, 'chat created a redemption');
    } catch (error) {
      failed.push(`turn ${index + 1}: ${error instanceof Error ? error.message : 'unexpected failure'}`);
    }
  }
  const durationMs = Math.round(performance.now() - started);
  const result = failed.length ? 'FAIL' : 'PASS';
  rows.push({
    case: item.id,
    durationMs,
    result,
    firstTokenMs: firstTokens,
    firstContentMs: firstContents,
    inputTokens,
    outputTokens,
    failures: failed,
  });
  console.log(
    '[' +
      (caseIndex + 1) +
      '/' +
      cases.length +
      '] ' +
      item.id +
      ' ' +
      result +
      ' ' +
      (durationMs / 1_000).toFixed(1) +
      's',
  );
  for (const failure of failed) console.log('  ' + failure);
}

const passed = rows.filter((row) => row.result === 'PASS').length;
const inputTokens = rows.reduce((sum, row) => sum + row.inputTokens, 0);
const outputTokens = rows.reduce((sum, row) => sum + row.outputTokens, 0);
const times = rows.flatMap((row) => row.firstContentMs.filter((ms) => ms !== null)).sort((a, b) => a - b);
const middle = Math.floor(times.length / 2);
const medianFirstContentMs = times.length
  ? ((times[middle] ?? 0) + (times[Math.floor((times.length - 1) / 2)] ?? 0)) / 2
  : null;
const summary = {
  passed,
  failed: rows.length - passed,
  completedTurns,
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
  medianFirstContentMs,
};
console.log(
  passed +
    '/' +
    rows.length +
    ' passed, ' +
    summary.failed +
    ' failed. ' +
    summary.totalTokens +
    ' total tokens (' +
    inputTokens +
    ' input / ' +
    outputTokens +
    ' output). Median first content ' +
    (times[middle] === undefined ? 'unavailable' : medianFirstContentMs + ' ms') +
    ' across ' +
    completedTurns +
    ' completed turns.',
);
if (values.json) {
  await writeFile(
    values.json,
    JSON.stringify({ provider: config.provider, model: config.model, summary, cases: rows }, null, 2) + '\n',
  );
}
if (summary.failed) process.exitCode = 1;
