/**
 * Dev only: arm a failure for the next reply (FR-04 error and retry states) and jump to the log of
 * every LLM call. Each drill is a toggle button; pressing the armed one disarms it.
 */
import { Link } from 'react-router-dom';
import { useChat } from '../../../features/chat/ChatProvider';
import { FAILS } from '../failureDrills';
import s from '../Side.module.css';
import { SideBlock } from './SideBlock';

export function FailureDrillsBlock() {
  const chat = useChat();
  return (
    <SideBlock id="dev" title="Dev: failure drills" className={s.dev}>
      <p className={s.muted}>Make the next reply fail to check the error and retry states.</p>
      <div className={s.devBtns}>
        {FAILS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={chat.debugFail === f.id}
            onClick={() => chat.setDebugFail(chat.debugFail === f.id ? null : f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <Link to="/observability" className={`textlink ${s.textlink}`}>
        All LLM calls
      </Link>
    </SideBlock>
  );
}
