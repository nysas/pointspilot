import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { smooth } from '../../../lib/smooth';
import { lockScroll, prefersReducedMotion, trapTabWithin, unlockScroll } from '../menu/dom';
import { CHORD_MS, GO_TO, chordTarget, hasCommandModifier, isTypingTarget } from './keys';
import s from './ShortcutSheet.module.css';

const CLOSE_MS = 200;

/** Another modal (the menu, the redeem dialog) owns the keyboard right now. */
function otherModalOpen(mine: HTMLDialogElement | null): boolean {
  if (document.documentElement.classList.contains('menu-open')) return true;
  return Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]')).some((el) => el !== mine);
}

/**
 * Goes to a page through a real same-origin link click, so the shell's tile wipe and scroll reset
 * run exactly as they do for any link in the app.
 */
function go(to: string): void {
  const a = document.createElement('a');
  a.href = to;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className={s.keys}>
      {keys.map((k, i) => (
        <span key={k} className={s.keyWrap}>
          {i > 0 && <span className={s.then}>then</span>}
          <kbd className={s.key} data-lead={keys.length > 1 && i === 0 ? '' : undefined}>
            {k}
          </kbd>
        </span>
      ))}
    </span>
  );
}

/**
 * "?" opens a sheet of the keyboard shortcuts; "g" then a letter goes to a page. Keys are ignored
 * while the user types in a field, while another modal is open, and with Ctrl, Cmd or Alt held.
 */
export function ShortcutSheet() {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [chord, setChord] = useState(false);
  const closeTimer = useRef(0);

  const show = useCallback(() => {
    const d = ref.current;
    if (!d || d.open) return;
    window.clearTimeout(closeTimer.current);
    setClosing(false);
    d.showModal();
    setOpen(true);
  }, []);

  // Play the exit, then close the native dialog (focus returns to where it was).
  const hide = useCallback((instant = false) => {
    const d = ref.current;
    if (!d?.open) return;
    if (instant || prefersReducedMotion()) {
      d.close();
      return;
    }
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => d.close(), CLOSE_MS);
  }, []);

  useEffect(() => {
    let waiting = false;
    let timer = 0;
    const stopWaiting = () => {
      waiting = false;
      window.clearTimeout(timer);
      setChord(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || hasCommandModifier(e) || isTypingTarget(e.target)) return;
      const sheet = ref.current;
      const sheetOpen = !!sheet?.open;
      if (!sheetOpen && otherModalOpen(sheet)) {
        if (waiting) stopWaiting();
        return;
      }
      if (waiting) {
        stopWaiting();
        const to = chordTarget(e.key);
        if (to) {
          e.preventDefault();
          hide(true);
          go(to);
          return;
        }
      }
      if (e.key === '?') {
        e.preventDefault();
        if (sheetOpen) hide();
        else show();
      } else if (e.key === 'g' || e.key === 'G') {
        waiting = true;
        setChord(true);
        timer = window.setTimeout(stopWaiting, CHORD_MS);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [show, hide]);

  // While open, the page stays put underneath.
  useEffect(() => {
    if (!open) return;
    lockScroll();
    smooth.stop();
    return () => {
      unlockScroll();
      smooth.start();
    };
  }, [open]);

  // A click on the backdrop (the dialog box itself, outside the card) closes, as Esc does.
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === d) hide();
    };
    d.addEventListener('click', onClick);
    return () => {
      d.removeEventListener('click', onClick);
      window.clearTimeout(closeTimer.current);
    };
  }, [hide]);

  const onKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => trapTabWithin(ref.current, e.nativeEvent);

  return (
    <>
      <dialog
        ref={ref}
        className={`${s.sheet} ${closing ? s.closing : ''}`}
        aria-labelledby={titleId}
        data-lenis-prevent
        onKeyDown={onKeyDown}
        onCancel={(e) => {
          e.preventDefault();
          hide();
        }}
        onClose={() => {
          setOpen(false);
          setClosing(false);
        }}
      >
        <div className={s.card}>
          <div className={s.head}>
            <p className={s.kicker}>
              <i />
              <i />
              <i />
              Keyboard
            </p>
            <h2 id={titleId} className={s.title}>
              Shortcuts
            </h2>
            <button type="button" className={s.x} onClick={() => hide()}>
              Close
            </button>
          </div>

          <section className={s.group} aria-labelledby={`${titleId}-go`}>
            <h3 id={`${titleId}-go`} className={s.groupTitle}>
              Go to
            </h3>
            <dl className={s.list}>
              {GO_TO.map((g) => (
                <div key={g.key} className={s.row}>
                  <dt>
                    <Keys keys={['g', g.key]} />
                  </dt>
                  <dd>{g.label}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className={s.group} aria-labelledby={`${titleId}-any`}>
            <h3 id={`${titleId}-any`} className={s.groupTitle}>
              Anywhere
            </h3>
            <dl className={s.list}>
              <div className={s.row}>
                <dt>
                  <Keys keys={['/']} />
                </dt>
                <dd>Search the catalogue (on the catalogue page)</dd>
              </div>
              <div className={s.row}>
                <dt>
                  <Keys keys={['?']} />
                </dt>
                <dd>Show or hide these shortcuts</dd>
              </div>
              <div className={s.row}>
                <dt>
                  <Keys keys={['Esc']} />
                </dt>
                <dd>Close this sheet, the menu or a dialog</dd>
              </div>
            </dl>
          </section>

          <p className={s.note}>Shortcuts pause while you type in a field.</p>
        </div>
      </dialog>

      {/* After "g": a quiet hint that a second key is expected. The sheet documents it for everyone. */}
      {chord && (
        <div className={s.chord} aria-hidden="true">
          <kbd className={s.key} data-lead="">
            g
          </kbd>
          <span>then c · w · a · h</span>
        </div>
      )}
    </>
  );
}
