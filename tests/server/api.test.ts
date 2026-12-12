import { describe, expect, it } from 'vitest';
import {
  ApiErrorBodySchema,
  CreateRedemptionResponseSchema,
  HealthResponseSchema,
  RedemptionListSchema,
  RewardPageSchema,
  REWARD_CATEGORIES,
  UserWalletSchema,
} from '../../src/lib/schemas';
import { createApp } from '../../src/server/app';
import { readConfig } from '../../src/server/config';

const config = readConfig({
  NODE_ENV: 'test',
  MOCK_LLM: 'true',
  LOG_LEVEL: 'silent',
  MOCK_TOKEN_DELAY_MS: '0',
});
const appAt = (clock?: () => Date) => createApp({ config, clock });
const post = (app: ReturnType<typeof createApp>, path: string, body: unknown, session?: string) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(session ? { 'x-session-id': session } : {}) },
    body: JSON.stringify(body),
  });

describe('catalogue and wallet API', () => {
  it('paginates, combines filters, and counts matches across categories', async () => {
    const app = appAt();
    const response = await app.request(
      '/api/rewards?query=RUNNING%20fitness&maxPoints=15000&category=fashion&inStock=true&sort=points-asc&pageSize=1',
    );
    const page = RewardPageSchema.parse(await response.json());
    expect(page.items.map((reward) => reward.id)).toEqual(['rw_1054']);
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(page.categoryCounts).toMatchObject({ fashion: 2, electronics: 1, experiences: 1 });
    const hydration = await app.request(
      '/api/rewards?ids=rw_1042,rw_1011,rw_9999&category=travel&pageSize=1&page=2',
    );
    expect(RewardPageSchema.parse(await hydration.json()).items.map((reward) => reward.id)).toEqual([
      'rw_1042',
      'rw_1011',
    ]);
    expect((await app.request('/api/rewards?inStock=maybe')).status).toBe(400);
    expect((await app.request('/api/rewards/rw_9999')).status).toBe(404);
    const health = await app.request('/api/health');
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(HealthResponseSchema.parse(await health.json())).toMatchObject({
      ok: true,
      mock: true,
      promptVersion: 'concierge.v4',
    });
  });

  it('seeds every category, realistic prices and visible out-of-stock rewards', async () => {
    const app = appAt();
    const response = await app.request('/api/rewards?pageSize=60');
    const { items, total } = RewardPageSchema.parse(await response.json());
    expect(total).toBeGreaterThanOrEqual(40);
    expect(items).toHaveLength(total);
    expect(new Set(items.map(({ category }) => category))).toEqual(new Set(REWARD_CATEGORIES));
    expect(Math.min(...items.map(({ pointsCost }) => pointsCost))).toBe(2000);
    expect(Math.max(...items.map(({ pointsCost }) => pointsCost))).toBe(150_000);
    expect(items.filter(({ inStock }) => !inStock).length).toBeGreaterThanOrEqual(3);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('checks existence, stock and funds in order without changing wallet or history', async () => {
    const app = appAt();
    for (const [body, status, code] of [
      [{ rewardId: 'rw_1042', quantity: 0 }, 400, 'bad_request'],
      [{ rewardId: 'rw_1042', quantity: 6 }, 400, 'bad_request'],
      [{ rewardId: 'rw_1042', quantity: 1.5 }, 400, 'bad_request'],
      [{ rewardId: 'rw_9999', quantity: 1 }, 404, 'not_found'],
      [{ rewardId: 'rw_1006', quantity: 5 }, 409, 'out_of_stock'],
      [{ rewardId: 'rw_1042', quantity: 3 }, 409, 'insufficient_points'],
    ] as const) {
      const response = await post(app, '/api/redemptions', body);
      expect(response.status).toBe(status);
      const payload = ApiErrorBodySchema.parse(await response.json());
      expect(payload.error.code).toBe(code);
      if (code === 'insufficient_points') expect(payload.error.message).toMatch(/48,250.*55,500/);
    }
    expect(UserWalletSchema.parse(await (await app.request('/api/wallet')).json()).availablePoints).toBe(
      48_250,
    );
    const history = RedemptionListSchema.parse(await (await app.request('/api/redemptions')).json());
    expect(history.map(({ status }) => status)).toEqual(['confirmed', 'failed', 'confirmed']);
  });

  it('rejects simple cross-origin request bodies and concurrent overspending', async () => {
    const app = appAt();
    const body = { rewardId: 'rw_1042', quantity: 2 };
    const simple = await app.request('/api/redemptions', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: 'https://example.test' },
      body: JSON.stringify(body),
    });
    expect(simple.status).toBe(400);
    const results = await Promise.all([
      post(app, '/api/redemptions', body),
      post(app, '/api/redemptions', body),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await (await app.request('/api/wallet')).json()).toMatchObject({ availablePoints: 11_250 });
    expect(await (await app.request('/api/redemptions')).json()).toHaveLength(4);
  });

  it('removes unused points once they expire and reseeds expiry on reset', async () => {
    let now = new Date('2026-12-10T00:00:00Z');
    const app = appAt(() => now);
    now = new Date('2026-12-31T00:00:00Z');
    for (let read = 0; read < 2; read++)
      expect(await (await app.request('/api/wallet')).json()).toMatchObject({
        availablePoints: 42_250,
        expiringSoon: [],
      });
    await app.request('/api/dev/reset', { method: 'POST' });
    expect(await (await app.request('/api/wallet')).json()).toMatchObject({
      availablePoints: 48_250,
      expiringSoon: [{ points: 6000, expiresOn: '2027-01-21T00:00:00.000Z' }],
    });
  });

  it('spends expiring points first and prepends confirmed history', async () => {
    const app = appAt(() => new Date('2026-12-10T00:00:00Z'));
    const first = await post(app, '/api/redemptions', { rewardId: 'rw_1025', quantity: 1 });
    expect(first.status).toBe(201);
    const a = CreateRedemptionResponseSchema.parse(await first.json());
    expect(a.wallet).toMatchObject({
      availablePoints: 44_450,
      expiringSoon: [{ points: 2200, expiresOn: '2026-12-31T00:00:00.000Z' }],
    });
    const second = await post(app, '/api/redemptions', { rewardId: 'rw_1042', quantity: 2 });
    expect(second.status).toBe(201);
    const b = CreateRedemptionResponseSchema.parse(await second.json());
    expect(b.wallet).toMatchObject({ availablePoints: 7450, expiringSoon: [] });
    expect(b.redemption).toMatchObject({ status: 'confirmed', pointsDebited: 37_000 });
    const history = RedemptionListSchema.parse(await (await app.request('/api/redemptions')).json());
    expect(history.map(({ id }) => id).slice(0, 2)).toEqual([b.redemption.id, a.redemption.id]);
    expect((await app.request('/api/dev/reset', { method: 'POST' })).status).toBe(200);
    expect(UserWalletSchema.parse(await (await app.request('/api/wallet')).json()).availablePoints).toBe(
      48_250,
    );
  });

  it('turns off reset and observability by default in production', async () => {
    const app = createApp({ config: readConfig({ NODE_ENV: 'production', LOG_LEVEL: 'silent' }) });
    expect((await app.request('/api/dev/reset', { method: 'POST' })).status).toBe(404);
    expect((await app.request('/api/observability/calls')).status).toBe(404);
  });
});

describe('chat request controls', () => {
  it('rate limits per session and renews the window after a minute', async () => {
    let now = 0;
    const app = createApp({ config: { ...config, RATE_LIMIT_PER_MIN: 2 }, clock: () => new Date(now) });
    const body = {
      chatId: 'session-test',
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hello' }] }],
    };
    for (const session of ['a', 'a', 'b']) {
      const response = await post(app, '/api/chat', body, session);
      expect(response.status).toBe(200);
      await response.text();
    }
    now = 8000;
    const blocked = await post(app, '/api/chat', body, 'a');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('52');
    expect(ApiErrorBodySchema.parse(await blocked.json()).error).toMatchObject({
      code: 'rate_limited',
      retryAfterMs: 52000,
    });
    now = 60_000;
    const reset = await post(app, '/api/chat', body, 'a');
    expect(reset.status).toBe(200);
    await reset.text();
  });

  it('bounds rotating session IDs from one connected peer', async () => {
    const app = createApp({ config: { ...config, RATE_LIMIT_PER_MIN: 1 } });
    const body = {
      chatId: 'session-test',
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hello' }] }],
    };
    const request = (session: number, address: string) =>
      app.fetch(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-session-id': String(session) },
          body: JSON.stringify(body),
        }),
        { incoming: { socket: { remoteAddress: address } } },
      );
    for (let session = 0; session < 5; session++) {
      const response = await request(session, '192.0.2.1');
      expect(response.status).toBe(200);
      await response.text();
    }
    expect((await request(5, '192.0.2.1')).status).toBe(429);
    const next = await request(6, '192.0.2.2');
    expect(next.status).toBe(200);
    await next.text();
  });

  it('enforces JSON validation and the request body limit before streaming', async () => {
    const app = appAt();
    const malformed = await app.request('/api/chat', { method: 'POST', body: '{' });
    expect(malformed.status).toBe(400);
    expect(ApiErrorBodySchema.parse(await malformed.json()).error.code).toBe('bad_request');
    const oversized = await app.request('/api/chat', { method: 'POST', body: 'a'.repeat(300_000) });
    expect(oversized.status).toBe(400);
    expect(ApiErrorBodySchema.parse(await oversized.json()).error.message).toMatch(/too large/);
  });
});

it('replays concurrent confirmation keys and retains the original wallet snapshot after a later debit', async () => {
  const app = createApp({ config });
  const confirm = (key: string, rewardId: string, quantity: number) =>
    app.request('/api/redemptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ rewardId, quantity }),
    });
  const key = 'redemption_key_abc123';
  const responses = await Promise.all([confirm(key, 'rw_1042', 2), confirm(key, 'rw_1042', 2)]);
  expect(responses.map((response) => response.status)).toEqual([201, 201]);
  const [first, replay] = await Promise.all(
    responses.map(async (response) => CreateRedemptionResponseSchema.parse(await response.json())),
  );
  expect(replay).toMatchObject({
    redemption: first?.redemption,
    wallet: { availablePoints: 11_250 },
    replayed: true,
  });
  expect((await confirm('redemption_key_later', 'rw_1021', 1)).status).toBe(201);
  const recovered = CreateRedemptionResponseSchema.parse(await (await confirm(key, 'rw_1042', 2)).json());
  expect(recovered).toEqual(replay);
  expect(await (await app.request('/api/wallet')).json()).toMatchObject({ availablePoints: 9_250 });
  expect((await confirm(key, 'rw_1042', 1)).status).toBe(409);
  expect((await confirm('short', 'rw_1021', 1)).status).toBe(400);
  expect(await (await app.request('/api/redemptions')).json()).toHaveLength(5);
});

it('rejects the same confirmation key with a changed reward or quantity without a second debit', async () => {
  const app = createApp({ config });
  const confirm = (rewardId: string, quantity: number) =>
    app.request('/api/redemptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'same_confirmation_key' },
      body: JSON.stringify({ rewardId, quantity }),
    });
  expect((await confirm('rw_1042', 1)).status).toBe(201);
  for (const response of await Promise.all([confirm('rw_1042', 2), confirm('rw_1021', 1)])) {
    expect(response.status).toBe(409);
    expect(ApiErrorBodySchema.parse(await response.json()).error.code).toBe('idempotency_conflict');
  }
  expect(await (await app.request('/api/wallet')).json()).toMatchObject({ availablePoints: 29_750 });
  expect(await (await app.request('/api/redemptions')).json()).toHaveLength(4);
});
