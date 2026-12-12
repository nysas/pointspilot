/** Loads the menu's motion-powered UI (./ui) once, on demand. */
import type * as Ui from './ui';

export type MenuUi = typeof Ui;

let pending: Promise<MenuUi> | null = null;

export function loadMenuUi(): Promise<MenuUi> {
  pending ??= import('./ui').catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
