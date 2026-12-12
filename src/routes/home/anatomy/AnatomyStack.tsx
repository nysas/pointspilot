/**
 * The decorative half of "How a redemption works" (FR-01 context for FR-06): five stacked planes, one
 * per step (the reward, the balance check, expiring points first, hold to confirm, history), that
 * spread apart on scroll and light up as their step comes round. Hidden from assistive tech; the step
 * list says the same in words.
 */
import type { CSSProperties, RefObject } from 'react';
import { MosaicArt } from '../../../components/mosaic/MosaicArt';
import { deliveryLabel, formatPoints } from '../../../lib/format';
import type { Reward } from '../../../types';
import s from './Anatomy.module.css';

interface Props {
  sceneRef: RefObject<HTMLDivElement | null>;
  stackRef: RefObject<HTMLDivElement | null>;
  pick: Reward;
  bal: number;
  after: number;
  /** How many of the 40 order tiles come from expiring points. */
  lapseTiles: number;
  step: number;
  reduced: boolean;
}

export function AnatomyStack({ sceneRef, stackRef, pick, bal, after, lapseTiles, step, reduced }: Props) {
  const on = (i: number) => (reduced ? '' : i === step ? s.on : '');
  return (
    <div ref={sceneRef} className={s.scene} aria-hidden="true">
      <div ref={stackRef} className={s.stack}>
        <div className={`${s.plane} ${s.pArt} ${on(0)}`} style={{ '--z': 0 } as CSSProperties}>
          <MosaicArt reward={pick} cols={20} rows={13} label="" />
          <span className={s.planeTag}>{pick.id}</span>
        </div>
        <div className={`${s.plane} ${s.pLedger} ${on(1)}`} style={{ '--z': 1 } as CSSProperties}>
          <dl>
            <div>
              <dt>Balance</dt>
              <dd>{formatPoints(bal)}</dd>
            </div>
            <div>
              <dt>Reward</dt>
              <dd>−{formatPoints(pick.pointsCost)}</dd>
            </div>
            <div className={s.total}>
              <dt>After</dt>
              <dd>{formatPoints(after)}</dd>
            </div>
          </dl>
          <span className={s.planeTag}>balance check</span>
        </div>
        <div className={`${s.plane} ${s.pOrder} ${on(2)}`} style={{ '--z': 2 } as CSSProperties}>
          <div className={s.order}>
            {Array.from({ length: 40 }, (_, i) => (
              <i
                key={i}
                className={i < lapseTiles ? s.lapseTile : ''}
                style={{ '--i': i } as CSSProperties}
              />
            ))}
          </div>
          <span className={s.planeTag}>expiring first</span>
        </div>
        <div className={`${s.plane} ${s.pHold} ${on(3)}`} style={{ '--z': 3 } as CSSProperties}>
          <div className={s.holdbar}>
            {Array.from({ length: 16 }, (_, i) => (
              <i key={i} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
          <span className={s.planeBig}>Hold to confirm</span>
          <span className={s.planeTag}>you decide</span>
        </div>
        <div className={`${s.plane} ${s.pShip} ${on(4)}`} style={{ '--z': 4 } as CSSProperties}>
          <span className={s.planeBig}>{deliveryLabel(pick.deliveryDays)}</span>
          <span className={s.planeMono}>Confirmed, in your history</span>
          <span className={s.stamp}>Done</span>
          <span className={s.planeTag}>history</span>
        </div>
      </div>
    </div>
  );
}
