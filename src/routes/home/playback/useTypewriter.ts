/**
 * Types the sample conversation out once its box is a third on screen (FR-01 polish): a character
 * or four at a time, with a pause between speakers. Bumping `run` replays it. With reduced motion
 * the whole script shows at once. Returns which line is showing and how much of it.
 */
import { useEffect, useState, type RefObject } from 'react';
import type { Line } from './script';

export function useTypewriter(
  boxRef: RefObject<HTMLElement | null>,
  script: Line[],
  reduced: boolean,
  run: number,
): { i: number; chars: number } {
  const [shown, setShown] = useState({ i: -1, chars: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let timer = 0;
    let started = false;
    const play = () => {
      if (reduced) {
        setShown({ i: script.length - 1, chars: 1 });
        return;
      }
      let i = 0;
      let c = 0;
      const tick = () => {
        const line = script[i];
        if (!line) return;
        const len = 'text' in line ? line.text.length : 1;
        c = Math.min(len, c + (line.who === 'tool' ? 4 : 2));
        setShown({ i, chars: c });
        if (c >= len) {
          i += 1;
          c = 0;
          timer = window.setTimeout(tick, line.who === 'you' ? 700 : line.who === 'tool' ? 520 : 300);
        } else timer = window.setTimeout(tick, line.who === 'tool' ? 12 : 22);
      };
      tick();
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !started) {
          started = true;
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [run, reduced, script, boxRef]);

  return shown;
}
