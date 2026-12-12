/**
 * The concierge's suggestions at the end of the sample conversation (FR-01: featured rewards via the
 * concierge): real rewards linking to their pages, each marked covered or not against the balance.
 */
import { Link } from 'react-router-dom';
import { CoverTiles } from '../../../components/ui/CoverTiles';
import { formatPoints } from '../../../lib/format';
import type { Reward } from '../../../types';
import s from './Playback.module.css';

interface Props {
  ids: string[];
  byId: ReadonlyMap<string, Reward>;
  bal: number | undefined;
}

export function Picks({ ids, byId, bal }: Props) {
  return (
    <ul className={s.picks} aria-label="Suggested rewards">
      {ids.map((id) => {
        const r = byId.get(id);
        if (!r) return null;
        return (
          <li key={id}>
            <Link to={`/rewards/${id}`}>
              <img src={r.imageUrl} alt="" loading="lazy" width={72} height={58} />
              <span>
                <b>{r.name}</b>
                <span className="num">
                  {formatPoints(r.pointsCost)} pts
                  {bal !== undefined && (r.pointsCost <= bal ? ', covered' : '')}
                </span>
              </span>
              {bal !== undefined && <CoverTiles cover={bal / r.pointsCost} className={s.cover} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
