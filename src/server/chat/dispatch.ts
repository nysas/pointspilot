import { formatPoints } from '../../lib/format';
import { LIMITS } from '../../lib/schemas';
import type { LlmCallRecord, ToolName } from '../../types';
import type { ChatStream } from './stream';
import { type createToolRunner, toolRegistry } from './tools';

export function createToolDispatcher(
  execute: ReturnType<typeof createToolRunner>,
  stream: ChatStream,
  call: LlmCallRecord,
  production: boolean,
  signal: AbortSignal,
) {
  return async (name: ToolName, input: unknown) => {
    signal.throwIfAborted();
    const id = 'tool-' + call.rounds + '-' + call.toolCalls.length;
    if (!production) {
      const trace = toolRegistry[name].schema.safeParse(input);
      await stream.emit({ type: 'tool_call', name, id, input: trace.success ? trace.data : null });
    }
    const start = performance.now();
    const result = await execute(name, input, signal);
    signal.throwIfAborted();
    const ms = Math.round(performance.now() - start);
    call.toolCalls.push({ name, ok: result.ok, ms });
    if (!production) {
      await stream.emit({
        type: 'tool_result',
        name,
        id,
        ok: result.ok,
        ms,
        ...(result.ok ? { output: result.publicOutput ?? result.output } : { error: result.error }),
      });
    }
    return result;
  };
}

export async function reviseProposal(
  revision: { rewardId: string; quantity: number },
  dispatch: ReturnType<typeof createToolDispatcher>,
  stream: ChatStream,
  hindi: boolean,
) {
  if (
    !Number.isInteger(revision.quantity) ||
    revision.quantity < 1 ||
    revision.quantity > LIMITS.quantityMax
  ) {
    await stream.note(hindi ? '1 से 5 के बीच कोई पूरी संख्या चुनें।' : 'Choose a whole quantity from 1 to 5.');
    return false;
  }
  await dispatch('getRewardDetails', { rewardId: revision.rewardId });
  const result = await dispatch('proposeRedemption', revision);
  if (result.ok && result.part) {
    await stream.part(result.part);
    await stream.note(
      hindi ? 'तैयार होने पर कार्ड में पुष्टि करें।' : 'Review the updated quantity and confirm when you’re ready.',
    );
  } else if (
    result.ok &&
    typeof result.output === 'object' &&
    'shortfall' in result.output &&
    result.output.problem === 'insufficient_points' &&
    result.output.shortfall !== undefined
  ) {
    const short = formatPoints(result.output.shortfall);
    await stream.note(
      hindi
        ? `इस रिडेम्पशन के लिए ${short} पॉइंट कम हैं। मात्रा कम करके देखें।`
        : `You’re ${short} points short for that quantity. Try a smaller quantity.`,
    );
  } else {
    await stream.note(hindi ? 'यह रिवॉर्ड अभी उपलब्ध नहीं है।' : 'That reward is currently unavailable.');
  }
  return true;
}
