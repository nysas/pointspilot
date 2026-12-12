import type { ToolStep } from '../../features/chat/chatReducer';
import s from './Message.module.css';

const show = (v: unknown): string => {
  const t = JSON.stringify(v, null, 1);
  return t === undefined ? '' : t.length > 600 ? `${t.slice(0, 600)}…` : t;
};

/** Dev builds: the tool calls behind a reply, collapsible (brief §5.2). */
export function Steps({ steps }: { steps: ToolStep[] }) {
  if (!steps.length) return null;
  const done = steps.every((x) => x.ms !== undefined);
  return (
    <details className={s.steps}>
      <summary>
        {steps.length} tool {steps.length === 1 ? 'call' : 'calls'}
        <span className={s.stepNames}>{steps.map((x) => x.name).join(', ')}</span>
        {done && (
          <span className={s.stepMs}>{Math.round(steps.reduce((n, x) => n + (x.ms ?? 0), 0))} ms</span>
        )}
      </summary>
      <ol>
        {steps.map((st) => (
          <li key={st.id}>
            <code className={s.call}>
              {st.name}({JSON.stringify(st.input)})
            </code>
            {st.ok === undefined ? (
              <span className={s.wait}> running</span>
            ) : st.ok ? (
              <pre className={s.out}>{show(st.output)}</pre>
            ) : (
              <pre className={`${s.out} ${s.bad}`}>error: {st.error ?? 'failed'}</pre>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
