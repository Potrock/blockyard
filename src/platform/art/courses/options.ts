import type { CourseKind, CourseTheme, Waypoint } from './plan';
import type { CoursePaint } from './paint';

export const paintRoles = ['paint', 'ink', 'hull', 'light', 'gold', 'edge', 'tile', 'stone', 'field', 'leaf', 'bloom'] as const;
export type CoursePalette = Partial<Record<keyof CoursePaint, string>>;
export type CoursePoint = { x: number; z: number };
export interface CourseOptions {
  /** Override individual colours with six-digit sRGB hex values. */
  palette?: CoursePalette;
  /** Replace the entire route using integer tile coordinates. */
  points?: CoursePoint[];
  /** Full scene, playable area only or tile geometry alone. */
  scenery?: 'full' | 'course' | 'none';
  /** Time of day, with noon at 0.5. */
  time?: number;
}

/** Studio edits the centres of the same cells a game tests for progress.
 * Horizontal jumps and turns stay within the normal movement envelope. */
export function checkCoursePoint(kind: CourseKind, points: readonly CoursePoint[], index: number) {
  const p = points[index],
    title = 'Point ' + (index + 1);
  if (!Number.isInteger(p?.x) || !Number.isInteger(p?.z)) throw Error(title + ' needs integer tile coordinates.');
  const { x, z } = p;
  if (kind === 'sprint' || kind === 'jumps') {
    const jumping = kind === 'jumps';
    const row = -(index + 1) * (jumping ? 5 : 6),
      lane = jumping ? 4 : 6,
      turn = jumping ? 2 : 4;
    if (z !== row || Math.abs(x) > lane) throw Error(title + ' needs X between −' + lane + ' and ' + lane + ' on row Z = ' + row + '.');
    if (Math.abs(x - (points[index - 1]?.x ?? 0)) > turn)
      throw Error(title + ' needs to be within ' + turn + ' lanes of ' + (index ? 'point ' + index : 'the start') + '.');
  } else if (kind === 'hunt') {
    if (Math.abs(x) > 8 || z > 0 || z < -16) throw Error(title + ' needs X from −8 to 8 and Z from −16 to 0.');
    if (Math.hypot(x, z) < 2) throw Error('Keep the start clear of hearts.');
    if ((Math.abs(x) === 2 && z === -8) || (Math.abs(x) === 8 && (z === -16 || z === 0 || z === -8)))
      throw Error(title + ' overlaps a tree, lamp or gate.');
  } else {
    if (Math.abs(x) > 9 || z > 1 || z < -18) throw Error(title + ' needs X from −9 to 9 and Z from −18 to 1.');
    if (!index && Math.hypot(x, z + 2.76) < 1.65) throw Error('Place the first pad further from the starting rover.');
  }
  for (let j = 0; j < index; j++)
    if (Math.hypot(x - points[j].x, z - points[j].z) < 1.4) throw Error(title + ' is too close to point ' + (j + 1) + '.');
}

export function readCourseOptions(kind: CourseKind, count: number, raw: unknown): CourseOptions {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Expected course options.');
  const { time, scenery, points, palette } = raw as CourseOptions;
  const out: CourseOptions = {};
  if (time !== undefined) {
    if (!Number.isFinite(time) || time < 0 || time > 1) throw Error('Choose a time between 0 and 1.');
    out.time = time;
  }
  if (scenery !== undefined) {
    if (scenery !== 'full' && scenery !== 'course' && scenery !== 'none') throw Error('Choose full, course or none for scenery.');
    if (scenery !== 'full') out.scenery = scenery;
  }
  if (points !== undefined) {
    if (!Array.isArray(points) || points.length !== count || count < 4 || count > 16)
      throw Error('Choose one tile per objective, from 4 to 16.');
    out.points = points.map((p, i) => {
      checkCoursePoint(kind, points, i);
      return { x: p.x, z: p.z };
    });
  }
  if (palette !== undefined) {
    if (!palette || typeof palette !== 'object' || Array.isArray(palette)) throw Error('Expected palette colours.');
    const colors: CoursePalette = {};
    for (const k of Object.keys(palette) as (keyof CoursePaint)[]) {
      const color = palette[k];
      if (!paintRoles.includes(k) || typeof color !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(color))
        throw Error('Choose a six-digit hex colour for a known palette role.');
      colors[k] = color.toLowerCase();
    }
    if (Object.keys(colors).length) out.palette = colors;
  }
  return out;
}

/** Changing the waypoint count without supplying a replacement route selects
 * the built-in path. Pass all waypoints to keep full control of their positions. */
export interface CoursePatch {
  count?: number;
  theme?: CourseTheme;
  time?: number | null;
  palette?: CoursePalette | null;
  points?: CoursePoint[] | null;
  scenery?: CourseOptions['scenery'];
}

export const coursePoints = (points: readonly Waypoint[]) => points.map(([x, z]) => ({ x, z }));
