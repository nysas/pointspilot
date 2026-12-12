import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../../src/server/config';
import { anthropicProvider } from '../../src/server/llm/anthropic';
import { openAIProvider } from '../../src/server/llm/openai';
import type { ModelEvent, ModelRequest } from '../../src/server/llm/types';

const { anthropicStream, openAIOptions, openAICreate } = vi.hoisted(() => ({
  anthropicStream: vi.fn(),
  openAIOptions: vi.fn(),
  openAICreate: vi.fn(),
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    static APIConnectionTimeoutError = class extends Error {};
    beta = { messages: { stream: anthropicStream } };
  },
}));
vi.mock('openai', () => ({
  default: class {
    static APIConnectionTimeoutError = class extends Error {};
    chat = { completions: { create: openAICreate } };

    constructor(options: unknown) {
      openAIOptions(options);
    }
  },
}));

const config = readConfig({ MOCK_LLM: 'true' });
const request = (): ModelRequest => ({
  system: 'Stable prompt\nCurrent wallet state',
  systemCachePrefix: 'Stable prompt',
  messages: [{ role: 'user', text: 'Find something for my home' }],
  signal: new AbortController().signal,
  maxOutputTokens: 4096,
  onRetry: vi.fn(),
  context: {
    latestText: 'Find something for my home',
    lastRewardIds: [],
    historicalRewards: [],
    preferences: [],
  },
});
const tool = { id: 'tool-1', name: 'searchCatalog', input: { query: 'air fryer' } };
const nativeTool = { ...tool, type: 'tool_use' };
const thinking = { type: 'thinking', thinking: 'private reasoning', signature: 'fixture-signature' };
const textDeltas = ['Here ', 'you go.'];

function anthropicReply(stop: 'tool_use' | 'max_tokens' | 'refusal' = 'tool_use') {
  return {
    async *[Symbol.asyncIterator]() {
      for (const text of textDeltas)
        yield { type: 'content_block_delta', delta: { type: 'text_delta', text } };
    },
    finalMessage: async () => ({
      stop_reason: stop,
      content: [thinking, nativeTool],
      usage: {
        input_tokens: 20,
        cache_read_input_tokens: 70,
        cache_creation_input_tokens: 10,
        output_tokens: 25,
      },
    }),
  };
}

async function* openAIReply(stop: 'tool_calls' | 'length' | 'content_filter' = 'tool_calls') {
  for (const content of textDeltas) yield { choices: [{ delta: { content } }] };
  yield {
    choices: [
      {
        delta: {
          tool_calls: [{ index: 0, id: tool.id, function: { name: 'search', arguments: '{"query":' } }],
        },
      },
    ],
  };
  yield {
    choices: [
      {
        delta: { tool_calls: [{ index: 0, function: { name: 'Catalog', arguments: '"air fryer"}' } }] },
        finish_reason: stop,
      },
    ],
  };
  yield { choices: [], usage: { prompt_tokens: 100, completion_tokens: 25 } };
}

async function collect(stream: AsyncIterable<ModelEvent>) {
  const events: ModelEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

const providers = [
  {
    name: 'anthropic',
    create: () => anthropicProvider({ ...config, model: 'claude-opus-5-5', ANTHROPIC_EFFORT: 'medium' }),
    api: anthropicStream,
    reply: (mode: 'tools' | 'limit' | 'refusal') =>
      anthropicReply(mode === 'tools' ? 'tool_use' : mode === 'limit' ? 'max_tokens' : 'refusal'),
  },
  {
    name: 'openai-compatible',
    create: () => openAIProvider({ ...config, provider: 'ollama', model: 'fixture' }),
    api: openAICreate,
    reply: (mode: 'tools' | 'limit' | 'refusal') =>
      openAIReply(mode === 'tools' ? 'tool_calls' : mode === 'limit' ? 'length' : 'content_filter'),
  },
];

afterEach(() => vi.resetAllMocks());

it('configures the OpenAI client with a custom endpoint and per-attempt timeout', () => {
  const settings = readConfig({
    MOCK_LLM: 'true',
    OPENAI_BASE_URL: 'http://127.0.0.1:4000/v1',
    LLM_TIMEOUT_MS: '60000',
    LLM_OVERALL_TIMEOUT_MS: '180000',
  });
  openAIProvider({ ...settings, provider: 'openai' });
  expect(openAIOptions).toHaveBeenCalledWith(
    expect.objectContaining({ baseURL: 'http://127.0.0.1:4000/v1', timeout: 60_000, maxRetries: 0 }),
  );
  expect(settings.LLM_OVERALL_TIMEOUT_MS).toBe(180_000);
});

describe.each(providers)('$name SDK stream', ({ create, api, reply }) => {
  it('streams text, assembles tools and reports usage', async () => {
    api.mockImplementation(() => reply('tools'));
    const events = await collect(create().stream(request()));
    expect(events).toEqual([
      ...textDeltas.map((text) => ({ type: 'token', text })),
      {
        type: 'complete',
        finishReason: 'stop',
        calls: [tool],
        usage: { inputTokens: 100, outputTokens: 25 },
      },
    ]);
  });

  it('retries HTTP 429 before emitting anything', async () => {
    api
      .mockImplementationOnce(() => {
        throw Object.assign(new Error('Rate limited'), { status: 429 });
      })
      .mockImplementationOnce(() => reply('tools'));
    const input = request();
    const events = await collect(create().stream(input));
    expect(input.onRetry).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledTimes(2);
    expect(events.filter(({ type }) => type === 'token')).toHaveLength(2);
  });

  it('keeps partial text and discards tools at the token limit', async () => {
    api.mockImplementation(() => reply('limit'));
    const events = await collect(create().stream(request()));
    expect(events[0]).toEqual({ type: 'token', text: textDeltas[0] });
    expect(events.at(-1)).toMatchObject({ type: 'complete', finishReason: 'max_tokens', calls: [] });
  });

  it('discards tool calls on provider refusal', async () => {
    api.mockImplementation(() => reply('refusal'));
    const events = await collect(create().stream(request()));
    expect(events.at(-1)).toMatchObject({ type: 'complete', finishReason: 'refusal', calls: [] });
  });
});

it('caches static Claude instructions and tools, passes effort and reuses signed thinking for tool continuation', async () => {
  anthropicStream.mockImplementation(() => anthropicReply());
  const provider = anthropicProvider({ ...config, model: 'claude-opus-5-5', ANTHROPIC_EFFORT: 'medium' });
  const input = request();
  const events = await collect(provider.stream(input));
  const event = events.at(-1);
  if (event?.type !== 'complete') throw new Error('Missing Claude completion');
  await collect(
    provider.stream({
      ...input,
      messages: [
        ...input.messages,
        { role: 'assistant', text: 'Here you go.', calls: event.calls },
        { role: 'tool', id: tool.id, name: tool.name, ok: true, output: [] },
      ],
    }),
  );
  const first = anthropicStream.mock.calls[0]?.[0];
  expect(first).toMatchObject({
    max_tokens: 4096,
    output_config: { effort: 'medium' },
    system: [
      { type: 'text', text: 'Stable prompt', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: '\nCurrent wallet state' },
    ],
  });
  expect(first.tools.at(-1)).toMatchObject({ cache_control: { type: 'ephemeral' } });
  expect(anthropicStream.mock.calls[1]?.[0].messages).toMatchObject([
    { role: 'user' },
    { role: 'assistant', content: [thinking, nativeTool] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool.id }] },
  ]);
});
