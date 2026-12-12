/**
 * The empty conversation (FR-09: prompts that fit the balance). Greets by name with the balance, says
 * what Pilot can and won't do, and offers suggested questions that send straight away.
 */
import type { CSSProperties } from 'react';
import { formatPoints } from '../../lib/format';
import type { UserWallet } from '../../types';
import s from './EmptyState.module.css';

interface Props {
  w: UserWallet | undefined;
  suggestions: string[];
  onSend: (text: string) => void;
}

export function EmptyState({ w, suggestions, onSend }: Props) {
  return (
    <div className={s.empty}>
      <p className={s.kicker} aria-hidden="true">
        <i />
        <i />
        <i />
        New conversation
      </p>
      <h2 className={s.hello}>
        {w ? (
          <>
            {/* Separate text nodes on purpose: Chrome's `text-wrap: balance` breaks this line differently if they merge. */}
            What should <span className={s.helloPts}>{formatPoints(w.availablePoints)} points</span>{' '}
            {'turn into, '}
            {w.firstName}?
          </>
        ) : (
          'What should your points turn into?'
        )}
      </h2>
      <p className={s.lede}>
        Ask for ideas, compare two rewards or draft a redemption. Pilot looks everything up in the catalogue
        and never spends a point without you confirming.
      </p>
      <ul className={s.suggest} aria-label="Suggested questions">
        {suggestions.map((q, i) => (
          <li key={q} style={{ '--i': i } as CSSProperties}>
            <button type="button" onClick={() => onSend(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
      <p className={s.hint}>Write in Hindi and Pilot answers in Hindi. The mic button takes speech.</p>
    </div>
  );
}
