/**
 * The balance beside the chat (FR-07 at a glance, FR-09 context): the live points total with a change
 * badge after a redemption, the next expiry, and a link to the wallet. `anchorRef` marks the figure so
 * the pond can ripple right under it when points are spent.
 */
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { BalanceDelta } from '../../../components/ui/BalanceDelta';
import { Odometer } from '../../../components/ui/Odometer';
import { daysUntil, formatPoints, formatPointsLabel } from '../../../lib/format';
import type { UserWallet } from '../../../types';
import s from '../Side.module.css';
import { SideBlock } from './SideBlock';

interface Props {
  w: UserWallet | undefined;
  anchorRef: RefObject<HTMLParagraphElement | null>;
}

export function BalanceBlock({ w, anchorRef }: Props) {
  return (
    <SideBlock id="wallet" title="Your balance">
      <BalanceDelta value={w?.availablePoints} className={s.delta} />
      {w ? (
        <p className={s.bal} ref={anchorRef}>
          <span className="sr-only">{formatPointsLabel(w.availablePoints)}</span>
          <span aria-hidden="true">
            <Odometer value={w.availablePoints} />
            <small>points</small>
          </span>
        </p>
      ) : (
        <p className={s.muted}>Loading…</p>
      )}
      <ExpiryNote w={w} />
      <Link to="/wallet" className={`textlink ${s.textlink}`}>
        Open the wallet
      </Link>
    </SideBlock>
  );
}

/** How many points expire next, and in how many days. Nothing when none are expiring. */
function ExpiryNote({ w }: { w: UserWallet | undefined }) {
  const soon = w ? [...w.expiringSoon].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0] : undefined;
  if (!soon) return null;
  const expiring = w?.expiringSoon.reduce((n, e) => n + e.points, 0) ?? 0;
  return (
    <p className={s.exp}>
      {formatPoints(expiring)} expire in {daysUntil(soon.expiresOn)} days
    </p>
  );
}
