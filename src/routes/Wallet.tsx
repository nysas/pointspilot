/** FR-07, J5: balance, expiring points and redemption history with status. */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { PixelType } from '../components/mosaic/PixelType';
import { BalanceDelta } from '../components/ui/BalanceDelta';
import { Button, ButtonLink } from '../components/ui/Button';
import { Odometer } from '../components/ui/Odometer';
import { Skeleton } from '../components/ui/Skeleton';
import { StateMessage } from '../components/ui/StateMessage';
import { useRedemptions, useWallet } from '../features/wallet/queries';
import { api } from '../lib/api';
import { daysUntil, formatDate, formatPoints, formatPointsLabel } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';
import type { CreateRedemptionResponse, RedemptionStatus } from '../types';
import s from './Wallet.module.css';

const STATUS_LABEL: Record<RedemptionStatus, string> = {
  confirmed: 'Confirmed',
  pending: 'Pending',
  failed: 'Failed, points returned',
};
const TILES = 100;
/** Seven days or fewer: the countdown turns from a warning into an alarm. */
const URGENT_DAYS = 7;

/** Redemptions already echoed on this page, so a second visit doesn't replay the roll. */
const echoed = new Set<number>();

/**
 * A redemption made in the last minute and a half (from any page): the wallet opens on the old
 * balance and rolls down to the new one, with the debit beside it. An inline receipt, not a toast.
 */
function recentRedemption(qc: QueryClient): { id: number; to: number; debit: number } | null {
  const m = qc
    .getMutationCache()
    .findAll({ status: 'success' })
    .filter((x) => x.state.submittedAt > Date.now() - 90_000 && !echoed.has(x.mutationId))
    .sort((a, b) => b.state.submittedAt - a.state.submittedAt)[0];
  const d = m?.state.data as CreateRedemptionResponse | undefined;
  if (!m || !d?.redemption || !d.wallet) return null;
  return { id: m.mutationId, to: d.wallet.availablePoints, debit: d.redemption.pointsDebited };
}

export default function Wallet() {
  useDocumentTitle('Wallet');
  const wallet = useWallet();
  const history = useRedemptions();
  const qc = useQueryClient();
  const w = wallet.data;
  const soon = w ? [...w.expiringSoon].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn)) : [];
  const expiring = soon.reduce((n, e) => n + e.points, 0);
  const next = soon[0];
  const days = next ? daysUntil(next.expiresOn) : 0;
  const lapseTiles = w && w.availablePoints ? Math.round((expiring / w.availablePoints) * TILES) : 0;
  const spent = (history.data ?? [])
    .filter((h) => h.status !== 'failed')
    .reduce((n, h) => n + h.pointsDebited, 0);
  // Rows created in the two minutes before this visit get a brief highlight (just redeemed).
  const [recentCutoff] = useState(() => Date.now() - 2 * 60_000);
  const [echo] = useState(() => recentRedemption(qc));
  useEffect(() => {
    if (echo) echoed.add(echo.id);
  }, [echo]);
  const rollFrom = echo && w?.availablePoints === echo.to ? echo.to + echo.debit : undefined;
  const urgent = days <= URGENT_DAYS;

  const resetDemo = async () => {
    await api.devReset();
    await qc.invalidateQueries();
  };

  if (wallet.isError) {
    return (
      <div className={s.wrap}>
        <StateMessage
          kind="error"
          title="Your wallet did not load"
          actions={<Button onClick={() => void wallet.refetch()}>Try again</Button>}
        >
          {wallet.error.message}
        </StateMessage>
      </div>
    );
  }

  return (
    <div className={s.wrap}>
      <header className={s.head}>
        <p className={s.k}>{w ? `${w.firstName} ${w.lastName}, wallet` : 'Wallet'}</p>
        <h1 className={s.balH}>
          <span className="sr-only">Available balance: </span>
          {w ? (
            <>
              <span className="sr-only">{formatPointsLabel(w.availablePoints)}</span>
              <span className={s.bal} aria-hidden="true">
                <Odometer value={w.availablePoints} from={rollFrom} />
              </span>
              <BalanceDelta
                value={w.availablePoints}
                initial={rollFrom !== undefined ? -(echo?.debit ?? 0) : undefined}
                className={s.delta}
              />
            </>
          ) : (
            <Skeleton h={160} w="70%" />
          )}
        </h1>
        <p className={s.unit} aria-hidden="true">
          points available to spend
        </p>
        <p className={s.lede}>
          That's everything you hold, including points that expire soon. Every redemption spends the
          earliest-expiring points first.
        </p>
        <div className={s.ctas}>
          {w && (
            <ButtonLink to={`/catalog?max=${w.availablePoints}`} size="lg">
              See what it covers
            </ButtonLink>
          )}
          <ButtonLink to="/concierge" size="lg" variant="secondary">
            Ask the concierge
          </ButtonLink>
        </div>
      </header>

      {w && (
        <section className={s.barSec} aria-labelledby="breakdown">
          <h2 id="breakdown" className="sr-only">
            Balance breakdown
          </h2>
          <div className={s.tiles} aria-hidden="true">
            {Array.from({ length: TILES }, (_, i) => (
              <i key={i} className={i < lapseTiles ? s.lapse : ''} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
          <ul className={s.legend}>
            {expiring > 0 && (
              <li>
                <i className={s.lapse} aria-hidden="true" />
                {formatPoints(expiring)} expiring{next ? ` on ${formatDate(next.expiresOn)}` : ''}
              </li>
            )}
            <li>
              <i aria-hidden="true" />
              {formatPoints(w.availablePoints - expiring)} with no expiry in the next 30 days
            </li>
          </ul>
        </section>
      )}

      {next && expiring > 0 && (
        <section className={`${s.expiry} ${urgent ? s.urgent : ''}`} aria-labelledby="exp-h">
          <div className={s.days}>
            <PixelType
              key={urgent ? 'urgent' : 'calm'}
              text={`${days} ${days === 1 ? 'DAY' : 'DAYS'}`}
              ink={urgent ? 'red' : 'orange'}
              erode={Math.max(0, 1 - days / 30) * 0.45}
              fall
              label=""
            />
          </div>
          <div className={s.expCopy}>
            <p className={s.tone}>
              <i aria-hidden="true" />
              {urgent ? 'Expiring this week' : 'Coming up'}
            </p>
            <h2 id="exp-h">
              {formatPoints(expiring)} points expire in {days} {days === 1 ? 'day' : 'days'}
            </h2>
            <ul className={s.batches}>
              {soon.map((e) => (
                <li key={e.expiresOn}>
                  <b>{formatPointsLabel(e.points)}</b>
                  <span>on {formatDate(e.expiresOn)}</span>
                </li>
              ))}
            </ul>
            <p>
              Over the last thirty days the number above sheds a tile each day. Redemptions spend these first,
              so any reward up to {formatPoints(expiring)} points uses them up.
            </p>
            <div className={s.ctas}>
              <ButtonLink to={`/catalog?max=${expiring}&sort=points-desc`} variant="accent">
                Rewards up to {formatPoints(expiring)} points
              </ButtonLink>
            </div>
          </div>
        </section>
      )}

      <section className={s.history} aria-labelledby="hist">
        <header className={s.histHead}>
          <h2 id="hist">History</h2>
          {history.data && (
            <p>
              {formatPoints(spent)} points across {history.data.length}{' '}
              {history.data.length === 1 ? 'redemption' : 'redemptions'}
            </p>
          )}
          {import.meta.env.DEV && (
            <button type="button" className={`textlink ${s.textlink}`} onClick={() => void resetDemo()}>
              Reset demo data
            </button>
          )}
        </header>
        {history.isPending ? (
          <div aria-busy="true" aria-label="Loading history" className={s.skel}>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} h={52} />
            ))}
          </div>
        ) : history.isError ? (
          <StateMessage
            kind="error"
            headingLevel={3}
            title="History did not load"
            actions={<Button onClick={() => void history.refetch()}>Try again</Button>}
          >
            {history.error.message}
          </StateMessage>
        ) : history.data.length === 0 ? (
          <StateMessage
            headingLevel={3}
            title="No redemptions yet"
            actions={<ButtonLink to="/concierge">Ask the concierge for ideas</ButtonLink>}
          >
            When you redeem a reward it shows up here with its status.
          </StateMessage>
        ) : (
          <div className={s.tableWrap} tabIndex={0} role="region" aria-labelledby="hist">
            <table className={s.table} role="table">
              <thead>
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Reward
                  </th>
                  <th scope="col" role="columnheader">
                    Date
                  </th>
                  <th scope="col" role="columnheader" className={s.hideSm}>
                    Reference
                  </th>
                  <th scope="col" role="columnheader">
                    Status
                  </th>
                  <th scope="col" role="columnheader" className={s.num}>
                    Points
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.data.map((h, i) => (
                  <tr
                    role="row"
                    key={h.id}
                    className={new Date(h.createdAt).getTime() > recentCutoff ? s.new : undefined}
                    style={{ '--r': Math.min(i, 10) } as CSSProperties}
                  >
                    <td className={s.cReward}>
                      <span className={s.reward}>
                        <img
                          src={`/images/${h.rewardId}.webp`}
                          alt=""
                          width={48}
                          height={36}
                          loading="lazy"
                        />
                        <Link to={`/rewards/${h.rewardId}`} className="textlink">
                          {h.rewardName}
                        </Link>
                        {h.quantity > 1 && <span className={s.qty}>×{h.quantity}</span>}
                      </span>
                    </td>
                    <td className={`${s.mono} ${s.cDate}`}>{formatDate(h.createdAt)}</td>
                    <td className={`${s.mono} ${s.hideSm}`}>{h.id}</td>
                    <td className={s.cStatus}>
                      <span className={`${s.status} ${s[h.status]}`}>{STATUS_LABEL[h.status]}</span>
                    </td>
                    <td className={`${s.num} ${s.cPts}`}>
                      {h.status === 'failed' ? formatPoints(0) : `−${formatPoints(h.pointsDebited)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
