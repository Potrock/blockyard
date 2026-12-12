import type { PowerId } from '../heroes/defs';

/** Draw the same power symbols on every platform, independent of installed fonts. */
const powers: Record<PowerId, string> = {
  push: 'M3 4l7 8-7 8 M11 4l7 8-7 8 M21 5v14',
  rush: 'M2 7h10M4 12h9M2 17h10M14 4l8 8-8 8',
  leap: 'M12 21V4M5 11l7-8 7 8M3 21l3-6M21 21l-3-6',
  pull: 'M21 4l-7 8 7 8M13 4l-7 8 7 8M3 5v14',
  soresu: 'M4 6l8-3 8 3v6q0 5-8 9-8-4-8-9zM8 7l8 9M16 7l-8 9',
  throw: 'M5 8a8 8 0 1 1-1 7M4 3v6h6M7 17l10-10',
  choke: 'M5 21l-2-7q0-4 4 0V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6l-2 6z',
  rage: 'M12 2l3 7 7-3-4 7 3 6-7-1-4 4-2-6-6-3 6-4z',
  lightning: 'M15 2 4 14h7l-2 8 11-13h-7z',
  chain: 'M9 3 2 13h6l-1 5 10-12-1 5h6l-7 10',
  aura: 'M5 12a7 7 0 1 1 14 0 7 7 0 1 1-14 0M12 1v7M12 16v7M1 12h7M16 12h7',
  scatter: 'M12 20V4M8 18 3 6M16 18l5-12M6 21h12',
  charge: 'M3 5l7 7-7 7M11 5l7 7-7 7M21 9v6',
  roar: 'M3 8h4l6-5v18l-6-5H3zM16 8q4 4 0 8M19 5q6 7 0 14',
  rocket: 'M6 11Q14 2 21 3 22 10 13 18zM6 11l-4 1 3-6 7-1M13 18l-1 4 6-3 1-7M3 21l4-4',
  flame: 'M12 22Q1 20 6 9l3 3q4-5 2-10 14 13 1 20zM12 21l1-6',
  jetpack: 'M4 17V6h6v11zM14 17V6h6v11zM7 20v2M17 20v2M10 10h4M12 2v4',
};

/** Inlined, single-colour marks for controls and equipment. All paths are local constants. */
const paths = {
  ...powers,
  trooper: 'M5 4h14v16H5z M12 8v8 M8 12h8',
  heavy: 'M12 2 3 6v5c0 5 5 9 9 11 4-2 9-6 9-11V6z M12 6v11 M8 8v5 M16 8v5',
  specialist: 'M12 2v4 M12 18v4 M2 12h4 M18 12h4 M12 9v6 M9 12h6 M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  points: 'M12 2 22 8v9l-10 5L2 17V8z M12 6l6 4v5l-6 3-6-3v-5z',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  next: 'M5 5l7 7-7 7 M13 5l7 7-7 7',
  close: 'M5 5l14 14 M19 5 5 19',
  settings: 'M3 6h9 M16 6h5 M3 18h4 M11 18h10 M12 3h4v6h-4z M7 15h4v6H7z',
  marker: 'M12 22C8 17 4 13 4 10a8 8 0 1 1 16 0c0 3-4 7-8 12z M12 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  check: 'M4 12l5 5L20 6',
  front: 'M12 2 3 21l9-5 9 5z',
  conquest: 'M3 11 12 2l9 9-9 9z M8 11l4-4 4 4-4 4z M2 17l5 5 M22 17l-5 5',
  overload: 'M14 2 5 14h6l-1 8 9-12h-6z M5 5 2 8 M22 16l-3 3',
  hvv: 'M4 3l2 1 14 15-1 1L4 6z M13 19l6-6 M4 20 9 15 M15 9l5-6-1 4-3 3 M5 13l6 6',
  rebels: 'M2 7l3 9 7 5 7-5 3-9-7 8-1-8 2-2-4-3-4 3 2 2-1 8z',
  empire: 'M12 2 21 7v10l-9 5-9-5V7z M12 7l5 3v4l-5 3-5-3v-4z M12 2v5 M12 22v-5 M3 7l4 3 M21 7l-4 3 M3 17l4-3 M21 17l-4-3',
  camera: 'M2 12c5-10 15-10 20 0-5 10-15 10-20 0z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
};
export type Glyph = keyof typeof paths;
export const glyph = (name: Glyph) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
