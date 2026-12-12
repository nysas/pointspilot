/**
 * Keeps the composer above the on-screen keyboard. Phones shrink only the visual viewport when the
 * keyboard opens, so `100dvh` still reaches under it; while a text field is focused and the visual
 * viewport is clearly shorter than the window, this sets `--chat-vh` on the page to the visible
 * height and the fixed-height layout shrinks to fit. Pinch zoom (scale above 1) is left alone.
 */
import { useEffect, type RefObject } from 'react';

/** Smaller differences are browser chrome (a URL bar sliding), not a keyboard. */
const KEYBOARD_MIN_PX = 120;

export function useKeyboardViewport(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement;
        const typing = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
        const keyboard = typing && vv.scale <= 1.01 && window.innerHeight - vv.height > KEYBOARD_MIN_PX;
        if (keyboard) {
          el.style.setProperty('--chat-vh', `${Math.round(vv.height)}px`);
          // Some browsers pan the page to reveal the field; the layout now fits, so undo it.
          if (window.scrollY) window.scrollTo(0, 0);
        } else el.style.removeProperty('--chat-vh');
      });
    };
    vv.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, [ref]);
}
