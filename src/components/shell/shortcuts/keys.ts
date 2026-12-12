/** Keyboard shortcuts: what they are, and when a key press should be left alone. */

/** "g" then one of these goes to a page. */
export const GO_TO = [
  { key: 'c', to: '/catalog', label: 'Catalogue' },
  { key: 'w', to: '/wallet', label: 'Wallet' },
  { key: 'a', to: '/concierge', label: 'Concierge' },
  { key: 'h', to: '/', label: 'Home' },
] as const;

/** How long "g" waits for its second key. */
export const CHORD_MS = 1500;

export function chordTarget(key: string): string | null {
  return GO_TO.find((g) => g.key === key.toLowerCase())?.to ?? null;
}

const TEXT_INPUT = /^(?:text|search|email|url|tel|password|number|date|datetime-local|month|time|week)$/;

/** True while the user is typing: shortcuts must not steal their keys. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return TEXT_INPUT.test(target.type);
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target.isContentEditable === true;
}

/** Plain key presses only: Ctrl, Cmd and Alt combinations belong to the browser and the OS. */
export function hasCommandModifier(e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  return e.ctrlKey || e.metaKey || e.altKey;
}
