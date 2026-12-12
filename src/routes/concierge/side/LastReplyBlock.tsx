/**
 * Metrics for the latest reply (observability: latency and token counts per call): time to the first
 * content the user could see (text or a rich part; the server's `ttftMs` is an alias of it), time to
 * the provider's first text, total time, tokens, the prompt version, and which provider and model
 * answered.
 */
import type { UiMessage } from '../../../features/chat/chatReducer';
import { formatPoints } from '../../../lib/format';
import s from '../Side.module.css';
import { SideBlock } from './SideBlock';

const ms = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v} ms`);

export function LastReplyBlock({ meta }: { meta: UiMessage['meta'] }) {
  return (
    <SideBlock id="last" title="Last reply">
      {meta ? (
        <dl className={s.metrics}>
          <div>
            <dt>First content</dt>
            <dd>{ms(meta.metrics.firstContentMs ?? meta.metrics.ttftMs)}</dd>
          </div>
          <div>
            <dt>First text</dt>
            <dd>{ms(meta.metrics.firstTokenMs)}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd>{(meta.metrics.totalMs / 1000).toFixed(1)} s</dd>
          </div>
          <div>
            <dt>Tokens</dt>
            <dd>
              {formatPoints(meta.metrics.totalTokens)} ({meta.metrics.tokenSource ?? 'unknown'})
            </dd>
          </div>
          <div>
            <dt>Provider retries</dt>
            <dd>{meta.metrics.retryAttempts ?? '–'}</dd>
          </div>
          <div>
            <dt>Prompt</dt>
            <dd>{meta.promptVersion}</dd>
          </div>
        </dl>
      ) : (
        <p className={s.muted}>Send a message to see latency and token counts.</p>
      )}
      {meta && (
        <p className={s.model}>
          {meta.provider} / {meta.model}
        </p>
      )}
    </SideBlock>
  );
}
