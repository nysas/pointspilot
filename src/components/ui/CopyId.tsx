import { useEffect, useRef, useState } from 'react';
import s from './CopyId.module.css';

/**
 * An ID you can copy with one click: a small tile flashes teal and the label reads "Copied" for a
 * moment. The status is announced politely; nothing moves the layout.
 */
export function CopyId({ id, label = 'reward ID' }: { id: string; label?: string }) {
  const [copied, setCopied] = useState(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      return; // Clipboard blocked: the ID is still selectable text.
    }
    setCopied((n) => n + 1);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(0), 1600);
  };

  return (
    <>
      <button type="button" className={`${s.btn} ${copied ? s.done : ''}`} onClick={() => void copy()}>
        {/* The name comes from the visible text ("rw_1042 Copy"), plus a hidden noun (WCAG 2.5.3). */}
        <span className={s.id}>{id}</span>{' '}
        <span key={copied} className={s.tile} aria-hidden="true">
          <i />
          <i />
        </span>
        <span className={s.hint}>{copied ? 'Copied' : 'Copy'}</span>
        <span className="sr-only"> {label}</span>
      </button>
      <span className="sr-only" role="status">
        {copied ? `${id} copied` : ''}
      </span>
    </>
  );
}
