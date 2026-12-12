/**
 * The confirmation modal (FR-06, brief §08): reward, quantity, points to debit and balance after.
 * Nothing is redeemed until the user holds the confirm button. The server re-checks everything
 * and answers 409 if the balance or stock changed; that message is shown here with a next step.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../lib/api';
import { deliveryLabel, formatDate, formatPoints, formatPointsLabel } from '../../lib/format';
import { randomId } from '../../lib/storage';
import { LIMITS } from '../../lib/schemas';
import { useReward } from '../../features/catalog/queries';
import { useCreateRedemption, useWallet } from '../../features/wallet/queries';
import type { RedeemRequest } from '../../features/wallet/RedeemProvider';
import { MosaicArt } from '../mosaic/MosaicArt';
import { Button, ButtonLink } from './Button';
import { HoldButton, holdHintClass } from './HoldButton';
import { Odometer } from './Odometer';
import { Skeleton } from './Skeleton';
import s from './RedeemDialog.module.css';

const TANK = 20;
const CLOSE_MS = 260;

export default function RedeemDialog({ request, onClose }: { request: RedeemRequest; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const hintId = useId();
  const reward = useReward(request.rewardId);
  const wallet = useWallet();
  const create = useCreateRedemption();
  const [qty, setQty] = useState(Math.min(Math.max(1, request.quantity), LIMITS.quantityMax));
  const [closing, setClosing] = useState(false);
  const [checkingEarlier, setCheckingEarlier] = useState(false);
  const busy = create.isPending;
  const attempt = useRef<{ rewardId: string; quantity: number; key: string }>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  // Play the exit animation, then close the native dialog (which calls onClose).
  const close = () => {
    if (busy || closing) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return ref.current?.close();
    setClosing(true);
    window.setTimeout(() => ref.current?.close(), CLOSE_MS);
  };

  const r = reward.data;
  const balance = wallet.data?.availablePoints ?? 0;
  const cost = r ? r.pointsCost * qty : 0;
  const after = balance - cost;
  const maxQty = r ? Math.max(1, Math.min(LIMITS.quantityMax, Math.floor(balance / r.pointsCost))) : 1;
  const expiring = wallet.data?.expiringSoon.reduce((n, e) => n + e.points, 0) ?? 0;
  const firstExpiry = wallet.data?.expiringSoon[0]?.expiresOn;
  const kept = balance > 0 ? Math.round((Math.max(0, after) / balance) * TANK) : 0;

  const outOfStock = !!r && !r.inStock;
  const tooDear = !!r && after < 0;

  const apiError =
    create.error instanceof ApiError
      ? create.error
      : create.error
        ? new ApiError(0, 'internal', 'That did not go through. Try again.')
        : null;

  // Reopened after a confirmation whose answer never arrived: the debit may already have happened, so
  // the balance and stock checks below no longer apply until the server answers the same key again.
  const awaitingOutcome = !!request.recovering && !create.isSuccess && apiError === null;
  const unknownOutcome =
    awaitingOutcome ||
    (busy && checkingEarlier) ||
    (apiError !== null && (apiError.retryable || apiError.status === 200 || apiError.status === 201));
  const blocked = (outOfStock || tooDear) && !unknownOutcome;

  const confirm = () => {
    if (!r || blocked || busy) return;
    const prior = attempt.current;
    // The provider journals one key per proposal (or detail reward and quantity), so a closed and
    // reopened confirmation replays the same key and the server debits at most once.
    const key =
      request.confirmationKey?.(qty) ??
      request.idempotencyKey ??
      (prior?.rewardId === r.id && prior.quantity === qty ? prior.key : randomId('confirm'));
    attempt.current = { rewardId: r.id, quantity: qty, key };
    setCheckingEarlier(unknownOutcome);
    navigator.vibrate?.(18);
    create.mutate(
      { body: { rewardId: r.id, quantity: qty }, key },
      { onSuccess: (confirmed) => request.onRedeemed?.(confirmed) },
    );
  };

  return (
    <dialog
      ref={ref}
      className={`${s.dialog} ${closing ? s.closing : ''}`}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={s.card}>
        <button type="button" className={s.x} onClick={close} disabled={busy}>
          Close
        </button>

        {create.isSuccess && r ? (
          <div className={s.done} role="status">
            <div className={s.splash}>
              <MosaicArt reward={r} cols={20} rows={12} burst />
            </div>
            <h2 id={titleId} className={s.bigTitle}>
              The {r.name} is yours
            </h2>
            <p className={s.sub}>
              {formatPointsLabel(create.data.redemption.pointsDebited)} debited
              {create.data.redemption.quantity > 1 ? ` for ×${create.data.redemption.quantity}` : ''}. New
              balance{' '}
              <strong className={s.newBal}>
                <span className="sr-only">{formatPoints(create.data.wallet.availablePoints)}</span>
                <Odometer
                  value={create.data.wallet.availablePoints}
                  from={create.data.wallet.availablePoints + create.data.redemption.pointsDebited}
                />
              </strong>
              .
            </p>
            <p className={s.fine}>
              {deliveryLabel(r.deliveryDays)}. Reference {create.data.redemption.id}, listed in your wallet
              history.
            </p>
            <div className={s.actions}>
              <ButtonLink to="/wallet" onClick={close}>
                Open the wallet
              </ButtonLink>
              <Button variant="secondary" onClick={close}>
                Keep browsing
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className={s.head}>
              <div className={s.art}>
                {r ? <MosaicArt reward={r} cols={12} rows={9} /> : <Skeleton h="100%" />}
              </div>
              <div>
                <p className={s.kicker}>
                  {request.source === 'concierge'
                    ? 'Proposed by the concierge. Check it first.'
                    : 'Confirm redemption'}
                </p>
                <h2 id={titleId} className={s.title}>
                  {r ? r.name : 'Loading reward'}
                </h2>
                {r && (
                  <p className={s.fine}>
                    {r.brand}. {deliveryLabel(r.deliveryDays)}
                  </p>
                )}
              </div>
            </div>

            {reward.isError ? (
              <p className={`${s.note} ${s.warn}`} role="alert">
                We could not load this reward. Close this and try again.
              </p>
            ) : !r || !wallet.data ? (
              <div className={s.ledger} aria-busy="true" aria-label="Loading">
                <Skeleton h={40} />
                <Skeleton h={40} />
                <Skeleton h={40} />
              </div>
            ) : (
              <>
                <div className={s.ledger}>
                  <div className={s.row}>
                    <span id={`${titleId}-qty`}>Quantity</span>
                    <div className={s.stepper} role="group" aria-labelledby={`${titleId}-qty`}>
                      <button
                        type="button"
                        aria-label="Fewer"
                        onClick={() => setQty((q) => Math.max(1, q - 1))}
                        disabled={qty <= 1 || busy || unknownOutcome}
                      >
                        −
                      </button>
                      <output aria-live="polite">{qty}</output>
                      <button
                        type="button"
                        aria-label="More"
                        onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                        disabled={qty >= maxQty || busy || unknownOutcome}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className={s.row}>
                    <span>Points to debit</span>
                    <Figure className={s.debit} value={-cost} strong />
                  </div>
                  <div className={s.row}>
                    <span>Balance now</span>
                    <span className={s.mono}>{formatPoints(balance)}</span>
                  </div>
                  {unknownOutcome ? (
                    <p className={s.note} role="status">
                      Checking your earlier confirmation…
                    </p>
                  ) : (
                    <>
                      <div className={`${s.row} ${s.total}`}>
                        <span>Balance after</span>
                        <Figure className={after < 0 ? s.debit : s.mono} value={after} strong />
                      </div>
                      <div className={s.tank} aria-hidden="true">
                        {Array.from({ length: TANK }, (_, i) => (
                          <i
                            key={i}
                            className={i < kept ? s.kept : s.spent}
                            style={{ '--i': i } as CSSProperties}
                          />
                        ))}
                      </div>
                      <p className={s.legend} aria-hidden="true">
                        <span>
                          <i className={s.kept} />
                          kept
                        </span>
                        <span>
                          <i className={s.spent} />
                          spent on this
                        </span>
                      </p>
                    </>
                  )}
                </div>

                {awaitingOutcome && (
                  <p className={s.note}>
                    Your last confirmation of this did not get an answer. Hold to check it with the same
                    reference; it is never charged twice.
                  </p>
                )}
                {expiring > 0 && firstExpiry && !tooDear && !outOfStock && !unknownOutcome && (
                  <p className={s.note}>
                    The first {formatPoints(Math.min(expiring, cost))} come out of the points due to lapse on{' '}
                    {formatDate(firstExpiry)}, so nothing goes to waste.
                  </p>
                )}
                {outOfStock && !unknownOutcome && (
                  <p className={`${s.note} ${s.warn}`} role="alert">
                    This reward is out of stock right now, so it cannot be redeemed.{' '}
                    <Link to={`/catalog?category=${r.category}`} onClick={close}>
                      See similar rewards in stock
                    </Link>
                    .
                  </p>
                )}
                {tooDear && !outOfStock && !unknownOutcome && (
                  <p className={`${s.note} ${s.warn}`} role="alert">
                    You need {formatPointsLabel(-after)} more for this. Try a smaller quantity or{' '}
                    <Link to={`/catalog?max=${balance}`} onClick={close}>
                      see rewards within your balance
                    </Link>
                    .
                  </p>
                )}
                {apiError && (
                  <p className={`${s.note} ${s.warn}`} role="alert">
                    {apiError.status === 409 ? 'Balance check failed. ' : ''}
                    {apiError.message}{' '}
                    {unknownOutcome ? 'Retry to check the same confirmation.' : 'Nothing was debited.'}
                  </p>
                )}

                <div className={`${s.actions} ${s.confirm}`}>
                  <HoldButton onConfirm={confirm} disabled={blocked || busy} busy={busy} hintId={hintId}>
                    {busy
                      ? 'Redeeming…'
                      : apiError || awaitingOutcome
                        ? `Hold to try again, ${formatPoints(cost)} pts`
                        : `Hold to redeem ${formatPoints(cost)} pts`}
                  </HoldButton>
                  <Button variant="secondary" size="lg" onClick={close} disabled={busy}>
                    Cancel
                  </Button>
                </div>
                <p id={hintId} className={holdHintClass}>
                  Press and hold for about a second, so a stray tap never spends points. Keyboard: press
                  Enter.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

/** A ledger figure that rolls when the quantity changes. Screen readers and tests read the plain text. */
function Figure({
  value,
  className = '',
  strong = false,
}: {
  value: number;
  className?: string;
  strong?: boolean;
}) {
  const text = value < 0 ? `−${formatPoints(-value)}` : formatPoints(value);
  const Tag = strong ? 'strong' : 'span';
  return (
    <Tag className={`${className} ${s.figure}`}>
      <span className="sr-only">{text}</span>
      <span className={s.roll} aria-hidden="true">
        {value < 0 && '−'}
        <Odometer value={Math.abs(value)} />
      </span>
    </Tag>
  );
}
