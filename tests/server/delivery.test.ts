import { describe, expect, it } from 'vitest';
import { readEvents, transcriptParts } from '../../evals/sse';
import { deliveryLabel } from '../../src/lib/format';
import { RewardPageSchema } from '../../src/lib/schemas';
import { createApp } from '../../src/server/app';
import { getReward } from '../../src/server/catalog';
import { parseDeliveryWindow } from '../../src/server/chat/delivery';
import { readConfig } from '../../src/server/config';
import type { ModelEvent, Provider, ToolCall } from '../../src/server/llm/types';
import type { ChatStreamEvent } from '../../src/types';

const config = readConfig({
  NODE_ENV: 'test',
  MOCK_LLM: 'true',
  MOCK_TOKEN_DELAY_MS: '0',
  LOG_LEVEL: 'silent',
});
// Noon IST on each day. 11 Dec 2026 is a Friday.
const FRIDAY = new Date('2026-12-11T06:30:00Z');
const MONDAY = new Date('2026-12-14T06:30:00Z');
const WEDNESDAY = new Date('2026-12-16T06:30:00Z');
const days = (text: string, now = MONDAY) => parseDeliveryWindow(text, now)?.days;
const complete = (calls: ToolCall[] = []): ModelEvent => ({ type: 'complete', calls, finishReason: 'stop' });
const stub = (stream: Provider['stream']): Provider => ({ name: 'stub', model: 'test-v1', stream });
const ask = async (app: ReturnType<typeof createApp>, text: string) =>
  readEvents(
    await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chatId: 'delivery-chat',
        messages: [{ role: 'user', parts: [{ type: 'text', text }] }],
      }),
    }),
  );
const results = (events: ChatStreamEvent[]) => events.filter((event) => event.type === 'tool_result');

describe('delivery deadlines in IST calendar days', () => {
  it('reads weekday, relative and dated deadlines', () => {
    expect(days('Something that arrives by Friday')).toBe(4);
    expect(days('arrives by Friday', FRIDAY)).toBe(0);
    expect(days('arrives by next Friday', FRIDAY)).toBe(7);
    expect(days('a gift that arrives this week')).toBe(6);
    expect(days('needs to get here by the weekend')).toBe(5);
    expect(days('within 3 days')).toBe(3);
    expect(days('delivered in two weeks')).toBe(14);
    expect(days('can it arrive by tomorrow?')).toBe(1);
    expect(days('delivery the day after tomorrow')).toBe(2);
    expect(days('by 18 Dec')).toBe(4);
    expect(days('before Dec 25th')).toBe(10);
    expect(days('शुक्रवार तक पहुँचने वाला उपहार')).toBe(4);
    expect(days('3 दिन में डिलीवरी')).toBe(3);
  });

  it('distinguishes strict deadlines and skips Sunday when counting working days', () => {
    expect(days('deliver before Friday', WEDNESDAY)).toBe(1);
    expect(days('deliver by Friday', WEDNESDAY)).toBe(2);
    expect(days('deliver before Friday', FRIDAY)).toBe(-1);
    expect(days('arrives before tomorrow', FRIDAY)).toBe(0);
    expect(days('within 3 working days', FRIDAY)).toBe(4);
    expect(days('within 3 calendar days', FRIDAY)).toBe(3);
    expect(days('in less than 3 business days', FRIDAY)).toBe(3);
  });

  it('ignores time phrases about expiry or plans rather than delivery', () => {
    expect(days('My points expire this week')).toBeUndefined();
    expect(days('Something for Sunday brunch')).toBeUndefined();
    expect(days('What can I do today?')).toBeUndefined();
    expect(days('A gift for my mother under 20k points')).toBeUndefined();
  });

  it('switches day at IST midnight, not UTC midnight', () => {
    // 20:00 UTC on Friday is 01:30 on Saturday in India.
    expect(days('arrives by Friday', new Date('2026-12-11T20:00:00Z'))).toBe(6);
    expect(days('arrives by Friday', new Date('2026-12-11T18:00:00Z'))).toBe(0);
  });

  it('agrees with the delivery label on the cards', () => {
    const window = parseDeliveryWindow('arrives by Friday', MONDAY);
    expect(window?.by).toBe('Fri, 18 Dec');
    expect(deliveryLabel(window?.days ?? 0, MONDAY)).toBe('Arrives by Fri, 18 Dec');
  });
});

describe('delivery filtering', () => {
  it('filters the REST catalogue by maxDeliveryDays and validates it', async () => {
    const app = createApp({ config });
    const instant = RewardPageSchema.parse(
      await (await app.request('/api/rewards?maxDeliveryDays=0&pageSize=60')).json(),
    );
    expect(instant.total).toBeGreaterThan(0);
    expect(instant.items.every((reward) => reward.deliveryDays === 0)).toBe(true);
    const all = RewardPageSchema.parse(await (await app.request('/api/rewards?pageSize=60')).json());
    expect(instant.total).toBeLessThan(all.total);
    expect((await app.request('/api/rewards?maxDeliveryDays=-1')).status).toBe(400);
    expect((await app.request('/api/rewards?maxDeliveryDays=61')).status).toBe(400);
  });

  it('turns an arrivesBy date into days and rejects past dates', async () => {
    let round = 0;
    const app = createApp({
      config,
      clock: () => MONDAY,
      provider: stub(async function* () {
        round++;
        yield complete(
          round === 1
            ? [
                { id: 'by-wed', name: 'searchCatalog', input: { arrivesBy: '2026-12-16', limit: 10 } },
                { id: 'past', name: 'searchCatalog', input: { arrivesBy: '2026-12-01' } },
              ]
            : [],
        );
      }),
    });
    const events = await ask(app, 'Show me rewards');
    const dateCalls = events.flatMap((event) =>
      event.type === 'tool_call' &&
      event.name === 'searchCatalog' &&
      typeof event.input === 'object' &&
      event.input &&
      'arrivesBy' in event.input
        ? [event.id]
        : [],
    );
    const [byWednesday, past] = results(events).filter(({ id }) => dateCalls.includes(id));
    expect(byWednesday?.ok).toBe(true);
    const found = byWednesday?.output as { id: string; deliveryDays: number }[];
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((reward) => reward.deliveryDays <= 2)).toBe(true);
    expect(past).toMatchObject({ ok: false, error: expect.stringMatching(/arrivesBy/) });
  });

  it('rejects a recommendation that arrives after the stated deadline', async () => {
    let round = 0;
    const app = createApp({
      config,
      clock: () => MONDAY,
      provider: stub(async function* (request) {
        round++;
        if (round === 1)
          yield complete([{ id: 'fryer', name: 'getRewardDetails', input: { rewardId: 'rw_1042' } }]);
        else if (round === 2)
          yield complete([
            {
              id: 'late',
              name: 'presentRewards',
              input: { rewards: [{ rewardId: 'rw_1042', reason: 'A practical kitchen gift.' }] },
            },
          ]);
        else {
          expect(request.messages.at(-1)).toMatchObject({
            ok: false,
            output: { error: expect.stringMatching(/Tue, 15 Dec.*maxDeliveryDays: 1/) },
          });
          yield { type: 'token', text: 'Checking which options arrive in time.' };
          yield complete();
        }
      }),
    });
    const events = await ask(app, 'I need a kitchen gift that arrives by tomorrow');
    expect(results(events).map(({ name, ok }) => [name, ok])).toEqual([
      ['getWallet', true],
      ['searchCatalog', true],
      ['getRewardDetails', true],
      ['presentRewards', false],
      ['presentRewards', true],
    ]);
    const cards = transcriptParts(events).find((part) => part.type === 'reward_cards');
    expect(cards?.constraints?.deadline).toBe('Tue, 15 Dec');
    expect(cards?.rewardIds.every((id) => (getReward(id)?.deliveryDays ?? Infinity) <= 1)).toBe(true);
    expect(cards?.rewardIds).not.toContain('rw_1042');
  });

  it.each([
    ['Monday', MONDAY, 4],
    ['Wednesday', WEDNESDAY, 2],
  ] as const)('the mock concierge honours "by Friday" asked on a %s', async (_day, now, limit) => {
    const app = createApp({ config, clock: () => now });
    const events = await ask(app, 'Something under 10k points that arrives by Friday');
    const search = events.find((event) => event.type === 'tool_call' && event.name === 'searchCatalog');
    expect(search).toMatchObject({ input: { maxPoints: 9_999, maxDeliveryDays: limit } });
    const cards = transcriptParts(events).find((part) => part.type === 'reward_cards');
    expect(cards?.rewardIds.length).toBeGreaterThanOrEqual(2);
    for (const id of cards?.rewardIds ?? []) {
      expect(getReward(id)?.deliveryDays).toBeLessThanOrEqual(limit);
      expect(getReward(id)?.pointsCost).toBeLessThan(10_000);
    }
    // The 3-day speaker arrives on Saturday when asked on Wednesday.
    if (limit === 2) expect(cards?.rewardIds).not.toContain('rw_1014');
  });
});
