/**
 * Reach (FR-01: the balance and what it covers). Slide a points balance and watch the wall of every
 * reward light up as it becomes affordable; the copy counts how many are in reach and names the next
 * one up. Starts at the live balance, with a one-off run-up from zero when motion is allowed.
 */
import { useMemo, useRef } from 'react';
import { useWallet } from '../../../features/wallet/queries';
import { formatPoints } from '../../../lib/format';
import { useReducedMotion } from '../../../lib/hooks';
import { useAllRewards } from '../shared';
import sh from '../shared.module.css';
import s from './Reach.module.css';
import { ReachTrack } from './ReachTrack';
import { SpringPoints } from './SpringPoints';
import { useBalanceSlider } from './useBalanceSlider';
import { WallTile } from './WallTile';

export function Reach() {
  const wallet = useWallet();
  const all = useAllRewards();
  const reduced = useReducedMotion();
  const sec = useRef<HTMLElement>(null);
  const bal = wallet.data?.availablePoints;
  const sorted = useMemo(() => all.data?.items ?? [], [all.data]);
  const stock = useMemo(() => sorted.filter((r) => r.inStock), [sorted]);
  const max = Math.max(10_000, Math.ceil((sorted.at(-1)?.pointsCost ?? 150_000) / 10_000) * 10_000);
  const slider = useBalanceSlider({
    sectionRef: sec,
    bal,
    max,
    stock,
    ready: !!all.data && bal !== undefined,
    reduced,
  });
  const { value, delays } = slider;

  if (!all.data) return null;
  const n = stock.filter((r) => r.pointsCost <= value).length;
  const atBal = bal === undefined || value === bal;
  const nextUp = stock.find((r) => r.pointsCost > value);

  return (
    <section ref={sec} className={`${sh.wrap} ${s.reach}`} aria-labelledby="reach-title">
      <div className={s.reachHead}>
        <h2 id="reach-title" className={sh.h2}>
          Slide the balance, watch the wall
        </h2>
        <p className={sh.lede}>
          At <b className="num">{formatPoints(value)}</b> points,{' '}
          <b key={n} className={s.pop}>
            {n}
          </b>{' '}
          of the {stock.length} rewards in stock are within reach. Each tile flips from ledger ink to colour
          the moment that balance covers it.
        </p>
      </div>

      <div className={s.reachCtl}>
        <output className={s.reachValue} htmlFor="reach-range" aria-live="off">
          <SpringPoints value={value} max={max} reduced={reduced} />
          <span className={s.reachNext}>
            {nextUp
              ? `Next: ${nextUp.name}, ${formatPoints(nextUp.pointsCost - value)} more`
              : 'Every reward in stock is covered'}
          </span>
        </output>
        <ReachTrack
          value={value}
          from={slider.from}
          up={slider.up}
          live={slider.live}
          max={max}
          bal={bal}
          stock={stock}
          n={n}
          onPointerDown={slider.stop}
          onKeyDown={slider.onKeyDown}
          onChange={slider.onChange}
        />
        <button
          type="button"
          className={`${s.reachReset} ${atBal ? s.idle : ''}`}
          onClick={slider.reset}
          aria-disabled={atBal}
        >
          {bal === undefined ? 'Back to my balance' : `Back to my ${formatPoints(bal)}`}
        </button>
      </div>

      <ul className={`${s.wall} ${slider.live ? s.live : ''}`} aria-label="Every reward, cheapest first">
        {sorted.map((r) => (
          <WallTile key={r.id} r={r} lit={r.inStock && r.pointsCost <= value} delay={delays.get(r.id) ?? 0} />
        ))}
      </ul>
    </section>
  );
}
