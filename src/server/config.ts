import { existsSync } from 'node:fs';
import { z } from 'zod';

const flag = z.stringbool();
const positive = z.coerce.number().int().positive();
const timeout = positive.max(2_147_483_647);
const optionalString = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: positive.max(65535).default(8787),
  MOCK_LLM: flag.optional(),
  LLM_PROVIDER: z.enum(['anthropic', 'openai', 'gemini', 'groq', 'ollama', 'mock']).optional(),
  LLM_MODEL: optionalString,
  LLM_TIMEOUT_MS: timeout.default(15_000),
  LLM_OVERALL_TIMEOUT_MS: timeout.optional(),
  LLM_MAX_OUTPUT_TOKENS: positive.default(1024),
  ANTHROPIC_MAX_OUTPUT_TOKENS: positive.default(4096),
  ANTHROPIC_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),
  MOCK_TOKEN_DELAY_MS: z.coerce.number().int().nonnegative().default(18),
  RATE_LIMIT_PER_MIN: positive.default(20),
  OBSERVABILITY: flag.optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  EMBEDDINGS_PROVIDER: z.enum(['local', 'openai']).default('local'),
  ANTHROPIC_API_KEY: optionalString,
  OPENAI_API_KEY: optionalString,
  OPENAI_BASE_URL: optionalString.pipe(z.url({ protocol: /^https?$/u }).optional()),
  GEMINI_API_KEY: optionalString,
  GOOGLE_API_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  OLLAMA_API_KEY: optionalString,
  OLLAMA_BASE_URL: z.url().default('http://127.0.0.1:11434/v1'),
});

const models = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5.4-mini',
  gemini: 'gemini-2.5-flash',
  groq: 'openai/gpt-oss-20b',
  ollama: 'qwen3:8b',
  mock: 'pointspilot-scripted-v1',
};

export function loadEnvFile() {
  if (existsSync('.env')) process.loadEnvFile('.env');
}

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment settings: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  }
  const settings = parsed.data;
  const keys = {
    anthropic: settings.ANTHROPIC_API_KEY,
    openai: settings.OPENAI_API_KEY,
    gemini: settings.GEMINI_API_KEY ?? settings.GOOGLE_API_KEY,
    groq: settings.GROQ_API_KEY,
    ollama: settings.OLLAMA_API_KEY ?? 'ollama',
    mock: undefined,
  };
  const detected = (['anthropic', 'openai', 'gemini', 'groq'] as const).find((name) => keys[name]);
  const selected = settings.LLM_PROVIDER ?? detected;
  const useMock = settings.MOCK_LLM ?? !selected;
  const provider = useMock ? 'mock' : (selected ?? 'anthropic');
  if (provider !== 'mock' && !keys[provider]) throw new Error(`Missing API key for LLM_PROVIDER=${provider}`);

  return {
    ...settings,
    LLM_OVERALL_TIMEOUT_MS: settings.LLM_OVERALL_TIMEOUT_MS ?? Math.min(45_000, settings.LLM_TIMEOUT_MS * 3),
    provider,
    apiKey: keys[provider],
    model: provider === 'mock' ? models.mock : (settings.LLM_MODEL ?? models[provider]),
    production: settings.NODE_ENV === 'production',
    observability: settings.OBSERVABILITY ?? settings.NODE_ENV !== 'production',
  };
}

export type Config = ReturnType<typeof readConfig>;
