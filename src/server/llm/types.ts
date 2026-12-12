import type { ChatFinishReason, Reward, UserWallet } from '../../types';
import type { summarizeReward } from '../catalog';
import type { recommendationConstraints } from '../chat/constraints';

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type ModelMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; calls?: ToolCall[] }
  | { role: 'tool'; id: string; name: string; output: unknown; ok: boolean };

export interface ModelRequest {
  system: string;
  systemCachePrefix?: string;
  messages: ModelMessage[];
  signal: AbortSignal;
  maxOutputTokens: number;
  onRetry?: () => void;
  context: {
    latestText: string;
    lastRewardIds: string[];
    historicalRewards: Pick<Reward, 'id' | 'name'>[];
    contextRewardId?: string;
    preferences: string[];
    constraints?: ReturnType<typeof recommendationConstraints>;
    /** Request time, so scripted models can resolve "by Friday" the way the server does. */
    now?: Date;
    prefetched?: {
      wallet: Pick<UserWallet, 'firstName' | 'availablePoints' | 'expiringSoon'>;
      rewards: ReturnType<typeof summarizeReward>[];
    };
  };
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export type ModelEvent =
  | { type: 'token'; text: string }
  | { type: 'complete'; calls: ToolCall[]; usage?: Usage; finishReason: ChatFinishReason };

export interface Provider {
  name: string;
  model: string;
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}

export class ProviderTimeout extends Error {}

export const estimateTokens = (text: string) => Math.ceil(Buffer.byteLength(text) / 4);

export function parseToolInput(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return json;
  }
}
