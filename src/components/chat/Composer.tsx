import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { LIMITS } from '../../lib/schemas';
import { loadDraft, saveDraft } from '../../features/chat/persistence';
import { useSpeech } from '../../features/chat/useSpeech';
import { Button } from '../ui/Button';
import s from './Composer.module.css';

export interface ComposerHandle {
  focus: () => void;
  fill: (text: string) => void;
}

/** Message box: Enter sends, Shift+Enter adds a line. Send becomes Stop while a reply streams. */
export const Composer = forwardRef<
  ComposerHandle,
  { streaming: boolean; onSend: (t: string) => void; onStop: () => void; placeholder?: string }
>(function Composer(
  { streaming, onSend, onStop, placeholder = 'Ask about rewards, a budget, or a gift idea' },
  ref,
) {
  const [text, setText] = useState(loadDraft);
  // Said once, quietly, when a kept draft is put back in the box.
  const [restored, setRestored] = useState(() => text.trim().length > 0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const speech = useSpeech((t) => setText(t));
  useImperativeHandle(ref, () => ({
    focus: () => taRef.current?.focus(),
    fill: (t: string) => {
      setText(t);
      taRef.current?.focus();
    },
  }));

  useEffect(() => {
    saveDraft(text);
  }, [text]);

  // Grow with the text, up to the CSS max-height. Empty, it keeps its natural one-line height:
  // measuring then would count a wrapped placeholder (fonts still loading, a narrow first layout).
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = text ? `${ta.scrollHeight}px` : '';
  }, [text]);

  const over = text.length > LIMITS.messageChars;
  const submit = () => {
    if (streaming || over || !text.trim()) return;
    onSend(text);
    setText('');
    setRestored(false);
  };

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className={s.box}>
        <label htmlFor={id} className="sr-only">
          Message the concierge
        </label>
        <textarea
          id={id}
          ref={taRef}
          rows={1}
          value={text}
          placeholder={speech.listening ? 'Listening…' : placeholder}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setText(e.target.value);
            setRestored(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className={s.btns}>
          {speech.supported && (
            <button
              type="button"
              className={s.mic}
              aria-pressed={speech.listening}
              aria-label={speech.listening ? 'Stop voice input' : 'Speak your message'}
              onClick={() => (speech.listening ? speech.stop() : speech.start())}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
                <path
                  fill="currentColor"
                  d="M6 1h4v7H6zM3 6h2v3H3zM11 6h2v3h-2zM4 9h8v2H4zM7 11h2v2H7zM5 13h6v2H5z"
                />
              </svg>
            </button>
          )}
          {streaming ? (
            <Button variant="accent" onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" disabled={!text.trim() || over}>
              Send
            </Button>
          )}
        </div>
      </div>
      <p id={`${id}-hint`} className={s.hint}>
        <span>
          {speech.error ??
            (restored
              ? 'Your unsent message was kept. Press Enter to send it.'
              : 'Drafts and recent chats stay on this device with sensitive details masked. New chat clears them.')}
        </span>
        {text.length > LIMITS.messageChars * 0.8 && (
          <span className={over ? s.warn : ''}>
            {text.length}/{LIMITS.messageChars}
          </span>
        )}
      </p>
    </form>
  );
});
