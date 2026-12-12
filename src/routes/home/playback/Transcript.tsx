/**
 * The sample conversation, typed out (FR-01: the concierge entry). Visual lines are hidden from
 * assistive tech, which gets a one-sentence summary instead; the suggested rewards are real links.
 * "Play it again" appears once it has finished.
 */
import { useRef, useState } from 'react';
import type { Reward } from '../../../types';
import sh from '../shared.module.css';
import { Picks } from './Picks';
import s from './Playback.module.css';
import type { Line } from './script';
import { useTypewriter } from './useTypewriter';

interface Props {
  script: Line[];
  byId: ReadonlyMap<string, Reward>;
  bal: number | undefined;
  reduced: boolean;
}

export function Transcript({ script, byId, bal, reduced }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const shown = useTypewriter(ref, script, reduced, run);
  const done = shown.i >= script.length - 1;

  return (
    <div ref={ref} className={s.transcript}>
      <p className="sr-only">
        Example: you ask for a cooking gift around 20,000 points. The concierge searches the catalogue, checks
        your wallet and suggests three rewards.
      </p>
      {script.map((line, i) => {
        // Lines still to come hold their place as faint bars, so the box reads as a conversation
        // about to play (not an empty panel) and nothing below shifts as it types.
        if (i > shown.i && !reduced) {
          if (line.who === 'picks')
            return (
              <ul key={i} className={`${s.picks} ${s.ghostPicks}`} aria-hidden="true">
                {line.ids.map((id) => (
                  <li key={id} />
                ))}
              </ul>
            );
          return (
            <p key={i} className={`${s.line} ${s[line.who]} ${s.ghost}`} aria-hidden="true">
              <span className={s.who} />
              <span>
                <span className={s.ghostText}>{line.text}</span>
              </span>
            </p>
          );
        }
        const full = i < shown.i || (done && i === shown.i);
        if (line.who === 'picks') return <Picks key={i} ids={line.ids} byId={byId} bal={bal} />;
        return (
          <p
            key={i}
            className={`${s.line} ${s[line.who]} ${full || reduced ? '' : s.typing}`}
            aria-hidden="true"
          >
            <span className={s.who}>
              {line.who === 'you' ? 'You' : line.who === 'tool' ? 'Lookup' : 'Pilot'}
            </span>
            <span>
              {full || reduced ? line.text : line.text.slice(0, shown.chars)}
              {line.who === 'tool' && (full || reduced) && <span className={s.result}>{line.result}</span>}
            </span>
          </p>
        );
      })}
      {/* Always laid out (hidden until the end), so the box doesn't grow when it appears. */}
      <button
        type="button"
        className={`${sh.textlink} ${s.again}`}
        onClick={() => setRun((r) => r + 1)}
        hidden={!done}
        data-reserve
      >
        Play it again
      </button>
    </div>
  );
}
