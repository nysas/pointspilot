/**
 * Dev-only failure drills (FR-04 error and retry states, checked by hand): make the next reply fail
 * in one of three ways. Shown in development builds only.
 */
import type { DebugFailure } from '../../features/chat/streamChat';

export const IS_DEV = import.meta.env.DEV;

export const FAILS: { id: DebugFailure; label: string }[] = [
  { id: 'provider', label: 'Provider down' },
  { id: 'timeout', label: 'Timeout' },
  { id: 'midstream', label: 'Cut mid-reply' },
];
