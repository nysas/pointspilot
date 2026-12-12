/**
 * The only place the browser calls fetch for REST endpoints. Components never fetch directly:
 * they use the TanStack Query hooks in src/features/*, which call these functions.
 * Every response is validated with the shared Zod schemas before it reaches the UI.
 */
import type { z } from 'zod';
import type {
  ApiErrorCode,
  CreateRedemptionRequest,
  CreateRedemptionResponse,
  HealthResponse,
  ObservabilityResponse,
  Redemption,
  Reward,
  RewardPage,
  RewardQuery,
} from '../types';
import {
  ApiErrorBodySchema,
  CreateRedemptionResponseSchema,
  DevResetSchema,
  HealthResponseSchema,
  ObservabilityResponseSchema,
  RedemptionListSchema,
  RewardPageSchema,
  RewardSchema,
  UserWalletSchema,
} from './schemas';
import { sessionId } from './session';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly retryAfterMs: number | undefined;

  constructor(status: number, code: ApiErrorCode, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }

  /** Worth offering a "Try again" button for. */
  get retryable(): boolean {
    return this.status === 0 || this.status >= 500 || this.code === 'rate_limited' || this.code === 'timeout';
  }
}

export const OFFLINE_MESSAGE = 'We could not reach PointsPilot. Check your connection and try again.';

/** Turns any non-2xx Response into an ApiError with a friendly message. */
export async function errorFromResponse(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => null);
  const parsed = ApiErrorBodySchema.safeParse(body);
  if (parsed.success) {
    const { code, message, retryAfterMs } = parsed.data.error;
    return new ApiError(res.status, code, message, retryAfterMs);
  }
  return new ApiError(
    res.status,
    res.status === 404 ? 'not_found' : 'internal',
    'Something went wrong on our side. Please try again.',
  );
}

export function apiHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  h.set('x-session-id', sessionId());
  return h;
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  init: RequestInit = {},
): Promise<z.infer<S>> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: apiHeaders(init.headers) });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'internal', OFFLINE_MESSAGE);
  }
  if (!res.ok) throw await errorFromResponse(res);
  const json: unknown = await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    if (import.meta.env.DEV) console.error(`[api] ${path} returned an unexpected shape`, parsed.error.issues);
    throw new ApiError(
      res.status,
      'internal',
      'We got an unexpected answer from the server. Please try again.',
    );
  }
  return parsed.data;
}

/** RewardQuery → "?category=travel&max=20000…" for GET /api/rewards. */
export function rewardQueryToSearch(q: RewardQuery): string {
  const p = new URLSearchParams();
  if (q.query) p.set('query', q.query);
  if (q.category) p.set('category', q.category);
  if (q.minPoints !== undefined) p.set('minPoints', String(q.minPoints));
  if (q.maxPoints !== undefined) p.set('maxPoints', String(q.maxPoints));
  if (q.sort) p.set('sort', q.sort);
  if (q.page) p.set('page', String(q.page));
  if (q.pageSize) p.set('pageSize', String(q.pageSize));
  if (q.ids?.length) p.set('ids', q.ids.join(','));
  if (q.inStock !== undefined) p.set('inStock', String(q.inStock));
  if (q.maxDeliveryDays !== undefined) p.set('maxDeliveryDays', String(q.maxDeliveryDays));
  const s = p.toString();
  return s ? `?${s}` : '';
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  rewards: (q: RewardQuery, signal?: AbortSignal): Promise<RewardPage> =>
    request(`/api/rewards${rewardQueryToSearch(q)}`, RewardPageSchema, { signal }),

  reward: (id: string, signal?: AbortSignal): Promise<Reward> =>
    request(`/api/rewards/${encodeURIComponent(id)}`, RewardSchema, { signal }),

  wallet: (signal?: AbortSignal) => request('/api/wallet', UserWalletSchema, { signal }),

  redemptions: (signal?: AbortSignal): Promise<Redemption[]> =>
    request('/api/redemptions', RedemptionListSchema, { signal }),

  createRedemption: (body: CreateRedemptionRequest, key: string): Promise<CreateRedemptionResponse> =>
    request('/api/redemptions', CreateRedemptionResponseSchema, {
      ...json(body),
      headers: { 'content-type': 'application/json', 'idempotency-key': key },
    }),

  health: (signal?: AbortSignal): Promise<HealthResponse> =>
    request('/api/health', HealthResponseSchema, { signal }),

  observability: (signal?: AbortSignal): Promise<ObservabilityResponse> =>
    request('/api/observability/calls', ObservabilityResponseSchema, { signal }),

  /** Development only (404 in production): restore the seeded wallet and history. */
  devReset: (): Promise<{ ok: true }> => request('/api/dev/reset', DevResetSchema, json({})),
};
