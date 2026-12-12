import type { Config } from '../config';
import { anthropicProvider } from './anthropic';
import { mockProvider } from './mock';
import { openAIProvider } from './openai';

export function createProvider(config: Config) {
  switch (config.provider) {
    case 'mock':
      return mockProvider(config);
    case 'anthropic':
      return anthropicProvider(config);
    default:
      return openAIProvider(config);
  }
}
