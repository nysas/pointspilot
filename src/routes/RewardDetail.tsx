/** FR-03: description, delivery, points, and "Ask the concierge about this". */
import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RewardCard } from '../components/catalog/RewardCard';
import { MosaicArt } from '../components/mosaic/MosaicArt';
import { PixelType } from '../components/mosaic/PixelType';
import { Button, ButtonLink } from '../components/ui/Button';
import { CopyId } from '../components/ui/CopyId';
import { CoverTiles } from '../components/ui/CoverTiles';
import { Skeleton } from '../components/ui/Skeleton';
import { StateMessage } from '../components/ui/StateMessage';
import { useReward, useRewards } from '../features/catalog/queries';
import { useRedeem } from '../features/wallet/RedeemProvider';
import { useWallet } from '../features/wallet/queries';
import { CATEGORY_LABELS, deliveryLabel, formatInr, formatPoints, valuePerPoint } from '../lib/format';
import { ApiError } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import type { Reward } from '../types';
import cat from './Catalog.module.css';
import s from './RewardDetail.module.css';

/** Close in kind (same category or a shared tag) and then in price. */
function Similar({ reward, balance }: { reward: Reward; balance?: number }) {
  const q = useRewards({ sort: 'featured', pageSize: 60, inStock: true });
  const items = (q.data?.items ?? [])
    .filter(
      (r) =>
        r.id !== reward.id && (r.category === reward.category || r.tags.some((t) => reward.tags.includes(t))),
    )
    .sort((a, b) => Math.abs(a.pointsCost - reward.pointsCost) - Math.abs(b.pointsCost - reward.pointsCost))
    .slice(0, 4);
  if (!items.length && !q.isError) return null;
  return (
    <section className={s.similar} aria-labelledby="similar">
      <h2 id="similar">Close in price and kind</h2>
      {q.isError ? (
        <StateMessage
          kind="error"
          title="Related rewards did not load"
          actions={<Button onClick={() => void q.refetch()}>Try again</Button>}
        />
      ) : (
        <ul className={cat.grid}>
          {items.map((r, i) => (
            <li key={r.id} className={cat.cell} style={{ '--i': i } as CSSProperties}>
              <RewardCard reward={r} balance={balance} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function RewardDetail() {
  const { id = '' } = useParams();
  const reward = useReward(id);
  const wallet = useWallet();
  const { openRedeem, hasConfirmation } = useRedeem();
  const navigate = useNavigate();
  const [hot, setHot] = useState(false);
  const r = reward.data;
  useDocumentTitle(r?.name ?? 'Reward');

  if (reward.isPending) {
    return (
      <div className={s.wrap} aria-busy="true" aria-label="Loading reward">
        <div className={s.crumbs}>
          <Skeleton w={220} h={12} />
        </div>
        <div className={s.grid}>
          <Skeleton h={0} style={{ aspectRatio: '4 / 3', height: 'auto' }} />
          <div className={s.info}>
            <Skeleton w="40%" h={14} />
            <Skeleton w="90%" h={72} />
            <Skeleton h={60} />
            <Skeleton w="50%" h={80} />
          </div>
        </div>
      </div>
    );
  }

  if (reward.isError || !r) {
    const notFound = reward.error instanceof ApiError && reward.error.status === 404;
    if (notFound) {
      return (
        <div className={`${s.wrap} ${s.missing}`}>
          <div className={s.missingWord}>
            <PixelType text="404" ink="red" fall erode={0.12} label="" />
          </div>
          <h1>Reward unavailable</h1>
          <p className={s.lede}>This koi swam off. It may have been taken out of the catalogue.</p>
          <ButtonLink to="/catalog">Back to the catalogue</ButtonLink>
        </div>
      );
    }
    return (
      <div className={s.wrap}>
        <StateMessage
          kind="error"
          title="This reward did not load"
          actions={<Button onClick={() => void reward.refetch()}>Try again</Button>}
        >
          {reward.error?.message}
        </StateMessage>
      </div>
    );
  }

  const balance = wallet.data?.availablePoints;
  const short = balance === undefined ? 0 : r.pointsCost - balance;
  // The stable target lets the provider find an unresolved confirmation after a lost response.
  const target = { rewardId: r.id, quantity: 1, source: 'detail' } as const;
  // An unresolved confirmation keeps the button live even if a wallet refresh now reads as short.
  const recovering = hasConfirmation(target);
  const blocked = !recovering && (!r.inStock || balance === undefined || short > 0);
  const why = recovering
    ? null
    : !r.inStock
      ? 'It is out of stock for now. The concierge can suggest something close that is in stock.'
      : short > 0
        ? 'Not enough points yet. The concierge can find something similar within your balance.'
        : null;

  const askConcierge = () => {
    navigate(`/concierge?about=${r.id}`);
  };

  return (
    <div className={s.wrap}>
      <nav aria-label="Breadcrumb">
        <ol className={s.crumbs}>
          <li>
            <Link to="/catalog" className="textlink">
              Catalogue
            </Link>
          </li>
          <li>
            <Link to={`/catalog?category=${r.category}`} className="textlink">
              {CATEGORY_LABELS[r.category]}
            </Link>
          </li>
          <li aria-current="page">{r.name}</li>
        </ol>
      </nav>

      <div className={s.grid}>
        <figure
          className={s.art}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHot(true)}
          onPointerLeave={() => setHot(false)}
        >
          <button
            type="button"
            className={s.artBtn}
            aria-pressed={hot}
            aria-label={hot ? 'Put the tiles back' : 'Pull the tiles apart'}
            onClick={() => setHot((h) => !h)}
          >
            <MosaicArt
              reward={r}
              cols={24}
              rows={18}
              burst={hot}
              scheme={r.inStock ? undefined : 'ink'}
              label={`Illustration of ${r.name}`}
            />
          </button>
          <figcaption className={s.k}>{hot ? 'Exploded' : 'Hover or tap to pull the tiles apart'}</figcaption>
        </figure>

        <div className={s.info}>
          <p className={s.k}>
            {r.brand}, {CATEGORY_LABELS[r.category]}
          </p>
          <h1 className={s.name}>{r.name}</h1>
          <p className={s.lede}>{r.description}</p>

          <p className={s.price}>
            <span className="sr-only">Costs </span>
            <span className={s.pts}>{formatPoints(r.pointsCost)}</span>
            <span className={s.unit}>
              points
              <br />
              about {formatInr(r.cashValueInr)} of value
            </span>
          </p>

          <dl className={s.facts}>
            <div>
              <dt className={s.k}>Delivery</dt>
              <dd>{deliveryLabel(r.deliveryDays)}</dd>
            </div>
            <div>
              <dt className={s.k}>Value per point</dt>
              <dd className="num">{valuePerPoint(r.cashValueInr, r.pointsCost)}</dd>
            </div>
            <div>
              <dt className={s.k}>Stock</dt>
              <dd>{r.inStock ? 'In stock' : 'Out of stock'}</dd>
            </div>
            <div>
              <dt className={s.k}>ID</dt>
              <dd>
                <CopyId id={r.id} />
              </dd>
            </div>
          </dl>

          {balance !== undefined ? (
            <div className={s.afford}>
              <CoverTiles cover={r.inStock ? balance / r.pointsCost : 0} size="lg" />
              <p>
                {short > 0 ? (
                  <>
                    You hold <b className="num">{formatPoints(balance)}</b>, which leaves{' '}
                    <b className={`num ${s.debit}`}>{formatPoints(short)}</b> to go.
                  </>
                ) : (
                  <>
                    Your balance {r.inStock ? 'covers' : 'would cover'} it, with{' '}
                    <b className="num">{formatPoints(-short)}</b> points left over.
                  </>
                )}
              </p>
            </div>
          ) : (
            <Skeleton h={40} />
          )}

          <div className={s.ctas}>
            <Button
              size="lg"
              disabled={blocked}
              aria-describedby={why ? 'why-disabled' : undefined}
              onClick={() => openRedeem(target)}
            >
              Redeem for {formatPoints(r.pointsCost)} points
            </Button>
            <Button size="lg" variant="secondary" onClick={askConcierge}>
              Ask the concierge about it
            </Button>
          </div>
          {why && (
            <p id="why-disabled" className={s.why}>
              {why}
            </p>
          )}

          {r.tags.length > 0 && (
            <ul className={s.tags} aria-label="Tags">
              {r.tags.map((t) => (
                <li key={t}>
                  <Link to={`/catalog?q=${encodeURIComponent(t)}`}>#{t}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Similar reward={r} balance={balance} />
    </div>
  );
}
