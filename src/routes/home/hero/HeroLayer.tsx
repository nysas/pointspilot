/**
 * The hero copy (FR-01: the balance up front, what expires next, the way into the concierge and the
 * catalogue), rendered twice at exactly the same geometry. The "after" layer is the real one; the
 * "before" layer repaints the same words as a printed statement, is hidden from assistive tech and
 * out of the tab order, and is clipped to the left of the seam. Wherever the seam sits, even
 * straight through the number, the balance still reads.
 */
import { Link } from 'react-router-dom';
import { ButtonLink } from '../../../components/ui/Button';
import { Odometer } from '../../../components/ui/Odometer';
import { Skeleton } from '../../../components/ui/Skeleton';
import { formatDate, formatPoints, formatPointsLabel } from '../../../lib/format';
import sh from '../shared.module.css';
import s from './HeroLayer.module.css';
import type { HeroFacts } from './useHeroData';

const STATEMENT_MONTH = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export function HeroLayer({
  variant,
  f,
  across = false,
}: {
  variant: 'before' | 'after';
  f: HeroFacts;
  /** The seam runs across the hero (portrait phones), so the statement is above it, not left of it. */
  across?: boolean;
}) {
  const before = variant === 'before';
  const tab = before ? -1 : undefined;
  const Title = before ? 'p' : 'h1';
  const bal = f.w?.availablePoints;
  return (
    <div className={`${s.layer} ${before ? s.before : s.after}`} aria-hidden={before || undefined}>
      {before && <Ledger f={f} />}

      <div className={s.copy} data-hero-copy={before ? undefined : ''}>
        <p className={s.kicker}>{f.w ? `Hi ${f.w.firstName}, you have` : 'Your balance'}</p>
        <Title id={before ? undefined : 'hero-title'} className={s.title}>
          <span className={s.titleBal}>
            {bal !== undefined ? (
              <>
                <span className="sr-only">{formatPointsLabel(bal)}</span>
                <span className={s.titleN} aria-hidden="true">
                  <Odometer value={bal} />
                </span>
                <span className={s.titleU} aria-hidden="true">
                  points
                </span>
              </>
            ) : f.walletError ? (
              <span>Your points</span>
            ) : (
              <Skeleton w="5.4em" h="0.82em" className={s.titleSkel} />
            )}
          </span>{' '}
          <span className={s.titleTail}>
            {f.within !== undefined ? `can become ${f.within} things` : 'can become all sorts of things'}
          </span>
        </Title>

        <div className={s.row}>
          <div className={s.plate}>
            <dl>
              <div>
                <dt>Within reach</dt>
                <dd>
                  {f.within !== undefined && f.inStock !== undefined
                    ? `${f.within} of ${f.inStock} rewards in stock`
                    : f.walletError
                      ? 'Balance did not load'
                      : '…'}
                </dd>
              </div>
              {f.soon && (
                <div className={s.warn}>
                  <dt>Expiring {formatDate(f.soon.expiresOn)}</dt>
                  <dd>
                    {formatPoints(f.expiring)} <span className={s.unitSm}>points</span>
                  </dd>
                </div>
              )}
            </dl>
            <Link to="/wallet" className={s.plateLink} tabIndex={tab}>
              {f.walletError ? 'Open the wallet to try again' : 'Open the wallet and history'}
            </Link>
          </div>
          <p id={before ? undefined : 'hero-how'} className={s.lede}>
            {across
              ? 'Drag the seam. Above it is a statement; below it is what that balance covers. Every koi is a reward: tap one to open it.'
              : 'Drag the seam. Left of it is a statement; right of it is what that balance covers. Every koi is a reward: point at one for its price, tap it to open it.'}
          </p>
        </div>

        <div className={`${sh.ctas} ${s.ctas}`}>
          <ButtonLink to="/concierge" variant="accent" size="lg" tabIndex={tab}>
            Ask the concierge
          </ButtonLink>
          <ButtonLink to="/catalog" variant="secondary" size="lg" tabIndex={tab}>
            Browse {f.total ?? ''} rewards
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

/** The statement column, only in the "before" layer: how most people see their points. */
function Ledger({ f }: { f: HeroFacts }) {
  const bal = f.w?.availablePoints;
  return (
    <div className={s.ledger}>
      <p className={s.ledgerHead}>Statement, {STATEMENT_MONTH}</p>
      <dl>
        <div>
          <dt>Available</dt>
          <dd>{bal !== undefined ? formatPoints(bal) : '…'}</dd>
        </div>
        {f.soon && (
          <div>
            <dt>Expiring {formatDate(f.soon.expiresOn)}</dt>
            <dd>{formatPoints(f.expiring)}</dd>
          </div>
        )}
        <div>
          <dt>Rewards in stock</dt>
          <dd>{f.inStock ?? '…'}</dd>
        </div>
      </dl>
      <p className={s.ledgerFoot}>This is how most people see their points.</p>
    </div>
  );
}
