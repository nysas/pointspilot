import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Tracks a media query. Safe in tests and old browsers that lack matchMedia. */
export function useMediaQuery(query: string): boolean {
  const get = () =>
    typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia(query).matches : false;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!('matchMedia' in window)) return;
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

export const useReducedMotion = (): boolean => useMediaQuery('(prefers-reduced-motion: reduce)');

/** Returns `value` once it has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** A ref that always holds the latest value, for callbacks registered once (event listeners, rAF loops). */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Sets document.title for the current route. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · PointsPilot` : 'PointsPilot';
  }, [title]);
}
