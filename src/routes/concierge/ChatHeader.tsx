/**
 * The chat column's header (FR-04, FR-08): who you are talking to and what it is doing ("Working on
 * it" while streaming, or the dev drill that is armed), a dev-only "Tool calls" toggle, and "New chat",
 * which starts a fresh conversation.
 */
import { LogoMark } from '../../components/shell/Logo';
import { useChat } from '../../features/chat/ChatProvider';
import s from '../Concierge.module.css';
import { FAILS, IS_DEV } from './failureDrills';

interface Props {
  showSteps: boolean;
  onToggleSteps: () => void;
}

export function ChatHeader({ showSteps, onToggleSteps }: Props) {
  const chat = useChat();
  const status = chat.isStreaming
    ? 'Working on it'
    : chat.debugFail
      ? `Next reply will fail: ${FAILS.find((f) => f.id === chat.debugFail)?.label ?? ''}`
      : 'Rewards concierge';

  return (
    <header className={s.head}>
      <span className={s.mark} aria-hidden="true">
        <LogoMark size={30} />
      </span>
      <div className={s.who}>
        <h1 id="concierge-title">Pilot</h1>
        <span>{status}</span>
      </div>
      <div className={s.tools}>
        {IS_DEV && (
          <button
            type="button"
            className={`${s.tool} ${showSteps ? s.on : ''}`}
            aria-pressed={showSteps}
            onClick={onToggleSteps}
          >
            Tool calls
          </button>
        )}
        <button type="button" className={s.tool} onClick={() => chat.newChat()}>
          New chat
        </button>
      </div>
    </header>
  );
}
