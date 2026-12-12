import { TOOL_LABELS } from '../types/tool-labels';
/**
 * Zod schemas shared by the browser and the server.
 * - The server validates every request body, query and tool input from the model with these.
 * - The browser validates every response and SSE event with these before rendering.
 * - Structured output from the model (presentRewards, presentComparison) is validated here.
 * Each schema is checked against its hand-written type in src/types (the `satisfies` lines).
 */
import { z } from 'zod';
import type {
  ApiErrorBody,
  ChatPart,
  ChatRequest,
  ChatStreamEvent,
  CreateRedemptionRequest,
  CreateRedemptionResponse,
  HealthResponse,
  LlmCallRecord,
  ObservabilityResponse,
  Redemption,
  RedemptionReceipt,
  Reward,
  RewardCategory,
  RewardPage,
  RewardQuery,
  RewardSort,
  ToolName,
  UserWallet,
} from '../types';

// ── Limits (one place, used by both sides) ──────────────────────────

export const LIMITS = {
  messageChars: 2000,
  historyMessages: 40,
  chatBodyBytes: 240 * 1024,
  historyParts: 12,
  rewardAnchorGroups: 12,
  searchLimitMax: 10,
  searchLimitDefault: 6,
  quantityMax: 5,
  pageSizeDefault: 24,
  pageSizeMax: 60,
  presentRewardsMin: 1,
  presentRewardsMax: 4,
  compareMin: 2,
  compareMax: 4,
  comparisonRowsMax: 8,
  reasonChars: 140,
  cellChars: 80,
  preferenceChars: 80,
  preferencesMax: 8,
  chatRequestsPerMinute: 20,
  deliveryDaysMax: 60,
  expiryWindowDays: 30,
  expiryWindowDaysMax: 90,
} as const;

export const REWARD_ID = /^rw_\d{4}$/;
const rewardId = z.string().regex(REWARD_ID, 'Reward IDs look like rw_1042');

// ── Domain ──────────────────────────────────────────────────────────

export const REWARD_CATEGORIES = [
  'travel',
  'electronics',
  'dining',
  'gift-cards',
  'home',
  'fashion',
  'experiences',
] as const satisfies readonly RewardCategory[];

export const RewardCategorySchema = z.enum(REWARD_CATEGORIES);

export const REWARD_SORTS = [
  'featured',
  'points-asc',
  'points-desc',
  'value',
  'name',
] as const satisfies readonly RewardSort[];

export const RewardSortSchema = z.enum(REWARD_SORTS);

export const RewardSchema = z.object({
  id: rewardId,
  name: z.string().min(1),
  brand: z.string().min(1),
  category: RewardCategorySchema,
  pointsCost: z.number().int().positive(),
  cashValueInr: z.number().nonnegative(),
  imageUrl: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  inStock: z.boolean(),
  deliveryDays: z.number().int().nonnegative(),
}) satisfies z.ZodType<Reward>;

export const UserWalletSchema = z.object({
  userId: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  availablePoints: z.number().int().nonnegative(),
  expiringSoon: z.array(z.object({ points: z.number().int().positive(), expiresOn: z.string() })),
}) satisfies z.ZodType<UserWallet>;

export const RedemptionSchema = z.object({
  id: z.string(),
  rewardId,
  rewardName: z.string(),
  quantity: z.number().int().positive(),
  pointsDebited: z.number().int().nonnegative(),
  status: z.enum(['pending', 'confirmed', 'failed']),
  createdAt: z.string(),
}) satisfies z.ZodType<Redemption>;

export const RedemptionReceiptSchema = z.object({
  reference: z.string(),
  quantity: z.number().int().positive(),
  pointsDebited: z.number().int().positive(),
  balanceBefore: z.number().int().nonnegative(),
  balanceAfter: z.number().int().nonnegative(),
}) satisfies z.ZodType<RedemptionReceipt>;

// ── Chat parts ──────────────────────────────────────────────────────

export const TextPartSchema = z.object({ type: z.literal('text'), text: z.string() });

export const RewardCardsPartSchema = z.object({
  type: z.literal('reward_cards'),
  rewardIds: z.array(rewardId).min(1).max(LIMITS.presentRewardsMax),
  reasons: z.record(z.string(), z.string().max(LIMITS.reasonChars * 2)),
  constraints: z
    .object({
      maxPoints: z.number().int().nonnegative().optional(),
      deadline: z.string().max(40).optional(),
      preferences: z.array(z.string().max(LIMITS.preferenceChars)).max(LIMITS.preferencesMax),
    })
    .optional(),
});

export const ComparisonPartSchema = z.object({
  type: z.literal('comparison'),
  rewardIds: z.array(rewardId).min(LIMITS.compareMin).max(LIMITS.compareMax),
  rows: z
    .array(
      z.object({ label: z.string().min(1).max(40), values: z.array(z.string().max(LIMITS.cellChars * 2)) }),
    )
    .max(LIMITS.comparisonRowsMax * 2),
});

export const RedemptionProposalPartSchema = z.object({
  type: z.literal('redemption_proposal'),
  rewardId,
  quantity: z.number().int().min(1).max(LIMITS.quantityMax),
  pointsAfter: z.number().int().nonnegative(),
});

export const ChatPartSchema = z.discriminatedUnion('type', [
  TextPartSchema,
  RewardCardsPartSchema,
  ComparisonPartSchema,
  RedemptionProposalPartSchema,
]) satisfies z.ZodType<ChatPart>;

export const RichPartSchema = z.discriminatedUnion('type', [
  RewardCardsPartSchema,
  ComparisonPartSchema,
  RedemptionProposalPartSchema,
]);

// ── REST requests and responses ─────────────────────────────────────

const optionalInt = z.coerce.number().int().nonnegative().optional();

/** Parses GET /api/rewards query strings (all values arrive as strings). */
export const RewardQuerySchema = z.object({
  query: z.string().trim().max(80).optional(),
  category: RewardCategorySchema.optional(),
  minPoints: optionalInt,
  maxPoints: optionalInt,
  sort: RewardSortSchema.optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(LIMITS.pageSizeMax).optional(),
  ids: z
    .preprocess(
      (v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v),
      z.array(rewardId).max(LIMITS.pageSizeMax),
    )
    .optional(),
  inStock: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(),
  maxDeliveryDays: z.coerce.number().int().nonnegative().max(LIMITS.deliveryDaysMax).optional(),
}) satisfies z.ZodType<RewardQuery, unknown>;

export const RewardPageSchema = z.object({
  items: z.array(RewardSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  categoryCounts: z.record(RewardCategorySchema, z.number().int().nonnegative()),
}) satisfies z.ZodType<RewardPage>;

export const RedemptionIdempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);

export const CreateRedemptionRequestSchema = z.object({
  rewardId,
  quantity: z.number().int().min(1).max(LIMITS.quantityMax),
  idempotencyKey: RedemptionIdempotencyKeySchema.optional(),
}) satisfies z.ZodType<CreateRedemptionRequest>;

export const CreateRedemptionResponseSchema = z.object({
  redemption: RedemptionSchema,
  wallet: UserWalletSchema,
  replayed: z.boolean().optional(),
}) satisfies z.ZodType<CreateRedemptionResponse>;

export const RedemptionListSchema = z.array(RedemptionSchema);

export const ApiErrorCodeSchema = z.enum([
  'bad_request',
  'not_found',
  'insufficient_points',
  'out_of_stock',
  'idempotency_conflict',
  'rate_limited',
  'timeout',
  'provider_error',
  'internal',
]);

export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    retryAfterMs: z.number().optional(),
  }),
}) satisfies z.ZodType<ApiErrorBody>;

// ── Chat request and stream events ──────────────────────────────────

export const TOOL_NAMES = Object.keys(TOOL_LABELS) as ToolName[];
export const ToolNameSchema = z.enum(TOOL_NAMES);

/** History parts from the client are untrusted: same shapes, tighter text limits. */
const HistoryMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  parts: z.array(ChatPartSchema).max(LIMITS.historyParts),
});

export const ChatRequestSchema = z
  .object({
    chatId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
    messages: z.array(HistoryMessageSchema).min(1).max(LIMITS.historyMessages),
    contextRewardId: rewardId.optional(),
    rewardAnchors: z
      .array(z.array(rewardId).min(1).max(LIMITS.presentRewardsMax))
      .max(LIMITS.rewardAnchorGroups)
      .optional(),
  })
  .superRefine((req, ctx) => {
    const last = req.messages.at(-1);
    if (!last || last.role !== 'user') {
      ctx.addIssue({ code: 'custom', message: 'The last message must be from the user.' });
      return;
    }
    const text = last.parts
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join('');
    if (!text.trim()) ctx.addIssue({ code: 'custom', message: 'The message is empty.' });
    if (text.length > LIMITS.messageChars)
      ctx.addIssue({ code: 'custom', message: `Keep messages under ${LIMITS.messageChars} characters.` });
  }) satisfies z.ZodType<ChatRequest>;

export const ChatMetricsSchema = z.object({
  ttftMs: z.number().nullable(),
  firstTokenMs: z.number().nullable().optional(),
  firstContentMs: z.number().nullable().optional(),
  totalMs: z.number(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  tokenSource: z.enum(['estimated', 'measured', 'mixed']).optional(),
  retryAttempts: z.number().int().nonnegative().optional(),
});

export const ChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('token'), text: z.string() }),
  z.object({ type: z.literal('tool_call'), id: z.string(), name: ToolNameSchema, input: z.unknown() }),
  z.object({
    type: z.literal('tool_result'),
    id: z.string(),
    name: ToolNameSchema,
    ok: z.boolean(),
    output: z.unknown().optional(),
    error: z.string().optional(),
    ms: z.number(),
  }),
  z.object({ type: z.literal('part'), part: RichPartSchema }),
  z.object({
    type: z.literal('done'),
    requestId: z.string(),
    promptVersion: z.string(),
    provider: z.string(),
    model: z.string(),
    finishReason: z.enum(['stop', 'aborted', 'max_tokens', 'refusal', 'error']),
    metrics: ChatMetricsSchema,
    memory: z.array(z.string()),
  }),
  z.object({
    type: z.literal('error'),
    requestId: z.string(),
    code: ApiErrorCodeSchema,
    message: z.string(),
    retryable: z.boolean(),
  }),
]) satisfies z.ZodType<ChatStreamEvent>;

// ── Tool inputs from the model (untrusted: validated on the server) ──

export const SearchCatalogInputSchema = z
  .object({
    query: z.string().trim().max(80).optional(),
    category: RewardCategorySchema.optional(),
    minPoints: z.number().int().nonnegative().optional(),
    maxPoints: z.number().int().positive().optional(),
    /** Calendar days from today (IST). 0 keeps instant rewards only. */
    maxDeliveryDays: z.number().int().nonnegative().max(LIMITS.deliveryDaysMax).optional(),
    /** A deadline as an IST date; the server converts it to calendar days. */
    arrivesBy: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date')
      .optional(),
    limit: z.number().int().min(1).max(LIMITS.searchLimitMax).optional(),
  })
  .strict();

export const GetRewardDetailsInputSchema = z.object({ rewardId: z.string().max(32) }).strict();

export const GetWalletInputSchema = z.object({}).strict();

export const ProposeRedemptionInputSchema = z
  .object({ rewardId: z.string().max(32), quantity: z.number().int().min(1).max(LIMITS.quantityMax) })
  .strict();

/** Structured output: reward recommendations. Grounded against tool results on the server. */
export const PresentRewardsInputSchema = z
  .object({
    rewards: z
      .array(z.object({ rewardId, reason: z.string().optional().catch(undefined) }).strict())
      .min(LIMITS.presentRewardsMin)
      .max(LIMITS.presentRewardsMax),
  })
  .strict();

/** Structured output: comparison table. Factual rows are rebuilt from catalogue data on the server. */
export const PresentComparisonInputSchema = z
  .object({
    rewardIds: z.array(rewardId).min(LIMITS.compareMin).max(LIMITS.compareMax),
    rows: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(40),
            values: z.array(z.string().trim().max(LIMITS.cellChars)),
          })
          .strict(),
      )
      .max(LIMITS.comparisonRowsMax),
  })
  .strict()
  .superRefine((v, ctx) => {
    v.rows.forEach((row, i) => {
      if (row.values.length !== v.rewardIds.length)
        ctx.addIssue({ code: 'custom', path: ['rows', i, 'values'], message: 'One value per reward.' });
    });
  });

export const SearchTermsInputSchema = z
  .object({ query: z.string().trim().min(2).max(200), rewardId: rewardId.optional() })
  .strict();

export const RememberPreferenceInputSchema = z
  .object({ preference: z.string().trim().min(2).max(LIMITS.preferenceChars) })
  .strict();

/** Find one reward or a pair that spends the points expiring soon with the least left over. */
export const FindExpiryRescueInputSchema = z
  .object({ withinDays: z.number().int().min(1).max(LIMITS.expiryWindowDaysMax).optional() })
  .strict();

// ── Observability and health ────────────────────────────────────────

export const LlmCallRecordSchema = z.object({
  requestId: z.string(),
  chatId: z.string(),
  startedAt: z.string(),
  promptVersion: z.string(),
  provider: z.string(),
  model: z.string(),
  status: z.enum(['ok', 'error', 'aborted']),
  errorCode: ApiErrorCodeSchema.optional(),
  ttftMs: z.number().nullable(),
  firstTokenMs: z.number().nullable().optional(),
  firstContentMs: z.number().nullable().optional(),
  totalMs: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  rounds: z.number(),
  tokenSource: z.enum(['estimated', 'measured', 'mixed']).optional(),
  retryAttempts: z.number().int().nonnegative().optional(),
  toolCalls: z.array(z.object({ name: ToolNameSchema, ok: z.boolean(), ms: z.number() })),
  validationRetries: z.number(),
  grounding: z
    .object({
      redactedFigures: z.number().int().nonnegative(),
      unverifiedNames: z.number().int().nonnegative(),
    })
    .optional(),
}) satisfies z.ZodType<LlmCallRecord>;

export const ObservabilityResponseSchema = z.object({
  calls: z.array(LlmCallRecordSchema),
  totals: z.object({
    calls: z.number(),
    errors: z.number(),
    avgTtftMs: z.number().nullable(),
    totalTokens: z.number(),
  }),
}) satisfies z.ZodType<ObservabilityResponse>;

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  provider: z.string(),
  model: z.string(),
  mock: z.boolean(),
  promptVersion: z.string(),
}) satisfies z.ZodType<HealthResponse>;

/** POST /api/dev/reset (development only). */
export const DevResetSchema = z.object({ ok: z.literal(true) });
