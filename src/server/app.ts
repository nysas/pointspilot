import { randomUUID } from 'node:crypto';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { streamSSE } from 'hono/streaming';
import type { MiddlewareHandler } from 'hono';
import {
  ChatRequestSchema,
  CreateRedemptionRequestSchema,
  REWARD_ID,
  RewardQuerySchema,
} from '../lib/schemas';
import type { ApiErrorBody, ApiErrorCode, HealthResponse } from '../types';
import { getReward, rewardPage } from './catalog';
import { PROMPT_VERSION } from './chat/context';
import { chatLogger, createChatRunner } from './chat/run';
import { readConfig } from './config';
import type { Config } from './config';
import { createProvider } from './llm';
import type { Provider } from './llm/types';
import { createTermsIndex } from './rag';
import { createStore } from './store';
import type { Clock, Store } from './store';

const MAX_BODY = 256 * 1024;
const WINDOW_MS = 60_000;

interface AppDependencies {
  config?: Config;
  provider?: Provider;
  clock?: Clock;
  store?: Store;
  staticFiles?: MiddlewareHandler<AppEnvironment>;
  /** CSP sources ('sha256-…') for inline scripts in the served index.html. */
  scriptHashes?: string[];
}

interface ChatTiming {
  requestId: string;
  startedAt: Date;
  startedMs: number;
}

type AppEnvironment = { Variables: { chatTiming: ChatTiming } };

function error(code: ApiErrorCode, message: string, retryAfterMs?: number): ApiErrorBody {
  return { error: { code, message, retryAfterMs } };
}

async function requestJson(request: Request): Promise<unknown> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') return undefined;
  return request.json().catch(() => undefined);
}

export function createApp({
  config = readConfig(),
  provider = createProvider(config),
  clock = () => new Date(),
  store = createStore(clock),
  staticFiles,
  scriptHashes = [],
}: AppDependencies = {}) {
  const app = new Hono<AppEnvironment>();
  const buckets = new Map<string, { count: number; until: number }>();
  const runChat = createChatRunner(config, store, provider, createTermsIndex(config));

  app.use(
    '*',
    secureHeaders({
      // Everything is same-origin: scripts, styles, self-hosted fonts, images, the SSE stream.
      // Inline style attributes are allowed (React and the animation libraries set them).
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...scriptHashes],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        mediaSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    }),
  );
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  // gzip JSON responses. The chat stream is never compressed, so its events flush one by one.
  const compressJson = compress();
  app.use('/api/*', (c, next) => (c.req.path === '/api/chat' ? next() : compressJson(c, next)));
  app.onError(() => appError('internal', 'Something went wrong. Please try again.', 500));
  app.notFound(() =>
    appError('not_found', 'This page is unavailable. Check the address and try again.', 404),
  );

  function appError(code: ApiErrorCode, message: string, status: 404 | 500) {
    return Response.json(error(code, message), { status });
  }

  if (config.production && staticFiles) {
    app.use('*', async (c, next) => {
      if (c.req.path === '/api' || c.req.path.startsWith('/api/')) return next();
      return staticFiles(c, next);
    });
  }

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      provider: provider.name,
      model: provider.model,
      mock: provider.name === 'mock',
      promptVersion: PROMPT_VERSION,
    } satisfies HealthResponse),
  );
  app.get('/api/rewards', (c) => {
    const query = RewardQuerySchema.safeParse(c.req.query());
    if (!query.success)
      return c.json(error('bad_request', 'Check your catalogue filters and try again.'), 400);
    return c.json(rewardPage(query.data));
  });
  app.get('/api/rewards/:id', (c) => {
    const id = c.req.param('id');
    const reward = REWARD_ID.test(id) ? getReward(id) : undefined;
    return reward
      ? c.json(reward)
      : c.json(
          error('not_found', 'This reward is unavailable. Browse the catalogue for another option.'),
          404,
        );
  });
  app.get('/api/wallet', (c) => c.json(store.wallet()));
  app.get('/api/redemptions', (c) => c.json(store.history()));

  app.use('/api/chat', async (c, next) => {
    if (c.req.method !== 'POST') return next();
    const requestId = randomUUID();
    c.set('chatTiming', { requestId, startedAt: clock(), startedMs: performance.now() });
    c.header('x-request-id', requestId);
    chatLogger(config, { event: 'chat_request', requestId });
    await next();
    if (c.res.status >= 400)
      chatLogger(config, { event: 'chat_rejected', requestId, statusCode: c.res.status });
  });

  const limitBody = bodyLimit({
    maxSize: MAX_BODY,
    onError: (c) =>
      c.json(
        error('bad_request', 'This request is too large. Start a new chat or send a shorter message.'),
        400,
      ),
  });

  app.post('/api/redemptions', limitBody, async (c) => {
    const parsed = CreateRedemptionRequestSchema.safeParse(await requestJson(c.req.raw));
    if (!parsed.success)
      return c.json(error('bad_request', 'Choose a reward and a quantity from 1 to 5.'), 400);
    const key = c.req.header('idempotency-key');
    if (!CreateRedemptionRequestSchema.shape.idempotencyKey.safeParse(key).success)
      return c.json(error('bad_request', 'The confirmation reference is invalid.'), 400);
    const result = store.redeem(parsed.data, key);
    if (result.status !== 201) return c.json(error(result.code, result.message), result.status);
    return c.json(
      { redemption: result.redemption, wallet: result.wallet, ...(result.replayed && { replayed: true }) },
      201,
    );
  });
  app.get('/api/observability/calls', (c) =>
    config.observability
      ? c.json(store.observability())
      : c.json(error('not_found', 'Call metrics are disabled on this server.'), 404),
  );
  app.post('/api/dev/reset', (c) => {
    if (config.production) return c.json(error('not_found', 'This action is unavailable.'), 404);
    store.reset();
    buckets.clear();
    return c.json({ ok: true });
  });

  app.post('/api/chat', limitBody, async (c) => {
    const { requestId, startedAt, startedMs } = c.get('chatTiming');
    const session = c.req.header('x-session-id')?.trim().slice(0, 128);
    let ip: string | undefined;
    try {
      ip = getConnInfo(c).remote.address;
    } catch {
      /* Direct in-process requests have no TCP peer. */
    }
    const key = session ? `session:${session}` : `ip:${ip ?? 'unknown'}`;
    const now = startedAt.getTime();
    for (const [bucketKey, bucket] of buckets) if (bucket.until <= now) buckets.delete(bucketKey);
    const limits = [{ key, max: config.RATE_LIMIT_PER_MIN }];
    if (ip) limits.push({ key: `peer:${ip}`, max: 5 * config.RATE_LIMIT_PER_MIN });
    const limited = limits
      .map(({ key, max }) => ({ bucket: buckets.get(key), max }))
      .find(({ bucket, max }) => bucket && bucket.count >= max);
    if (limited?.bucket) {
      const retryAfterMs = limited.bucket.until - now;
      c.header('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
      return c.json(
        error('rate_limited', 'You’ve sent several messages. Wait a moment and try again.', retryAfterMs),
        429,
      );
    }
    for (const { key } of limits) {
      const bucket = buckets.get(key) ?? { count: 0, until: now + WINDOW_MS };
      bucket.count++;
      buckets.set(key, bucket);
    }

    const parsed = ChatRequestSchema.safeParse(await requestJson(c.req.raw));
    if (!parsed.success) {
      const issue = parsed.error.issues.find((entry) => entry.code === 'custom');
      return c.json(
        error('bad_request', issue?.message ?? 'Check your chat message or start a new conversation.'),
        400,
      );
    }
    const controller = new AbortController();
    const signal = AbortSignal.any([c.req.raw.signal, controller.signal]);
    const debugFail = config.production ? undefined : c.req.header('x-debug-fail');
    c.header('X-Accel-Buffering', 'no');
    return streamSSE(c, async (stream) => {
      stream.onAbort(() => controller.abort());
      if (stream.aborted) controller.abort();
      await runChat({
        request: parsed.data,
        memoryKey: JSON.stringify([key, parsed.data.chatId]),
        requestId,
        startedAt,
        startedMs,
        signal,
        debugFail,
        emit: (event) =>
          stream.writeSSE({ event: event.type, data: JSON.stringify(event) }).then(() => undefined),
      });
    });
  });

  return app;
}
