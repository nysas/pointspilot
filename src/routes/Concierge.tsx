/**
 * The concierge (FR-04, FR-05, FR-08, FR-09, J2–J4). Streams token by token, renders rich parts inline,
 * keeps history across reloads, and never redeems on its own: proposals open the confirmation modal.
 * The pond keeps swimming behind the chat and ripples when something lands.
 *
 * The pieces live in `./concierge/`; this file lays out the chat column and the side column and wires
 * them to the chat state.
 */
import { useMemo, useRef, useState } from 'react';
import { Composer } from '../components/chat/Composer';
import { Message } from '../components/chat/Message';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { useChat } from '../features/chat/ChatProvider';
import { suggestedPrompts } from '../features/chat/suggestions';
import { useWallet } from '../features/wallet/queries';
import { useDocumentTitle, useMediaQuery } from '../lib/hooks';
import s from './Concierge.module.css';
import { replyAnnouncement } from './concierge/announce';
import { ChatHeader } from './concierge/ChatHeader';
import { ConciergePond } from './concierge/ConciergePond';
import { ContextStrip } from './concierge/ContextStrip';
import { EmptyState } from './concierge/EmptyState';
import { IS_DEV } from './concierge/failureDrills';
import { SidePanel } from './concierge/side/SidePanel';
import { useDeepLinkPrompts } from './concierge/useDeepLinkPrompts';
import { useKeyboardViewport } from './concierge/useKeyboardViewport';
import { usePondEffects } from './concierge/usePondEffects';
import { useStickyScroll } from './concierge/useStickyScroll';

function ChatView() {
  const chat = useChat();
  const { state, isStreaming } = chat;
  const wallet = useWallet();
  const w = wallet.data;
  const messages = state.messages;
  const empty = messages.length === 0;
  const [showSteps, setShowSteps] = useState(IS_DEV);
  const wide = useMediaQuery('(min-width: 981px)');
  const suggestions = useMemo(() => suggestedPrompts(wallet.data), [wallet.data]);
  const balanceAnchor = useRef<HTMLParagraphElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useDeepLinkPrompts();
  useKeyboardViewport(pageRef);
  const { scrollRef, atBottom, onScroll, toBottom, stickToBottom } = useStickyScroll(messages, !empty);
  const pond = usePondEffects(messages, w?.availablePoints, balanceAnchor);

  const send = (text: string) => {
    stickToBottom();
    chat.send(text);
    pond.rippleOnSend();
  };

  // Screen readers hear "replying" once, then the finished reply, not every token.
  const announce = replyAnnouncement(messages.at(-1));
  const lastMeta = [...messages].reverse().find((m) => m.meta)?.meta;

  return (
    <div ref={pageRef} className={s.page}>
      <ConciergePond wide={wide} onReady={pond.onReady} />

      <div className={s.layout}>
        <section className={s.chat} aria-labelledby="concierge-title">
          <ChatHeader showSteps={showSteps} onToggleSteps={() => setShowSteps((v) => !v)} />
          <ContextStrip />

          <div ref={scrollRef} className={s.list} onScroll={onScroll} data-lenis-prevent>
            {empty ? (
              <EmptyState w={w} suggestions={suggestions} onSend={send} />
            ) : (
              <ol className={s.msgs} aria-label="Conversation">
                {messages.map((m, i) => (
                  <Message
                    key={m.id}
                    message={m}
                    isLast={i === messages.length - 1}
                    showSteps={showSteps}
                    onRetry={chat.retry}
                  />
                ))}
              </ol>
            )}
          </div>

          <div className={s.foot}>
            {!atBottom && !empty && (
              <button type="button" className={s.jump} onClick={toBottom}>
                Jump to latest
              </button>
            )}
            {state.memory.length > 0 && (
              <div className={s.memory}>
                <span id="memory-label">Pilot remembers</span>
                <ul aria-labelledby="memory-label">
                  {state.memory.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            <Composer
              key={state.chatId}
              streaming={isStreaming}
              onSend={send}
              onStop={chat.stop}
              placeholder={
                !empty
                  ? 'Ask a follow-up'
                  : wide
                    ? 'Ask for ideas, a comparison or a redemption'
                    : 'Ask Pilot for ideas'
              }
            />
          </div>
          <div className="sr-only" aria-live="polite" aria-atomic="true">
            {announce}
          </div>
        </section>

        <SidePanel w={w} lastMeta={lastMeta} balanceAnchor={balanceAnchor} />
      </div>
    </div>
  );
}

export default function Concierge() {
  useDocumentTitle('Concierge');
  const chat = useChat();
  return (
    <ErrorBoundary area="The concierge" onReset={() => chat.newChat()}>
      <ChatView />
    </ErrorBoundary>
  );
}
