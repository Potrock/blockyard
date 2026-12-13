import { readSites, type Site } from './sites';
export const landRadius = 48,
  landSide = 2 * landRadius + 1,
  seaSurface = 63;
export const lowest = 52,
  highest = 99;
export const landscapes = {
  valley: 'Willow valley',
  coast: 'Coral bay',
  peaks: 'Snow peaks',
  flat: 'Flat ground',
};
export const weatherKinds = ['auto', 'clear', 'rain', 'snow', 'petals', 'fireflies'] as const;
export const backdropKinds = ['auto', 'open', 'hills', 'alpine', 'mesa'] as const;
export type Backdrop = (typeof backdropKinds)[number];
export const backdropNames: Record<Backdrop, string> = {
  auto: 'From the landscape',
  open: 'Open sky',
  hills: 'Wooded hills',
  alpine: 'Snow peaks',
  mesa: 'Desert mesas',
};
export type SkyEffect = (typeof weatherKinds)[number];
export const weatherNames: Record<SkyEffect, string> = {
  auto: 'From the landscape',
  clear: 'Clear',
  rain: 'Rain',
  snow: 'Snow',
  petals: 'Falling petals',
  fireflies: 'Fireflies',
};
export const surfaces = {
  turf: 'Meadow',
  fern: 'Moss',
  sand: 'Sand',
  clay: 'Red clay',
  stone: 'Rock',
  snow: 'Snow',
  trail: 'Path',
  paving: 'Pavers',
  timber: 'Wood',
};
export const groundKeys = Object.keys(surfaces) as Surface[];
export const brushKinds = ['raise', 'lower', 'level', 'smooth', 'paint', 'water', 'clear', 'restore'] as const;
export type Surface = keyof typeof surfaces;
export type LandKind = keyof typeof landscapes;
export type BrushKind = (typeof brushKinds)[number];
export interface Cell {
  x: number;
  z: number;
}
export interface Brush extends Cell {
  tool: BrushKind;
  /** Optionally continue in a straight line. A stroke visits each column only once. */
  to?: Cell;
  radius?: number;
  shape?: 'circle' | 'square';
  amount?: number;
  height?: number;
  material?: Surface;
}
/** Consecutive changed columns in one row. Heights count the first *empty* block. */
export type LandRun = [x: number, z: number, length: number, height: number, material: Surface, plants: 0 | 1];
export interface Landscape {
  preset: LandKind;
  seed: number;
  foliage: number;
  weather: SkyEffect;
  backdrop?: Backdrop;
  intensity: number;
  ambience: number;
  time: number;
  cycle: boolean;
  build: boolean;
  fly: boolean;
  persist: boolean;
  spawn: Cell & { yaw: number };
  sites?: Site[];
  changes?: LandRun[];
}
export type LandEdit = Partial<Omit<Landscape, 'changes' | 'spawn' | 'sites'>> & {
  sites?: Site[] | null;
  spawn?: Cell & { yaw?: number };
  changes?: LandRun[] | null;
  brushes?: Brush[];
};
export const inside = (x: number, z: number) => Math.abs(x) <= landRadius && Math.abs(z) <= landRadius;
export const indexOfCell = (x: number, z: number) => (z + landRadius) * landSide + x + landRadius;
export const pointOfCell = (i: number): Cell => ({ x: (i % landSide) - landRadius, z: Math.floor(i / landSide) - landRadius });
export const defaults: Landscape = {
  preset: 'valley',
  seed: 721,
  foliage: 64,
  weather: 'auto',
  intensity: 56,
  ambience: 64,
  time: 0.41,
  cycle: false,
  build: false,
  fly: false,
  persist: false,
  spawn: { x: 0, z: 0, yaw: 0 },
};

function record(input: unknown, fields: string[], name: string) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected ' + name + ' settings.');
  for (const k of Object.keys(input)) if (!fields.includes(k)) throw Error('Unknown ' + name + ' field ' + k.slice(0, 48) + '.');
  return input as Record<string, unknown>;
}
function numeric(v: unknown, lo: number, hi: number, key: string, whole = true) {
  if (typeof v !== 'number' || !Number.isFinite(v) || (whole && !Number.isInteger(v)) || v < lo || v > hi)
    throw Error(key + ' needs a ' + (whole ? 'whole ' : '') + 'number from ' + lo + ' to ' + hi + '.');
  return v;
}
function toggle(v: unknown, name: string) {
  if (typeof v !== 'boolean') throw Error('Choose true or false for ' + name + '.');
  return v;
}
function choice<T extends string>(v: unknown, items: readonly T[], key: string) {
  if (typeof v !== 'string' || !items.includes(v as T)) throw Error('Choose ' + key + ' from ' + items.join(', ') + '.');
  return v as T;
}
const cell = (v: Record<string, unknown>) => ({
  x: numeric(v.x, -landRadius, landRadius, 'x'),
  z: numeric(v.z, -landRadius, landRadius, 'z'),
});
const runs = (data: unknown): LandRun[] | undefined => {
  if (data === undefined) return;
  if (!Array.isArray(data) || data.length > landSide ** 2) throw Error('Expected landscape changes grouped by row.');
  let end = 0;
  return data.map((run) => {
    if (!Array.isArray(run) || run.length !== 6) throw Error('Expected a terrain run [x,z,length,height,material,plants].');
    const { x, z } = cell({ x: run[0], z: run[1] });
    const start = indexOfCell(x, z),
      length = numeric(run[2], 1, landRadius - x + 1, 'length');
    if (start < end) throw Error('Keep landscape changes ordered by z then x without overlap.');
    end = start + length;
    return [
      x,
      z,
      length,
      numeric(run[3], lowest, highest, 'height'),
      choice(run[4], groundKeys, 'material'),
      numeric(run[5], 0, 1, 'plants') as 0 | 1,
    ];
  });
};
export const landscapeFields = [
  'preset',
  'seed',
  'foliage',
  'weather',
  'backdrop',
  'intensity',
  'ambience',
  'time',
  'cycle',
  'build',
  'fly',
  'persist',
  'spawn',
  'sites',
  'changes',
];
export function readLandscape(input: unknown = {}): Landscape {
  const raw = record(input, landscapeFields, 'landscape');
  const v = { ...defaults, ...raw };
  const spot = record(v.spawn, ['x', 'z', 'yaw'], 'spawn');
  const changes = runs(v.changes);
  return {
    preset: choice(v.preset, Object.keys(landscapes) as LandKind[], 'preset'),
    seed: numeric(v.seed, 0, 2147483647, 'seed'),
    weather: choice(v.weather, weatherKinds, 'weather'),
    // Older projects had an open horizon. Keep their serialized sources stable on load.
    ...(v.backdrop === undefined || v.backdrop === 'open' ? {} : { backdrop: choice(v.backdrop, backdropKinds, 'backdrop') }),
    intensity: numeric(v.intensity, 0, 100, 'intensity'),
    ambience: numeric(v.ambience, 0, 100, 'ambience'),
    foliage: numeric(v.foliage, 0, 100, 'foliage'),
    time: numeric(v.time, 0, 1, 'time', false),
    cycle: toggle(v.cycle, 'cycle'),
    build: toggle(v.build, 'build'),
    fly: toggle(v.fly, 'fly'),
    persist: toggle(v.persist, 'persist'),
    spawn: { ...cell(spot), yaw: numeric(spot.yaw === undefined ? 0 : spot.yaw, -360, 360, 'yaw', false) },
    ...(v.sites !== undefined ? { sites: readSites(v.sites) } : {}),
    ...(changes?.length ? { changes } : {}),
  };
}
export function readBrush(input: unknown): Brush {
  const f = record(input, ['tool', 'x', 'z', 'to', 'radius', 'shape', 'amount', 'material', 'height'], 'brush');
  const tool = choice(f.tool, brushKinds, 'tool');
  if (f.height !== undefined && tool !== 'water' && tool !== 'level') throw Error('Specify height only on level or water brushes.');
  if (f.amount !== undefined && tool !== 'raise' && tool !== 'lower') throw Error('Specify amount only on raise or lower brushes.');
  if (f.material !== undefined && ['clear', 'restore'].includes(tool)) throw Error('Choose a sculpt or paint brush to change material.');
  return {
    tool,
    ...cell(f),
    ...(f.to === undefined ? {} : { to: cell(record(f.to, ['x', 'z'], 'end point')) }),
    radius: numeric(f.radius === undefined ? 2 : f.radius, 0, 24, 'radius'),
    shape: choice(f.shape === undefined ? 'circle' : f.shape, ['circle', 'square'] as const, 'shape'),
    ...(f.amount === undefined ? {} : { amount: numeric(f.amount, 1, 12, 'amount') }),
    ...(f.material === undefined && tool !== 'paint' ? {} : { material: choice(f.material, groundKeys, 'material') }),
    ...(f.height === undefined ? {} : { height: numeric(f.height, lowest, tool === 'water' ? seaSurface - 1 : highest, 'height') }),
  };
}
