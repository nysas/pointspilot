import type { ToolName } from './tool-labels';
export type { ToolName } from './tool-labels';

/**
 * Shared types: imported by the browser (src/**) and the server (src/server/**).
 * The domain types start from section 07 of the brief. Fields are only ever
 * added, never removed. Runtime validation for every type that crosses the
 * network lives in src/lib/schemas.ts, which is checked against these types.
 */

// ── Domain (brief §07) ──────────────────────────────────────────────

export type RewardCategory =
  'travel' | 'electronics' | 'dining' | 'gift-cards' | 'home' | 'fashion' | 'experiences';

export interface Reward {
  id: string; // e.g. "rw_1042"
  name: string;
  brand: string;
  category: RewardCategory;
  pointsCost: number; // positive integer
  cashValueInr: number;
  imageUrl: string;
  description: string;
  tags: string[];
  inStock: boolean;
  deliveryDays: number;
}

export interface ExpiringPoints {
  points: number;
  expiresOn: string; // ISO date
}

export interface UserWallet {
  userId: string;
  firstName: string;
  availablePoints: number;
  expiringSoon: ExpiringPoints[];
  /** Extension: shown in the wallet header only. Never sent to the model. */
  lastName: string;
}

export type RedemptionStatus = 'pending' | 'confirmed' | 'failed';

export interface Redemption {
  id: string;
  rewardId: string;
  quantity: number;
  pointsDebited: number;
  status: RedemptionStatus;
  createdAt: string;
  /** Extension: snapshot so history still reads well if the catalogue changes. */
  rewardName: string;
}

export interface RecommendationConstraints {
  maxPoints?: number;
  deadline?: string;
  preferences: string[];
}

/** What the concierge can render inside a single assistant message (brief §07). */
export type ChatPart =
  | { type: 'text'; text: string }
  | {
      type: 'reward_cards';
      rewardIds: string[];
      reasons: Record<string, string>;
      constraints?: RecommendationConstraints;
    }
  | { type: 'comparison'; rewardIds: string[]; rows: { label: string; values: string[] }[] }
  | { type: 'redemption_proposal'; rewardId: string; quantity: number; pointsAfter: number };

export type ChatPartType = ChatPart['type'];

// ── REST API (brief §7.1) ───────────────────────────────────────────

export type RewardSort = 'featured' | 'points-asc' | 'points-desc' | 'value' | 'name';

/** GET /api/rewards query. Mirrors the catalogue URL (FR-10). */
export interface RewardQuery {
  query?: string;
  category?: RewardCategory;
  minPoints?: number;
  maxPoints?: number;
  sort?: RewardSort;
  page?: number; // 1-based
  pageSize?: number; // default 24, max 60
  /** Comma-separated in the URL. Used to hydrate chat cards by ID. */
  ids?: string[];
  inStock?: boolean;
  /**
   * Extension: only rewards that arrive within this many IST calendar days (0 = instant only).
   * `deliveryDays <= maxDeliveryDays` means it arrives on or before that date. Max 60.
   */
  maxDeliveryDays?: number;
}

export interface RewardPage {
  items: Reward[];
  total: number;
  page: number;
  pageSize: number;
  /** Counts per category for the current filters, ignoring the category filter. */
  categoryCounts: Record<RewardCategory, number>;
}

export interface CreateRedemptionRequest {
  rewardId: string;
  quantity: number;
}

export interface CreateRedemptionResponse {
  redemption: Redemption;
  wallet: UserWallet;
  replayed?: boolean;
}

export interface RedemptionReceipt {
  readonly reference: string;
  readonly quantity: number;
  readonly pointsDebited: number;
  readonly balanceBefore: number;
  readonly balanceAfter: number;
}

export type ApiErrorCode =
  | 'bad_request'
  | 'not_found'
  | 'insufficient_points' // 409
  | 'out_of_stock' // 409
  | 'idempotency_conflict' // 409
  | 'rate_limited' // 429
  | 'timeout'
  | 'provider_error'
  | 'internal';

/** Every non-2xx JSON response has this body. */
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; retryAfterMs?: number };
}

// ── Chat (POST /api/chat) ───────────────────────────────────────────

/** A message as the client stores it and sends it back as history. */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: ChatPart[];
  createdAt: string;
}

export interface ChatRequest {
  /** Client-generated per conversation. "New chat" makes a new one. */
  chatId: string;
  /** Bounded recent history, oldest first. The last message must be the user’s. */
  messages: Pick<ChatMessage, 'role' | 'parts'>[];
  /** Set when the chat was opened from a reward page (FR-03). */
  contextRewardId?: string;
  /** Previously displayed card groups in display order. IDs are untrusted lookup hints. */
  rewardAnchors?: string[][];
}

export interface ChatMetrics {
  /** Legacy time to first visible content. */
  ttftMs: number | null;
  firstTokenMs?: number | null;
  firstContentMs?: number | null;
  totalMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  tokenSource?: 'estimated' | 'measured' | 'mixed';
  retryAttempts?: number;
}

export type ChatFinishReason = 'stop' | 'aborted' | 'max_tokens' | 'refusal' | 'error';

/**
 * Server-Sent Events from POST /api/chat, in order:
 * any mix of token / tool_call / tool_result / part, then exactly one of done or error.
 * Each SSE frame is `event: <type>\ndata: <JSON of the payload>\n\n`.
 */
export type ChatStreamEvent =
  | { type: 'token'; text: string }
  | { type: 'tool_call'; id: string; name: ToolName; input: unknown }
  | {
      type: 'tool_result';
      id: string;
      name: ToolName;
      ok: boolean;
      output?: unknown;
      error?: string;
      ms: number;
    }
  | { type: 'part'; part: Exclude<ChatPart, { type: 'text' }> }
  | {
      type: 'done';
      requestId: string;
      promptVersion: string;
      provider: string;
      model: string;
      finishReason: ChatFinishReason;
      metrics: ChatMetrics;
      /** Preferences remembered for this chat so far (bonus: in-session memory). */
      memory: string[];
    }
  | {
      type: 'error';
      requestId: string;
      code: ApiErrorCode;
      message: string;
      retryable: boolean;
    };

export type ChatStreamEventType = ChatStreamEvent['type'];

// ── Observability (bonus) ───────────────────────────────────────────

export interface LlmCallRecord {
  requestId: string;
  chatId: string;
  startedAt: string;
  promptVersion: string;
  provider: string;
  model: string;
  status: 'ok' | 'error' | 'aborted';
  errorCode?: ApiErrorCode;
  ttftMs: number | null;
  firstTokenMs?: number | null;
  firstContentMs?: number | null;
  totalMs: number;
  inputTokens: number;
  outputTokens: number;
  /** Model round-trips in this request (tool loop iterations). */
  rounds: number;
  tokenSource?: ChatMetrics['tokenSource'];
  retryAttempts?: number;
  toolCalls: { name: ToolName; ok: boolean; ms: number }[];
  /** Structured outputs that failed validation and were retried or degraded. */
  validationRetries: number;
  /**
   * Extension: free-text grounding. Figures (points, ₹) in model prose that no tool result,
   * the wallet or the customer supplied are redacted; unknown reward-like names are counted.
   */
  grounding?: { redactedFigures: number; unverifiedNames: number };
}

export interface ObservabilityResponse {
  calls: LlmCallRecord[];
  totals: { calls: number; errors: number; avgTtftMs: number | null; totalTokens: number };
}

export interface HealthResponse {
  ok: true;
  provider: string;
  model: string;
  mock: boolean;
  promptVersion: string;
}
