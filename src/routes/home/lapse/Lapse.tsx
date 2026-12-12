/**
 * Expiring points (FR-01: the expiring nudge). Shows how many points lapse next and when, set in
 * tiles that come loose as you scroll, with a way to spend them in the catalogue or the concierge.
 * Renders nothing when no points are about to expire. With reduced motion the number holds still.
 */
import { useEffect, useRef, useState } from 'react';
import { PixelType } from '../../../components/mosaic/PixelType';
import { ButtonLink } from '../../../components/ui/Button';
import { useWallet } from '../../../features/wallet/queries';
import { daysUntil, formatDate, formatPoints } from '../../../lib/format';
import { useReducedMotion } from '../../../lib/hooks';
import { scrub } from '../../../lib/scrollAnim';
import { clamp, expiringTotal, nextExpiry } from '../shared';
import sh from '../shared.module.css';
import s from './Lapse.module.css';

export function Lapse() {
  const wallet = useWallet();
  const sec = useRef<HTMLElement>(null);
  const [erode, setErode] = useState(0);
  const reduced = useReducedMotion();
  const expiring = expiringTotal(wallet.data);
  const soon = nextExpiry(wallet.data);
  const show = !!soon && expiring > 0;

  useEffect(() => {
    const el = sec.current;
    if (!show || reduced || !el) return;
    return scrub(el, (p) => setErode(Math.round(p * 0.72 * 100) / 100), {
      start: 'top 25%',
      end: 'bottom top',
    });
  }, [show, reduced]);

  if (!show) return null;
  const days = daysUntil(soon.expiresOn);
  return (
    <section ref={sec} className={s.lapse} aria-labelledby="lapse-title">
      {/* The heading says the same number; the tiles are decoration that shies from the cursor. */}
      <div className={s.lapseNum} aria-hidden="true">
        {/* With reduced motion the number holds still, already missing tiles in step with how close the date is. */}
        <PixelType
          text={formatPoints(expiring)}
          ink="orange"
          erode={reduced ? clamp(1 - days / 60, 0.06, 0.55) : erode}
          fall
          repel={!reduced}
        />
      </div>
      <div className={`${sh.wrap} ${s.lapseCopy}`}>
        <h2 id="lapse-title" className={sh.h2}>
          {formatPoints(expiring)} points expire on {formatDate(soon.expiresOn)}
        </h2>
        <div className={s.lapseSide}>
          <p>
            That's {days === 1 ? 'tomorrow' : `in ${days} days`}. Every redemption spends the
            earliest-expiring points first, so anything you redeem now uses these before the rest.
          </p>
          <div className={sh.ctas}>
            <ButtonLink to={`/catalog?max=${expiring}&sort=points-desc`} variant="accent">
              Rewards up to {formatPoints(expiring)} points
            </ButtonLink>
            <ButtonLink
              to={`/concierge?q=${encodeURIComponent(`Help me use the ${formatPoints(expiring)} points expiring on ${formatDate(soon.expiresOn)}`)}`}
              variant="secondary"
              className={s.onDark}
            >
              Ask the concierge
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
