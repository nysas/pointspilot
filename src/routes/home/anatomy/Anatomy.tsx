/**
 * How a redemption works (FR-01, explaining the FR-06 guarantees before anyone redeems). Takes one
 * real featured reward, ideally one the balance covers, and walks through the five rules behind
 * redeeming it. With motion the section pins and the page scroll steps through an exploded stack;
 * with reduced motion it is a static list beside a half-exploded stack. Hidden until featured loads.
 */
import { useRef } from 'react';
import { useFeatured } from '../../../features/catalog/queries';
import { useWallet } from '../../../features/wallet/queries';
import { useMediaQuery, useReducedMotion } from '../../../lib/hooks';
import { smooth } from '../../../lib/smooth';
import type { Reward } from '../../../types';
import { expiringTotal, nextExpiry } from '../shared';
import sh from '../shared.module.css';
import s from './Anatomy.module.css';
import { AnatomyStack } from './AnatomyStack';
import { AnatomySteps } from './AnatomySteps';
import { redemptionLayers, STEP_FROM, STEP_SPAN } from './anatomyLayers';
import { useExplode, useTilt } from './useStackMotion';

export function Anatomy() {
  const wallet = useWallet();
  const featured = useFeatured(10);
  const reduced = useReducedMotion();
  const fine = useMediaQuery('(hover: hover) and (pointer: fine)');
  const sec = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const w = wallet.data;
  const bal = w?.availablePoints ?? 0;
  const pick: Reward | undefined =
    featured.data?.items.find((r) => r.inStock && r.pointsCost <= bal) ??
    featured.data?.items.find((r) => r.inStock);
  const expiring = expiringTotal(w);
  const soon = nextExpiry(w);
  const ready = !!pick;

  const step = useExplode(sec, stack, ready && !reduced);
  useTilt(scene, stack, ready && !reduced && fine);

  /** Scrolls to the middle of a step's stretch of the section. */
  const goTo = (k: number) => {
    const el = sec.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    smooth.to(top + span * (STEP_FROM + ((k + 0.5) / 5) * STEP_SPAN));
  };

  if (!pick) return null;
  const after = bal - pick.pointsCost;
  const fromLapse = Math.min(expiring, pick.pointsCost);
  const lapseTiles = Math.ceil((fromLapse / pick.pointsCost) * 40);
  const layers = redemptionLayers(pick, bal, after, fromLapse, soon);

  return (
    <section
      ref={sec}
      className={`${s.anatomy} ${reduced ? s.anatomyStill : ''}`}
      aria-labelledby="anatomy-title"
    >
      <div className={s.anatomyStick}>
        <div>
          <h2 id="anatomy-title" className={sh.h2}>
            How a redemption works
          </h2>
          <AnatomySteps layers={layers} step={step} reduced={reduced} onPick={goTo} />
        </div>

        <AnatomyStack
          sceneRef={scene}
          stackRef={stack}
          pick={pick}
          bal={bal}
          after={after}
          lapseTiles={lapseTiles}
          step={step}
          reduced={reduced}
        />
      </div>
    </section>
  );
}
