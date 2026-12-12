/**
 * The menu's lazily loaded half: everything that needs `motion`. Fetched the first time the menu
 * is about to open (or is hovered/focused), never on page load. See loadMenuUi in ./load.ts.
 */
export { Menu } from './Menu';
export { MorphSurface } from './MorphSurface';
