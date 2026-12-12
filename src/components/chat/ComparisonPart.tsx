import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useRewardsByIds } from '../../features/catalog/queries';
import { useMediaQuery } from '../../lib/hooks';
import type { Reward } from '../../types';
import { Skeleton } from '../ui/Skeleton';
import s from './Parts.module.css';

/** Rows where one reward can win outright, computed from catalogue data, never from the cell text. */
const WINNERS: Record<string, { tag: string; spoken: string; score: (r: Reward) => number }> = {
  Points: { tag: 'Fewest', spoken: 'fewest points', score: (r) => -r.pointsCost },
  'Value per point': {
    tag: 'Best ₹/pt',
    spoken: 'best rupee value per point',
    score: (r) => Math.round((r.cashValueInr / r.pointsCost) * 100),
  },
  Delivery: { tag: 'Fastest', spoken: 'fastest delivery', score: (r) => -r.deliveryDays },
};

/** Column indexes holding the best score, or none when every reward ties. */
function winningColumns(rewards: (Reward | undefined)[], label: string): number[] {
  const rule = WINNERS[label];
  if (!rule || rewards.some((r) => !r)) return [];
  const scores = rewards.map((r) => (r ? rule.score(r) : -Infinity));
  const best = Math.max(...scores);
  const winners = scores.flatMap((score, i) => (score === best ? [i] : []));
  return winners.length === scores.length ? [] : winners;
}

interface Edges {
  /** The table is wider than its frame. */
  overflow: boolean;
  /** More columns hidden behind the sticky label column / past the right edge. */
  before: boolean;
  after: boolean;
  /** Width of the sticky label column, so the left fade starts where the scrolling columns do. */
  labelW: number;
}

/** Tracks whether a sideways scroller has more to show on either side. */
function useScrollEdges() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edges>({ overflow: false, before: false, after: false, labelW: 0 });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const label = el.querySelector('thead td');
    const next: Edges = {
      overflow: max > 1,
      before: el.scrollLeft > 1,
      after: el.scrollLeft < max - 1,
      labelW: label instanceof HTMLElement ? label.offsetWidth : 0,
    };
    setEdges((e) =>
      e.overflow === next.overflow &&
      e.before === next.before &&
      e.after === next.after &&
      e.labelW === next.labelW
        ? e
        : next,
    );
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);
  return { ref, edges, onScroll: measure };
}

/**
 * A side-by-side table, never a paragraph (J3). On narrow screens it scrolls sideways inside its own
 * frame, one reward column at a time, with the label column pinned; a fade marks the side with more.
 */
export function ComparisonPart(props: { rewardIds: string[]; rows: { label: string; values: string[] }[] }) {
  const q = useRewardsByIds(props.rewardIds);
  if (q.isPending) return <Skeleton h={220} />;
  if (q.isError) return <p className={s.missing}>The comparison could not load. Try asking again.</p>;
  return <ComparisonTable {...props} rewardsData={q.data} />;
}

function ComparisonTable({
  rewardIds,
  rows,
  rewardsData,
}: {
  rewardIds: string[];
  rows: { label: string; values: string[] }[];
  rewardsData: Reward[];
}) {
  const touch = useMediaQuery('(pointer: coarse)');
  const { ref, edges, onScroll } = useScrollEdges();
  const byId = new Map(rewardsData.map((r) => [r.id, r]));
  const rewards = rewardIds.map((id) => byId.get(id));
  const names = rewards.flatMap((r) => (r ? [r.name] : []));
  const anyWinner = rows.some((row) => winningColumns(rewards, row.label).length > 0);
  return (
    <div className={s.part}>
      {edges.overflow && (
        <p className={`${s.cmpHint} ${edges.after ? '' : s.cmpHintDone}`} aria-hidden="true">
          {touch ? 'Swipe to compare' : 'Scroll sideways to compare'}
          <i />
        </p>
      )}
      <div
        className={s.cmpFrame}
        data-before={edges.before || undefined}
        data-after={edges.after || undefined}
        style={{ '--label-w': `${edges.labelW}px` } as CSSProperties}
      >
        <div
          ref={ref}
          className={s.cmpWrap}
          tabIndex={0}
          role="region"
          aria-label={`Comparison of ${names.join(' and ')}`}
          onScroll={onScroll}
        >
          <table className={s.cmp}>
            <caption className="sr-only">
              Side by side comparison. Facts come from the catalogue.
              {anyWinner ? ' The best value in each row is marked.' : ''}
            </caption>
            <thead>
              <tr>
                <td />
                {rewards.map((r, c) => (
                  <th key={rewardIds[c]} scope="col" style={{ '--c': c } as CSSProperties}>
                    {r ? (
                      <Link to={`/rewards/${r.id}`} className={s.cmpHead}>
                        <img src={r.imageUrl} alt="" width={120} height={90} loading="lazy" />
                        <span>{r.name}</span>
                      </Link>
                    ) : (
                      'Unavailable reward'
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const winners = winningColumns(rewards, row.label);
                const rule = WINNERS[row.label];
                return (
                  <tr key={row.label} style={{ '--r': i } as CSSProperties}>
                    <th scope="row">{row.label}</th>
                    {rewardIds.map((id, c) => {
                      const won = rule && winners.includes(c);
                      return (
                        <td key={id} className={won ? s.won : undefined}>
                          {row.values[c] ?? '–'}
                          {won && (
                            <span className={s.winMark}>
                              <i aria-hidden="true" />
                              <span aria-hidden="true">{rule.tag}</span>
                              <span className="sr-only">, {rule.spoken}</span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className={s.grounded}>
        Facts from the catalogue for {names.join(' and ')}
        {anyWinner ? '. Tiles mark the best in each row.' : ''}
      </p>
    </div>
  );
}
