/**
 * Ask in plain words (FR-01: the concierge entry; FR-09: prompts that fit the balance). Suggested
 * questions that open the concierge with the question asked, beside a sample conversation that shows
 * the concierge looking things up before it answers.
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { suggestedPrompts } from '../../../features/chat/suggestions';
import { useWallet } from '../../../features/wallet/queries';
import { useReducedMotion } from '../../../lib/hooks';
import { useAllRewards } from '../shared';
import sh from '../shared.module.css';
import s from './Playback.module.css';
import { demoScript } from './script';
import { Transcript } from './Transcript';

export function Playback() {
  const wallet = useWallet();
  const all = useAllRewards();
  const reduced = useReducedMotion();
  const byId = useMemo(() => new Map((all.data?.items ?? []).map((r) => [r.id, r])), [all.data]);
  const prompts = suggestedPrompts(wallet.data);
  const bal = wallet.data?.availablePoints;
  const script = useMemo(() => demoScript(byId, bal), [byId, bal]);

  return (
    <section className={`${sh.wrap} ${s.playback}`} aria-labelledby="pb-title">
      <div>
        <h2 id="pb-title" className={sh.h2}>
          Ask in plain words
        </h2>
        <p className={`${sh.lede} ${s.lede}`}>
          The concierge looks things up in the catalogue and your wallet before it answers, and you can see
          each lookup. It can draft a redemption; you're the one who confirms it.
        </p>
        <ul className={s.prompts} aria-label="Try one of these">
          {prompts.map((p) => (
            <li key={p}>
              <Link to={`/concierge?q=${encodeURIComponent(p)}`} className={s.prompt}>
                {p}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <Transcript script={script} byId={byId} bal={bal} reduced={reduced} />
    </section>
  );
}
