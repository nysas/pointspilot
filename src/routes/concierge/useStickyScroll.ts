/**
 * Keeps the conversation pinned to the newest message while it streams (FR-04), but only while the
 * reader is at the bottom: scrolling up stops the follow and shows "Jump to latest", which resumes it.
 *
 * Rich parts settle after they mount (skeletons give way to cards, images and tables load), so the
 * follow also tracks the conversation's size, not only new messages. Only the reader scrolling *up*
 * stops it: content growing below, or our own smooth scroll on its way down, never does.
 */
import { useEffect, useRef, useState } from 'react';

/** Within this distance of the bottom counts as "at the bottom". */
const NEAR_PX = 80;

/** Scrolls to the bottom while following; the empty state (nothing to follow) reads from the top. */
function pinToBottom(el: HTMLElement | null, follow: boolean): number | undefined {
  if (!el || !follow) return undefined;
  el.scrollTop = el.scrollHeight;
  return el.scrollTop;
}

export function useStickyScroll(follow: unknown, active: boolean) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastTop = useRef(0);
  const live = useRef(active);
  const [atBottom, setAtBottom] = useState(true);

  // Follow new tokens only while the reader is at the bottom; never yank them back up.
  useEffect(() => {
    live.current = active;
    lastTop.current = pinToBottom(scrollRef.current, active && stick.current) ?? lastTop.current;
  }, [follow, active]);

  // Follow late layout too: a part that grows after it lands, or the pane resizing (keyboard, rotation).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      lastTop.current = pinToBottom(el, live.current && stick.current) ?? lastTop.current;
    });
    ro.observe(el);
    const watchContent = () => {
      for (const child of el.children) ro.observe(child);
    };
    watchContent();
    // The empty state is swapped for the conversation list: observe whatever is inside now.
    const mo = new MutationObserver(watchContent);
    mo.observe(el, { childList: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_PX;
    const up = el.scrollTop < lastTop.current - 2;
    lastTop.current = el.scrollTop;
    if (near) stick.current = true;
    else if (up) stick.current = false;
    setAtBottom(near);
  };
  const toBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    stick.current = true;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };
  /** Follow again from the next update, e.g. when the reader sends a message. */
  const stickToBottom = () => {
    stick.current = true;
  };

  return { scrollRef, atBottom, onScroll, toBottom, stickToBottom };
}
