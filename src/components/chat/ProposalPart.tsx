import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
import { useReward, useRewards } from '../../features/catalog/queries';
import { redemptionValue } from '../../features/catalog/value';
import { useChat } from '../../features/chat/ChatProvider';
import { useRedeem } from '../../features/wallet/RedeemProvider';
import { useWallet } from '../../features/wallet/queries';
import { formatInr, formatPoints } from '../../lib/format';
import type { Reward } from '../../types';
import { MosaicArt } from '../mosaic/MosaicArt';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/Skeleton';
import s from './Parts.module.css';

/**
 * A redemption proposal from the concierge (J4). Only a proposal: the user opens the confirmation
 * dialog and holds to confirm. The model can never redeem on its own.
 */
export function ProposalPart({
  partKey,
  rewardId,
  quantity,
  pointsAfter,
}: {
  partKey: string;
  rewardId: string;
  quantity: number;
  pointsAfter: number;
}) {
  const reward = useReward(rewardId);
  const wallet = useWallet();
  const { openRedeem, hasConfirmation } = useRedeem();
  const chat = useChat();
  const redeemed = chat.state.redeemed[partKey];
  const receipt = typeof redeemed === 'object' ? redeemed : undefined;
  const reference = receipt?.reference ?? (typeof redeemed === 'string' ? redeemed : undefined);
  const r = reward.data;
  if (!r)
    return reward.isError ? <p className={s.missing}>This proposal could not load.</p> : <Skeleton h={160} />;

  const displayQuantity = receipt?.quantity ?? quantity;
  const cost = receipt?.pointsDebited ?? r.pointsCost * quantity;
  // Live figures: if the balance moved since the proposal was drafted, the card says so.
  const balance = receipt?.balanceBefore ?? wallet.data?.availablePoints ?? pointsAfter + cost;
  const after = receipt?.balanceAfter ?? balance - cost;
  const changed = wallet.data !== undefined && after !== pointsAfter && !reference;
  // A confirmation was sent but its answer was lost: the wallet may already show the debit, so the
  // button stays open to check the outcome with the same key instead of blocking on "short".
  const unresolved =
    !reference && hasConfirmation({ rewardId, quantity, source: 'concierge', proposalKey: partKey });

  return (
    <section
      className={`${s.proposal} ${reference ? s.isDone : ''}`}
      aria-label={`Proposal: redeem ${r.name}`}
    >
      {reference && (
        <span className={s.stamp} aria-hidden="true">
          <i />
          Redeemed
        </span>
      )}
      <div className={s.propArt}>
        <MosaicArt reward={r} cols={12} rows={9} label="" />
      </div>
      <div className={s.propBody}>
        <span className={s.k}>{reference ? 'Redeemed' : 'Proposal, nothing redeemed yet'}</span>
        <b className={s.propName}>
          {r.name}
          {(!reference || receipt) && displayQuantity > 1 ? ` ×${displayQuantity}` : ''}
        </b>
        {(!reference || receipt) && (
          <dl className={s.ledger}>
            <div>
              <dt>Balance</dt>
              <dd>{formatPoints(balance)}</dd>
            </div>
            <div>
              <dt>Debit</dt>
              <dd className={s.debit}>−{formatPoints(cost)}</dd>
            </div>
            <div>
              <dt>After</dt>
              <dd>
                <b>{after < 0 ? `−${formatPoints(-after)}` : formatPoints(after)}</b>
              </dd>
            </div>
          </dl>
        )}
        <div className={s.propActions}>
          {reference ? (
            <>
              {receipt && (
                <ValueLine reward={r} quantity={receipt.quantity} pointsDebited={receipt.pointsDebited} />
              )}
              <p className={s.done}>
                <i aria-hidden="true" />
                <span>
                  Done, reference <span className={s.ref}>{reference}</span>. It's in your{' '}
                  <Link to="/wallet" className={s.textlink}>
                    wallet history
                  </Link>
                  .
                </span>
              </p>
            </>
          ) : (
            <>
              <Button
                size="sm"
                disabled={(after < 0 || !r.inStock) && !unresolved}
                onClick={() =>
                  openRedeem({
                    rewardId,
                    quantity,
                    source: 'concierge',
                    proposalKey: partKey,
                    onRedeemed: ({ redemption, wallet: snapshot }) =>
                      chat.markRedeemed(partKey, {
                        reference: redemption.id,
                        quantity: redemption.quantity,
                        pointsDebited: redemption.pointsDebited,
                        balanceBefore: snapshot.availablePoints + redemption.pointsDebited,
                        balanceAfter: snapshot.availablePoints,
                      }),
                  })
                }
              >
                Review and confirm
              </Button>
              <span className={s.fine}>
                {unresolved
                  ? 'Your confirmation did not get an answer. Open it again to check; it is never charged twice.'
                  : !r.inStock
                    ? 'This reward went out of stock. Ask Pilot for an alternative.'
                    : after < 0
                      ? `Your balance is ${formatPoints(-after)} short now. Ask Pilot for a fresh proposal.`
                      : changed
                        ? 'Your balance changed since this was drafted; the figures above are current.'
                        : 'Pilot can’t redeem on its own. You hold to confirm on the next screen.'}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * After a redemption: what the points turned into, per point, and how that ranks in the catalogue.
 * Computed in the browser from catalogue data (the same cached query the catalogue page uses).
 */
function ValueLine({
  reward,
  quantity,
  pointsDebited,
}: {
  reward: Reward;
  quantity: number;
  pointsDebited: number;
}) {
  const catalogue = useRewards({ sort: 'points-asc', pageSize: 60 });
  const items = catalogue.data?.items ?? [];
  const v = redemptionValue(reward, quantity, items, pointsDebited);
  const filled = Math.round(v.betterThanPct / 10);
  return (
    <p className={s.valueLine}>
      <span className={s.k}>Value unlocked</span>
      <span>
        You turned <b>{formatPoints(v.points)} points</b> into <b>{formatInr(v.valueInr)}</b> of value,{' '}
        <b>₹{v.perPoint.toFixed(2)}</b> a point
        {v.betterThanPct > 0 ? (
          <>
            , better than <b>{v.betterThanPct}%</b> of the catalogue.
          </>
        ) : (
          '.'
        )}
      </span>
      {items.length > 0 && (
        <span className={s.valueTiles} aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} className={i < filled ? s.on : ''} style={{ '--i': i } as CSSProperties} />
          ))}
        </span>
      )}
    </p>
  );
}
