/** Bonus: recent LLM calls with prompt version, tokens, latency and tool calls. Refreshes every 5 s. */
import { useQuery } from '@tanstack/react-query';
import { Button } from '../components/ui/Button';
import { PageHeader, wrapClass } from '../components/ui/Page';
import { Skeleton } from '../components/ui/Skeleton';
import { StateMessage } from '../components/ui/StateMessage';
import { api, ApiError } from '../lib/api';
import { formatPoints } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';
import s from './Observability.module.css';

export default function Observability() {
  useDocumentTitle('LLM call log');
  const q = useQuery({
    queryKey: ['observability'],
    queryFn: ({ signal }) => api.observability(signal),
    refetchInterval: 5000,
  });
  const d = q.data;
  return (
    <div className={wrapClass}>
      <PageHeader
        title="LLM call log"
        lead="Every concierge request this server has handled recently: which prompt and model answered, how fast the first token came, what it cost in tokens, and which tools it called."
      />
      {!d && q.isError ? (
        <StateMessage
          kind="error"
          title="The log did not load"
          actions={<Button onClick={() => void q.refetch()}>Try again</Button>}
        >
          {q.error instanceof ApiError && q.error.status === 404
            ? 'Observability is switched off on this server (OBSERVABILITY=false).'
            : q.error.message}
        </StateMessage>
      ) : !d ? (
        <Skeleton h={240} />
      ) : (
        <>
          <dl className={s.totals}>
            <div>
              <dt>Calls</dt>
              <dd>{formatPoints(d.totals.calls)}</dd>
            </div>
            <div>
              <dt>Errors</dt>
              <dd>{formatPoints(d.totals.errors)}</dd>
            </div>
            <div>
              <dt>Average time to first token</dt>
              <dd>{d.totals.avgTtftMs === null ? '–' : `${Math.round(d.totals.avgTtftMs)} ms`}</dd>
            </div>
            <div>
              <dt>Tokens</dt>
              <dd>{formatPoints(d.totals.totalTokens)}</dd>
            </div>
          </dl>
          {d.calls.length === 0 ? (
            <StateMessage title="No calls yet">
              Ask the concierge something and the call shows up here within a few seconds.
            </StateMessage>
          ) : (
            <div className={s.wrap} tabIndex={0} role="region" aria-label="Recent LLM calls">
              <table className={s.table}>
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Status</th>
                    <th scope="col">Prompt</th>
                    <th scope="col">Model</th>
                    <th scope="col" className={s.r}>
                      TTFT
                    </th>
                    <th scope="col" className={s.r}>
                      Total
                    </th>
                    <th scope="col" className={s.r}>
                      Tokens in / out
                    </th>
                    <th scope="col" className={s.r}>
                      Rounds
                    </th>
                    <th scope="col">Tool calls</th>
                  </tr>
                </thead>
                <tbody>
                  {d.calls.map((c) => (
                    <tr key={c.requestId}>
                      <td>{new Date(c.startedAt).toLocaleTimeString('en-IN')}</td>
                      <td className={s[c.status]}>
                        {c.status}
                        {c.errorCode ? ` (${c.errorCode})` : ''}
                        {c.validationRetries ? `, ${c.validationRetries} retried` : ''}
                      </td>
                      <td>{c.promptVersion}</td>
                      <td>
                        {c.provider}/{c.model}
                      </td>
                      <td className={s.r}>{c.ttftMs === null ? '–' : `${c.ttftMs} ms`}</td>
                      <td className={s.r}>{c.totalMs} ms</td>
                      <td className={s.r}>
                        {formatPoints(c.inputTokens)} / {formatPoints(c.outputTokens)}
                      </td>
                      <td className={s.r}>{c.rounds}</td>
                      <td className={s.tools}>
                        {c.toolCalls.map((t, i) => (
                          <span key={i} className={t.ok ? '' : s.error}>
                            {t.name}
                            {i < c.toolCalls.length - 1 ? ', ' : ''}
                          </span>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
