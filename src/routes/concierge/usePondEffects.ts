/**
 * The pond behind the concierge answers the chat (FR-04/FR-05 feedback, J2–J4): a ripple when you
 * send, a big one when a card, table or proposal lands, a softer one when a reply finishes streaming,
 * and the biggest right under the balance when points are spent (a redemption, FR-06). Owns the pond
 * engine handle: pass `onReady` to `<Pond>` and call `rippleOnSend` from the send handler.
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { MosaicPond } from '../../components/mosaic/engine';
import type { UiMessage } from '../../features/chat/chatReducer';

export function usePondEffects(
  messages: UiMessage[],
  balance: number | undefined,
  /** The balance figure, so a redemption's drop lands under it. */
  balanceAnchor: RefObject<HTMLElement | null>,
) {
  const engine = useRef<MosaicPond | null>(null);

  // A ripple whenever a card, table or proposal lands.
  const richCount = useMemo(
    () => messages.reduce((n, m) => n + m.parts.filter((p) => p.type !== 'text').length, 0),
    [messages],
  );
  const lastRich = useRef(richCount);
  useEffect(() => {
    if (richCount > lastRich.current)
      engine.current?.drop(
        window.innerWidth * (0.55 + Math.random() * 0.35),
        window.innerHeight * (0.3 + Math.random() * 0.4),
        4,
        3,
      );
    lastRich.current = richCount;
  }, [richCount]);

  // A softer ripple when a reply finishes streaming.
  const lastStatus = messages.at(-1)?.role === 'assistant' ? messages.at(-1)?.status : undefined;
  const prevStatus = useRef(lastStatus);
  useEffect(() => {
    if (prevStatus.current === 'streaming' && lastStatus === 'done')
      engine.current?.drop(window.innerWidth * 0.8, window.innerHeight * 0.66, 3, 2);
    prevStatus.current = lastStatus;
  }, [lastStatus]);

  // Points spent (a redemption from a proposal): the pond takes a big drop right under the balance.
  const prevBalance = useRef(balance);
  useEffect(() => {
    const prev = prevBalance.current;
    prevBalance.current = balance;
    if (prev === undefined || balance === undefined || prev === balance) return;
    const r = balanceAnchor.current?.getBoundingClientRect();
    const x = r?.width ? r.left + r.width / 2 : window.innerWidth * 0.8;
    const y = r?.height ? r.top + r.height / 2 : window.innerHeight * 0.3;
    engine.current?.drop(x, y, 5, 3.6);
  }, [balance, balanceAnchor]);

  return {
    onReady: (e: MosaicPond | null) => {
      engine.current = e;
    },
    /** A ripple near the composer as a message goes out. */
    rippleOnSend: () => engine.current?.drop(window.innerWidth * 0.3, window.innerHeight * 0.85, 4, 2.4),
  };
}
