/** Voice input with the Web Speech API (bonus). Falls back to nothing where unsupported. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLatest } from '../../lib/hooks';

interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useSpeech(onText: (text: string, final: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const cb = useLatest(onText);
  const supported = getCtor() !== null;

  useEffect(() => () => recRef.current?.abort(), []);

  const start = useCallback(
    (lang = 'en-IN') => {
      const Ctor = getCtor();
      if (!Ctor) return;
      setError(null);
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (e) => {
        let text = '';
        let final = false;
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (!r) continue;
          text += r[0].transcript;
          final = r.isFinal;
        }
        cb.current(text, final);
      };
      rec.onerror = (e) =>
        setError(
          e.error === 'not-allowed'
            ? 'Microphone access is blocked. Allow it in your browser settings to talk to the concierge.'
            : e.error === 'no-speech'
              ? "We didn't hear anything. Try again closer to the microphone."
              : 'Voice input stopped. You can type instead.',
        );
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    },
    [cb],
  );

  const stop = useCallback(() => recRef.current?.stop(), []);
  return { supported, listening, error, start, stop };
}
