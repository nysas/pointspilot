/**
 * The readable half of "How a redemption works" (FR-01 context for FR-06): an ordered list of the
 * five rules. With motion, the current step is open and marked `aria-current`, the others are buttons
 * that scroll to their step, and phones get a dots-and-count progress line. With reduced motion every
 * step is open as plain text.
 */
import type { Layer } from './anatomyLayers';
import s from './Anatomy.module.css';

interface Props {
  layers: Layer[];
  step: number;
  reduced: boolean;
  onPick: (k: number) => void;
}

export function AnatomySteps({ layers, step, reduced, onPick }: Props) {
  return (
    <>
      {!reduced && (
        <span className={s.stepDots} aria-hidden="true">
          {layers.map((l, i) => (
            <i key={l.name} className={i < step ? s.past : i === step ? s.on : ''} />
          ))}
          <span>
            {step + 1} / {layers.length}
          </span>
        </span>
      )}
      <ol className={s.steps}>
        {layers.map((l, i) => (
          <li
            key={l.name}
            className={reduced ? s.on : i === step ? s.on : i < step ? s.past : ''}
            aria-current={!reduced && i === step ? 'step' : undefined}
          >
            {reduced ? (
              <b>{l.name}</b>
            ) : (
              <button type="button" className={s.stepBtn} onClick={() => onPick(i)}>
                {l.name}
              </button>
            )}
            <p>{l.text}</p>
          </li>
        ))}
      </ol>
    </>
  );
}
