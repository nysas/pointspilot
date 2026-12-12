/** Bonus: voice input with the Web Speech API, driven by a fake recogniser. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSpeech } from '../../src/features/chat/useSpeech';

class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = true;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
  }
  say(text: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] });
  }
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  FakeRecognition.last = null;
});

describe('useSpeech', () => {
  it('reports unsupported browsers so the mic button can hide', () => {
    const { result } = renderHook(() => useSpeech(() => undefined));
    expect(result.current.supported).toBe(false);
  });

  it('streams interim and final transcripts in Indian English and stops cleanly', () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const onText = vi.fn();
    const { result } = renderHook(() => useSpeech(onText));
    expect(result.current.supported).toBe(true);

    act(() => result.current.start());
    const rec = FakeRecognition.last!;
    expect(rec.lang).toBe('en-IN');
    expect(rec.interimResults).toBe(true);
    expect(result.current.listening).toBe(true);

    act(() => rec.say('a gift for my', false));
    act(() => rec.say('a gift for my mother', true));
    expect(onText).toHaveBeenNthCalledWith(1, 'a gift for my', false);
    expect(onText).toHaveBeenLastCalledWith('a gift for my mother', true);

    act(() => result.current.stop());
    expect(result.current.listening).toBe(false);
  });

  it('turns a blocked microphone into a clear next step', () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const { result } = renderHook(() => useSpeech(() => undefined));
    act(() => result.current.start('hi-IN'));
    expect(FakeRecognition.last!.lang).toBe('hi-IN');
    act(() => FakeRecognition.last!.onerror?.({ error: 'not-allowed' }));
    expect(result.current.error).toMatch(/allow it in your browser settings/i);
  });
});
