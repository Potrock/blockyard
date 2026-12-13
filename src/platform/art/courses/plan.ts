import { Blueprint, type GameMeta, type Piece, type SharedDefinition } from '@platform';
import { artDirection } from '../direction';
import { courseBlocks } from './paint';
import { readCourseOptions, type CourseOptions } from './options';

export type CourseKind = 'hunt' | 'sprint' | 'jumps' | 'rover';
export type CourseTheme = 'meadow' | 'canyon' | 'midnight';
export type Waypoint = [x: number, z: number];

export interface CoursePlan {
  options: CourseOptions;
  kind: CourseKind;
  theme: CourseTheme;
  /** Solid tiles, also used by the editor and any rigid bodies. Later pieces paint over earlier ones. */
  boxes: Piece[];
  /** Ordered block centres. Add 0.5 to get the world coordinates on the surface at Y=70. */
  points: Waypoint[];
}

const defaults = { hunt: 'meadow', jumps: 'midnight', sprint: 'canyon', rover: 'canyon' } as const;

/** Compute the playable surface separately from the architecture. Games can adjust either. */
export function coursePlan(kind: CourseKind, count = 8, theme: CourseTheme = defaults[kind], config?: CourseOptions): CoursePlan {
  if (!Number.isInteger(count) || count < 4 || count > 16) throw Error('Choose 4 to 16 objectives.');
  if (!Object.hasOwn(defaults, kind) || !['meadow', 'canyon', 'midnight'].includes(theme)) throw Error('Unknown course or theme.');
  const options = readCourseOptions(kind, count, config);
  const boxes: Piece[] = [],
    points: Waypoint[] = [];
  const tile = (x: number, z: number, block: string, w = 1, d = 1) => boxes.push([x, 69, z, w, 1, d, block]);
  const base = (x: number, z: number, r: number, material: string) => {
    const size = r * 2 + 1;
    boxes.push([x - r, 68, z - r, size, 1, size, 'by_hull']);
    tile(x - r, z - r, material, size, size);
  };
  if (kind === 'hunt') {
    base(0, -8, 10, 'by_turf');
    tile(-1, -18, 'by_walk', 3, 21);
    tile(-10, -9, 'by_walk', 21, 3);
    for (const s of [-1, 1]) {
      tile(-5, -8 + s * 5, 'by_walk', 11);
      tile(s * 5, -13, 'by_walk', 1, 11);
      for (const step of [-5, -2, 2, 5]) {
        tile(step, -8 + s, 'by_brick');
        tile(s, -8 + step, 'by_brick');
      }
      for (const z of [0, -16]) boxes.push([8 * s, 70, z, 1, 3, 1, 'by_bark']);
      // Keep all four sides closed, including the corners.
      boxes.push([10 * s, 70, -18, 1, 1, 21, 'by_hedge'], [-9, 70, -8 + s * 10, 19, 1, 1, 'by_hedge']);
      boxes.push([2 * s, 70, -8, 1, 4, 1, 'by_post']);
    }
    boxes.push([-2, 74, -8, 5, 1, 1, 'by_post']);
    for (let i = 0; i < count; ++i) {
      const a = (i * Math.PI * 2) / count;
      const r = i % 2 ? 3.9 : 7;
      const x = Math.round(r * Math.sin(a));
      const z = Math.min(Math.abs(x) < 2 ? -3 : 0, -8 - Math.round(r * Math.cos(a)));
      const dot = options.points?.[i] ?? { x, z };
      points.push([dot.x, dot.z]);
      tile(dot.x, dot.z, 'by_heart');
    }
  } else if (kind === 'rover') {
    base(0, -8, 12, 'by_road');
    for (const s of [-1, 1]) {
      boxes.push([12 * s, 70, -20, 1, 1, 25, 'by_wall'], [-11, 70, -8 + 12 * s, 23, 1, 1, 'by_wall']);
      for (let n = -11; n <= 11; n++) {
        const block = (n + 12) % 4 >= 2 ? 'by_white' : 'by_paint';
        tile(11 * s, -8 + n, block);
        tile(n, -8 + 11 * s, block);
      }
    }
    // Painted oval with an open infield. Shortcuts and spins are welcome.
    for (let x = -10; x <= 10; x++)
      for (let z = -10; z <= 10; z++) {
        const r = Math.hypot(x, z * 1.07);
        if (r < 3.45) tile(x, -8 + z, 'by_paint');
        else if (r < 4.1 || (r > 9.1 && r < 9.7)) tile(x, -8 + z, 'by_white');
      }
    for (let i = 0; i < count; ++i) {
      const a = (i * Math.PI * 2) / count;
      // Start in front of the remote, just off the near bend.
      const x = Math.round(7 * Math.sin(a)),
        z = -10 + Math.round(5 * Math.cos(a));
      const pad = options.points?.[i] ?? { x, z };
      points.push([pad.x, pad.z]);
      tile(pad.x - 1, pad.z - 1, 'by_ring', 3, 3);
    }
    for (const [x, z] of points) tile(x, z, 'by_pad');
  } else {
    const jumping = kind === 'jumps';
    base(0, 0, 2, jumping ? 'by_walk' : 'by_road');
    tile(-2, -2, 'by_paint', 5);
    tile(0, -1, 'by_arrow');
    let last = 0;
    for (let i = 1; i <= count; ++i) {
      const x = options.points?.[i - 1].x ?? Math.round(Math.sin(i * 1.02 - 0.6) * (jumping ? 1.85 : 3.6));
      const z = -i * (jumping ? 5 : 6),
        finish = i === count;
      if (jumping) {
        const size = finish ? 2 : 1;
        base(x, z, size, 'by_walk');
        for (const dx of [-size, size]) {
          tile(x + dx, z, 'by_trim');
          tile(x + dx, z + size, 'by_edge');
          tile(x + dx, z - size, 'by_edge');
        }
        if (finish) for (const s of [-1, 1]) boxes.push([x + s * 2, 70, z, 1, 3, 1, 'by_post']);
      } else {
        // A continuous ribbon, wide enough to take the inside of every bend.
        const start = Math.min(last, x) - 3,
          width = Math.abs(last - x) + 7;
        boxes.push([start, 68, z, width, 1, 6, 'by_hull']);
        tile(start, z, 'by_road', width, 6);
        for (const edge of [start, start + width - 1]) {
          tile(edge, z, 'by_paint', 1, 6);
          for (const k of [1, 3, 5]) tile(edge, z + k, 'by_white');
        }
        for (const s of [-1, 1]) boxes.push([x + 3 * s, 70, z, 1, 4, 1, 'by_post']);
        tile(x - 2, z, 'by_paint', 5);
        tile(Math.round((x + last) * 0.5), z + 3, 'by_arrow');
        if (finish) {
          boxes.push([x - 3, 68, z - 4, 7, 1, 4, 'by_hull']);
          tile(x - 3, z - 4, 'by_road', 7, 4);
          for (let dx = -2; dx <= 2; ++dx) tile(x + dx, z - (Math.abs(dx) % 2), 'by_white');
        }
      }
      tile(x, z, 'by_pad');
      points.push([x, z]);
      last = x;
    }
  }
  return { kind, theme, boxes, points, options };
}

export function courseStart(kind: CourseKind) {
  return {
    spawn: { x: 0.5, y: 70.1, z: 0.5 },
    spawnPitch: kind === 'rover' ? -0.28 : kind === 'jumps' ? -0.24 : kind === 'sprint' ? -0.095 : -0.04,
  };
}

/** Turn the editable collision plan into an ordinary game definition. */
export function courseWorld(meta: GameMeta, plan: CoursePlan, time?: number): SharedDefinition {
  const { kind, theme, boxes } = plan;
  const art = artDirection(theme === 'midnight' ? 'Midnight' : theme === 'canyon' ? 'Ember' : 'Garden');
  const world = new Blueprint({ x: -16, y: 64, z: -104 }, { x: 33, y: 16, z: 112 });
  for (const [x, y, z, w, h, d, block] of boxes) {
    world.fill({ x, y, z }, { x: x + w - 1, y: y + h - 1, z: z + d - 1 }, block);
  }
  const plaza = kind === 'hunt' || kind === 'rover';
  return {
    ...meta,
    blocks: courseBlocks(plan),
    world: {
      terrain: 'void',
      structures: [world],
      freezeTime: true,
      ...courseStart(kind),
      time: plan.options.time ?? time ?? { meadow: 0.55, canyon: 0.72, midnight: 0.96 }[theme],
      lighting: {
        ...art.lighting,
        cloudCover: theme === 'midnight' ? 0.18 : 0.28,
        ...(!plaza ? { aboveClouds: true, visibility: kind === 'jumps' ? 64 : 83 } : {}),
      },
      showcase: {
        eye: { x: plaza ? 7 : 5, y: plaza ? 76.5 : 75, z: plaza ? 3.5 : 5 },
        target: { x: -0.25, y: 71.4, z: -8 },
        drift: 0.6,
      },
    },
    hud: { hotbar: false, health: 'none', theme: art.theme({ colors: { accent: meta.accent } }) },
    player: { health: false, hotbar: 'items', fallDamage: false },
  };
}

/** The timing packet changes at a checkpoint or when the remote changes hands.
 * Screens draw the clock locally in between. */
export interface CourseProgress {
  goal: string;
  count: number;
  elapsed: number | null;
  best: number | null;
  remote: number | null;
  nearby: boolean;
  won: boolean;
  extra: number;
}

export function courseTime(seconds: number) {
  const n = Math.max(0, Math.round(seconds * 100));
  return Math.floor(n / 6000) + ':' + String(Math.floor(n / 100) % 60).padStart(2, '0') + '.' + String(n % 100).padStart(2, '0');
}
