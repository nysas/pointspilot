import { z } from 'zod';
import { toolRegistry } from '../chat/tools';
import { estimateTokens, type ModelMessage } from './types';

export const tools = Object.entries(toolRegistry).map(([name, { description, schema }]) => {
  const { $schema: _schema, ...parameters } = z.toJSONSchema(schema);
  return { name, description, parameters: { ...parameters, type: 'object' as const } };
});

const registryPayload = JSON.stringify(tools);
export const estimateModelInput = (system: string, messages: ModelMessage[]) =>
  estimateTokens(system + JSON.stringify(messages) + registryPayload);
