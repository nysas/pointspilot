/**
 * The reward the conversation is about (FR-03: chat opened from a reward page). Shows it with a link
 * back to its page and a button to drop it from context. Renders nothing until that reward has loaded.
 */
import { Link } from 'react-router-dom';
import { useReward } from '../../features/catalog/queries';
import { useChat } from '../../features/chat/ChatProvider';
import s from '../Concierge.module.css';

export function ContextStrip() {
  const chat = useChat();
  const id = chat.state.contextRewardId;
  const reward = useReward(id ?? undefined);
  if (!id || !reward.data) return null;
  const r = reward.data;
  return (
    <div className={s.ctx}>
      <img src={r.imageUrl} alt="" width={40} height={30} />
      <span>
        Talking about <Link to={`/rewards/${r.id}`}>{r.name}</Link>
      </span>
      <button type="button" aria-label={`Stop talking about ${r.name}`} onClick={() => chat.setContext(null)}>
        <svg viewBox="0 0 10 10" aria-hidden="true" shapeRendering="crispEdges">
          <path d="M1 1h2v2H1zM3 3h2v2H3zM5 5h2v2H5zM7 7h2v2H7zM7 1h2v2H7zM5 3h2v2H5zM3 5h2v2H3zM1 7h2v2H1z" />
        </svg>
      </button>
    </div>
  );
}
