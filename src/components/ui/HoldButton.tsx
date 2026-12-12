import { useEffect, useRef, useState, type ReactNode } from 'react';
import s from './HoldButton.module.css';

const HOLD_MS = 900;
/** The fill is laid in this many tiles, one column at a time. */
const TILES = 16;
/** How far a finger may drift off the button before the hold counts as abandoned. */
const SLOP_PX = 16;

/**
 * Confirm by pressing and holding, so a stray tap never spends points.
 * Keyboard and assistive-technology activation (a click with detail 0) confirms straight away:
 * that is already a deliberate action, and holding is not possible for everyone.
 */
export function HoldButton({
  onConfirm,
  disabled = false,
  busy = false,
  children,
  hintId,
}: {
  onConfirm: () => void;
  disabled?: boolean;
  /** The request is in flight: the fill stays full and pulses. */
  busy?: boolean;
  children: ReactNode;
  hintId?: string;
}) {
  const [p, setP] = useState(0);
  const [holding, setHolding] = useState(false);
  const raf = useRef(0);
  const start = useRef(0);
  const fired = useRef(false);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const cancel = () => {
    cancelAnimationFrame(raf.current);
    setHolding(false);
    if (!fired.current) setP(0);
  };
  const begin = () => {
    if (disabled) return;
    fired.current = false;
    setHolding(true);
    start.current = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start.current) / HOLD_MS);
      setP(k);
      if (k < 1) raf.current = requestAnimationFrame(tick);
      else {
        fired.current = true;
        onConfirm();
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  return (
    <button
      type="button"
      className={`${s.hold} ${busy ? s.busy : ''} ${holding ? s.holding : ''}`}
      style={{ ['--p' as string]: Math.ceil(p * TILES) / TILES, ['--tiles' as string]: TILES }}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-describedby={hintId}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Capture the pointer: the label changes while holding, and nothing that shifts under a still
        // finger may count as letting go. Sliding well off the button still cancels (onPointerMove).
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // No capture (an old browser, or a synthetic event): the hold still works without it.
        }
        begin();
      }}
      onPointerMove={(e) => {
        if (!holding) return;
        const r = e.currentTarget.getBoundingClientRect();
        const off =
          e.clientX < r.left - SLOP_PX ||
          e.clientX > r.right + SLOP_PX ||
          e.clientY < r.top - SLOP_PX ||
          e.clientY > r.bottom + SLOP_PX;
        if (off) cancel();
      }}
      onPointerUp={cancel}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.detail === 0 && !disabled) onConfirm();
      }}
    >
      <span className={s.fill} aria-hidden="true" />
      <span className={s.label}>{p > 0 && p < 1 && !busy ? 'Keep holding…' : children}</span>
    </button>
  );
}

export const holdHintClass = s.hint;
