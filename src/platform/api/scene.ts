import { marketPiece } from './market';
import { furniture } from './furniture';
import { streetPiece } from './streets';
import { shape, type Piece } from './geometry';
import type { AssetPack } from './asset-pack';
import { findModel, resolveAsset, packModel, modelClips } from './pack-model';
import { finishes } from './materials';
import type { CharacterLook } from '../character/look';
import { readActor, type ActorProgram } from './actors';

export type { Piece } from './geometry';
export { finishes };

/** Shared construction pieces. Each model carries its grid size in blocks for Studio and the sim. */
export const families = [
  'Crate',
  'Bench',
  'Lamp',
  'Pine',
  'Guide',
  'Arch',
  'Oak',
  'Courier',
  'Keeper',
  'Beacon',
  'Cottage',
  'Bridge',
  'Fountain',
  'Tower',
  'Stall',
  'Wall',
  'Gate',
  'Fence',
  'Planter',
  'Mushroom',
  'Crystal',
  'Well',
  'Sign',
  'Table',
  'Chair',
  'Sofa',
  'Bookshelf',
  'Robot',
  'Rover',
  'Stand',
  'Podium',
  'Platform',
  'Ball',
] as const;
export const cuts = ['Petite', 'Low', 'Wide', 'Slim', 'Classic', 'Grand', 'Tall', 'High', 'Monument'];
export const components = {
  Remote: { speed: 5 },
  Spin: { speed: 45 },
  Lift: { height: 3 },
  Spring: { power: 11 },
  Door: { range: 3 },
  Pickup: { seconds: 8 },
  Pushable: { mass: 2 },
  Pendulum: { length: 3 },
  Decoration: {},
  Greet: { range: 4 },
  Patrol: { distance: 3 },
  Plate: { channel: 1 },
  Latch: { channel: 1 },
};
export type ComponentName = keyof typeof components;
export type SceneComponent = { type: ComponentName; value: number };
export interface SceneObject {
  id: string;
  asset: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  components: SceneComponent[];
  actor?: ActorProgram;
}
export const sceneLimit = 64;
export const library = families.flatMap((f) => cuts.flatMap((c) => Object.keys(finishes).map((t) => [f, c, t].join(' '))));
const keys = new Set(library);
const uniforms: Record<string, CharacterLook> = {
  Guide: { top: 'camp', hat: 'brim', neckwear: 'bandana', bottom: 'shorts', shoes: 'boots' },
  Courier: { top: 'track', hat: 'cap', gloves: 'padded', outerwear: 'varsity', bottom: 'joggers' },
  Keeper: { top: 'tunic', neckwear: 'scarf', outerwear: 'poncho', gloves: 'leather', shoes: 'boots' },
};
export function castLook(asset: string, actor?:ActorProgram): CharacterLook | undefined {
  const [name, cut, finish] = asset.split(' ');
  if (!Object.hasOwn(uniforms, name)) return;
  const n = cuts.indexOf(cut),
    t = Object.keys(finishes).indexOf(finish);
  const topColor = ['#298969', '#2176c8', '#da5635', '#7457c3', '#66a7be', '#7cb35a', '#194663', '#b23054'][t];
  return {
    ...uniforms[name],
    topColor,
    hatColor: topColor,
    accent: t % 2 ? '#f9edc4' : '#ffba47',
    hair: (['crew', 'swept', 'afro', 'pony', 'bob', 'pomp', 'buzz', 'bun', 'long'] as const)[n],
    build: (['slim', 'broad', 'heavy'] as const)[n % 3],
    skin: ['#753e27', '#efbc82', '#b46940', '#f6d7bc'][n % 4],
    hairColor: ['#3d2316', '#b04b2e', '#1a1820'][n % 3],
    face: n === 4 ? 'freckles' : n === 2 ? 'specs' : 'plain',
    ...actor?.look,
  };
}
const actorTypes = new Set(['Greet', 'Patrol']);
export function isActor(o: Pick<SceneObject,'asset'|'actor'>) {
  return !!o.actor || !!castLook(o.asset);
}
export function componentChoices(asset: string, program?:ActorProgram) {
  if (!program && asset.includes('/') && !asset.includes(' ')) return ['Spin', 'Lift', 'Decoration'] as ComponentName[];
  const actor = !!program || !!castLook(asset);
  return (Object.keys(components) as ComponentName[]).filter((key) =>
    key === 'Remote' ? asset.startsWith('Rover ') : actorTypes.has(key) === actor,
  );
}
export type ModelLinks = Record<string, { url: string; animation?: string }>;

export function readScene(raw: unknown, packs: readonly AssetPack[] = [], links: ModelLinks = {}): SceneObject[] {
  if (!Array.isArray(raw) || raw.length > sceneLimit) throw Error('Expected up to ' + sceneLimit + ' objects');
  const ids = new Set<string>();
  let actors = 0;
  const number = (n: number, min: number, max: number) => {
    if (!Number.isFinite(n) || n < min || n > max) throw Error('Expected a number from ' + min + ' to ' + max);
    return n;
  };
  return raw.map((o: SceneObject) => {
    if (!o || typeof o.id !== 'string' || !/^[\w-]{1,40}$/.test(o.id) || ids.has(o.id))
      throw Error('Unknown asset or invalid object id');
    if (typeof o.asset !== 'string') throw Error('Expected an asset key.');
    const file=findModel(packs,o.asset);
    const linked=Object.hasOwn(links,o.asset);
    if (!keys.has(o.asset) && !file && !linked) resolveAsset(packs, o.asset);
    ids.add(o.id);
    const person=castLook(o.asset);
    const actor=o.actor==null ? undefined : readActor(o.actor);
    if ((person||actor) && ++actors > 8) throw Error('Up to 8 characters per scene');
    if(actor&&!person){
      if(!file&&!linked)throw Error(o.id+' needs a character asset or installed GLB for its actor settings.');
      if(actor.look) throw Error(o.id+' uses its own model. Remove look to keep its original appearance.');
      const clips=actor.model?.clips;
      if(clips&&file){
        const available=modelClips(file);
        for(const [key,name] of Object.entries(clips)) if(!available.includes(name))
          throw Error(o.id+' has no '+key+' clip named '+name+'. Available clips are '+(available.join(', ').slice(0,200)||'none')+'.');
      }
    }
    if(person&&actor?.model) throw Error('Use model settings only with an installed GLB.');
    const allowed = componentChoices(o.asset,actor);
    if (!Array.isArray(o.components)) throw Error('Missing components');
    const seen = new Set<string>();
    const list = o.components.map((c) => {
      if(actor&&!person && c && !allowed.includes(c.type)) throw Error(o.id+' is a character. Clear its prop components or choose Greet or Patrol.');
      if (!c || !allowed.includes(c.type) || seen.has(c.type)) throw Error('Unknown or duplicate component');
      seen.add(c.type);
      return { type: c.type, value: number(c.value, c.type === 'Spin' ? -360 : 0.1, c.type === 'Spin' ? 360 : 30) };
    });
    if ((seen.has('Pushable') || seen.has('Pendulum') || seen.has('Remote')) && list.length > 1)
      throw Error('Physics controls this object exclusively');
    if (['Door', 'Lift', 'Latch', 'Plate'].filter((k) => seen.has(k)).length > 1) throw Error('Choose one movement or switch behaviour');
    if (seen.has('Plate') && list.length > 1) throw Error('A pressure plate must be stationary');
    if (seen.has('Spring') && (seen.has('Decoration') || seen.has('Pickup'))) throw Error('A spring needs a solid surface');
    return {
      id: o.id,
      asset: o.asset,
      x: number(o.x, -256, 256),
      y: number(o.y, 0, 240),
      z: number(o.z, -256, 256),
      yaw: number(o.yaw, -360, 360),
      scale: number(o.scale, 0.25, 3),
      components: list,
      ...(actor?{actor}:{}),
    };
  });
}

export function assetModel(key: string, packs: readonly AssetPack[] = []) {
  if (!keys.has(key)) {
    const { asset, finish } = resolveAsset(packs, key);
    return packModel(asset, finish);
  }
  const [name, cut, finish] = key.split(' ') as [typeof families[number], string, keyof typeof finishes];
  const variant = cuts.indexOf(cut);
  const r = 2 + (variant % 3),
    h = 3 + Math.floor(variant / 3) * 2;
  const [dark, base, trim] = finishes[finish];
  const pieces: Piece[] = [];
  const box = (x: number, y: number, z: number, w: number, t: number, d: number, color = base) => pieces.push([x, y, z, w, t, d, color]);
  const square = (width: number, y: number, t: number, color: string) => box(-width, y, -width, width * 2, t, width * 2, color);
  // These cuts use eighth-block details, with the same outer dimensions as their quarter-block versions.
  let unit = ['Rover', 'Crate'].includes(name) ? 1 / 16 : 1 / 4;
  const lobed = (x: number, y: number, z: number, width: number, height: number, color: string) => {
    const inset = width > 4 ? 2 : 1;
    box(x - width + inset, y, z - width, (width - inset) * 2, height, width * 2, color);
    box(x - width, y, z - width + inset, width * 2, height, (width - inset) * 2, color);
  };
  switch (name) {
    case 'Guide':
    case 'Courier':
    case 'Keeper':
      box(-2, 0, -1, 4, 4, 2, dark);
      box(-2, 4, -1, 4, 4, 2, trim);
      box(-2, 8, -2, 4, 4, 4, base);
      box(-2, 12, -2, 4, 1, 4, trim);
      for (const x of [-3, 2]) box(x, 4, -1, 1, 3, 2, trim);
      break;
    case 'Pine': {
      unit = 1 / 8;
      const first = 2 * h - 4;
      square(2, 0, first, dark);
      for (let i = 0; i < r; i++) {
        const a = 2 * (r - i), y = first + 4 * i;
        lobed(0, y, 0, a, 1, 'green_concrete');
        lobed(0, y + 1, 0, a, 2, trim);
        if (a > 2) lobed(0, y + 3, 0, a - 1, 1, trim);
        else square(1, y + 3, 1, trim);
      }
      break;
    }
    case 'Oak': {
      unit = 1 / 8;
      const y = 2 * h;
      square(2, 0, y, dark);
      box(-3, 0, -1, 6, 2, 2, dark);
      box(-1, 0, -3, 2, 2, 6, dark);
      box(-2 * r, y - 2, -1, 2 * r, 2, 2, dark);
      lobed(0, y, 0, r * 2, 2, 'green_concrete');
      lobed(0, y + 2, 0, r * 2, 4, trim);
      lobed(-r - 2, y - 2, 0, r, 5, trim);
      lobed(1, y + 6, -1, r * 2 - 2, 3, trim);
      square(r - 1, y + 9, 1, trim);
      if (finish === 'Orchard' || finish === 'Garden') {
        for (const x of [-r, r - 1]) box(x, y + 2, 2 * r - 1, 1, 1, 1, 'red_concrete');
      }
      break;
    }
    case 'Mushroom': {
      unit = 1 / 8;
      const y = 2 * h;
      lobed(0, 0, 0, 3, 2, base);
      square(2, 2, y - 2, base);
      lobed(0, y - 1, 0, 3, 2, dark);
      lobed(0, y + 1, 0, r * 2, 3, trim);
      lobed(0, y + 4, 0, r * 2 - 1, 2, trim);
      square(r - 1, y + 6, 2, trim);
      for (const s of [-1, 1]) {
        box(s * r - 1, y + 3, -1, 2, 3, 2, 'white_wool');
        box(-1, y + 2, s * (r * 2 - 1) - 1, 2, 2, 2, 'white_wool');
      }
      box(0, y + 7, 0, 1, 1, 1, 'white_wool');
      break;
    }
    case 'Crystal': {
      unit = 1 / 8;
      const radius = r * 2;
      lobed(0, 0, 0, radius, 2, dark);
      lobed(0, 2, 0, radius - 1, 1, base);
      // A broken cluster with a thin stripe of reflected light along each facet.
      const shard = (x: number, z: number, size: number, peak: number) => {
        const height = peak - size - 2;
        lobed(x, 3, z, size, height, trim);
        box(x - size, 3, z - 1, 1, height, 2, base);
        box(x, 4, z + size - 1, 1, height - 1, 1, 'white_concrete');
        for (let j = size - 1; j > 0; j--) box(x - j, peak - j, z - j, 2 * j, 1, 2 * j, j === 1 ? 'glowstone' : trim);
      };
      shard(1, -1, r, 2 * (h + r + 1));
      shard(2 - radius, 1, 2, h + r + 2);
      shard(radius - 2, radius - 2, 2, h + r + 1);
      break;
    }
    case 'Lamp':
    case 'Stall':
    case 'Beacon':
      return marketPiece(name, r, h, finish);
    case 'Arch':
    case 'Gate':
    case 'Fence':
    case 'Wall':
    case 'Planter':
    case 'Bridge':
    case 'Platform':
    case 'Podium':
    case 'Stand':
    case 'Sign':
    case 'Ball':
      return streetPiece(name, r, h, finish);
    case 'Cottage':
    case 'Well':
    case 'Tower': {
      unit = 1 / 8;
      const tower = name === 'Tower';
      const house = tower || name === 'Cottage';
      const y = 2 * (h + (tower ? 12 : 5));
      const a = r * 2;
      const wall = house ? y : 6;
      // A recessed entry between heavy timbers. Cut windows into the broad faces.
      for (const x of [-a, a - 2]) for (const z of [-a, a - 2]) box(x, 0, z, 2, y, 2, dark);
      for (const x of [-a, a - 1]) {
        box(x, 0, 2 - a, 1, wall, 2 * a - 4, base);
        if (house) for (const level of tower ? [5, y - 8] : [5]) {
          box(x, level, -2, 1, 4, 4, dark);
          box(x, level + 1, -1, 1, 2, 2, 'glowstone');
          box(x < 0 ? x - 1 : x + 1, level - 1, -2, 1, 1, 4, trim);
        }
      }
      box(2 - a, 0, -a, 2 * a - 4, wall, 1);
      if (house) {
        if (r > 2) for (const x of [2 - a, 2]) box(x, 0, a - 1, a - 4, y, 1, base);
        box(-2, 14, a - 1, 4, y - 14, 1, base);
        box(-2, y - 2, a, 4, 1, 1, 'glowstone');
        box(-a, y - 1, a, a * 2, 1, 1, dark);
        if (tower) {
          box(-2, y - 11, a - 1, 4, 5, 1, dark);
          box(-1, y - 10, a - 1, 2, 3, 1, 'glowstone');
        }
      } else {
        box(-a, 0, a - 1, a * 2, wall, 1, base);
        square(a + 1, wall, 1, dark);
        if (name === 'Well') {
          square(a - 1, wall, 1, 'light_blue_concrete');
          box(-a, y - 4, -1, 2 * a, 1, 2, dark);
          box(0, wall + 3, 0, 1, y - wall - 6, 1, trim);
          box(-1, wall + 1, -1, 3, 2, 3, base);
        }
      }
      if (tower) {
        square(a + 1, y - 1, 1, dark);
        square(a + 2, y, 2, trim);
        for (const x of [-a, a - 2]) for (const z of [-a, a - 2]) {
          box(x, y + 2, z, 2, 4, 2, dark);
          box(x, y + 4, z, 2, 1, 2, 'glowstone');
        }
        for (const i of [-a, a - 2]) {
          box(i, y + 2, -1, 2, 3, 2, base);
          box(-1, y + 2, i, 2, 3, 2, base);
        }
      } else {
        const eave = a + 4;
        for (let j = 0; j < eave; j++) {
          const w = eave - j;
          box(-w, y + j, -eave, 2 * w, 1, 2 * eave, trim);
          if (w > 2) for (const z of [-eave, eave - 1]) box(2 - w, y + j, z, 2 * w - 4, 1, 1, base);
        }
        if (name === 'Cottage') {
          box(-a, y, -a, 2, eave, 3, dark);
          box(-1, y + 1, eave - 1, 2, 2, 1, 'glowstone');
        }
      }
      break;
    }
    case 'Fountain': {
      unit = 1 / 8;
      const a = 2 * r;
      lobed(0, 0, 0, a + 1, 2, dark);
      lobed(0, 2, 0, a + 2, 3, base);
      lobed(0, 4, 0, a, 1, 'light_blue_concrete');
      square(2, 5, h * 2, dark);
      const y = h * 2 + 5;
      lobed(0, y, 0, a - 1, 2, trim);
      square(1, y + 2, 3, 'light_blue_concrete');
      square(1, y + 5, 2, 'glowstone');
      for (const i of [1 - a, a - 2]) {
        box(-1, 5, i, 2, h * 2 + 2, 1, 'light_blue_concrete');
        box(i, 5, -1, 1, h * 2 + 2, 2, 'light_blue_concrete');
      }
      break;
    }
    case 'Bench':
    case 'Table':
    case 'Sofa':
    case 'Chair':
    case 'Bookshelf':
      return furniture(name, r, h, finish);
    case 'Robot': {
      unit = 1 / 8;
      const hip = 2 * (h - 1);
      const a = 2 * r;
      for (const x of [-3, 1]) {
        box(x, 0, -1, 2, hip, 3, dark);
        box(x - 1, 0, -2, 4, 2, 5, base);
        box(x, hip - 2, -2, 2, 1, 4, 'yellow_concrete');
      }
      square(a - 2, hip, 7, trim);
      box(-2, hip + 2, -a, 4, 5, 2, dark);
      box(-1, hip + 2, -a, 2, 4, 1, 'neon_cyan');
      box(1 - a, hip + 1, 1 - a, 2 * a - 2, 2, 2 * a - 2, dark);
      for (const x of [-a, a - 2]) {
        box(x, hip + 1, 2 - a, 2, 6, 2 * a - 4, base);
        box(x, hip + 1, a - 2, 2, 3, 2, dark);
        box(x, hip + 2, 2 - a, 2, 1, 2 * a - 4, trim);
      }
      box(-2, hip + 3, a - 2, 4, 3, 1, dark);
      box(-1, hip + 4, a - 1, 2, 1, 1, 'glowstone');
      square(2, hip + 7, 1, dark);
      box(-4, hip + 8, -4, 8, 6, 8, base);
      box(-4, hip + 9, 4, 8, 4, 1, dark);
      for (const x of [-3, 1]) box(x, hip + 10, 5, 2, 2, 1, 'neon_cyan');
      box(-1, hip + 14, -1, 1, 3, 1, dark);
      box(-1, hip + 16, -1, 2, 2, 2, 'glowstone');
      break;
    }
    case 'Rover': {
      // 1/16-block detail keeps the original driving dimensions and axle clearance.
      const half = 4 * (r + 1),
        nose = 4 * h + 2,
        body = half - 6;
      const rubber = 'black_concrete',
        steel = 'gray_concrete',
        rim = 'light_gray_concrete';
      const paint = [
        'green_concrete',
        'blue_concrete',
        'orange_concrete',
        'purple_concrete',
        'cyan_concrete',
        'lime_concrete',
        'light_blue_concrete',
        'red_concrete',
      ][Object.keys(finishes).indexOf(finish)];
      const stripe = finish === 'Midnight' ? 'neon_cyan' : 'white_concrete';
      for (const side of [-1, 1]) {
        const edge = side < 0 ? -half : half - 6;
        const outer = side < 0 ? -half : half - 1;
        for (const z of [-nose + 7, nose - 7]) {
          // Stepped round tyres, a recessed silver hub and contrasting axle bolt.
          for (const [y, depth, height] of [
            [0, 6, 1],
            [1, 8, 1],
            [2, 10, 1],
            [3, 12, 6],
            [9, 10, 1],
            [10, 8, 1],
            [11, 6, 1],
          ]) {
            box(edge, y, z - depth / 2, 6, height, depth, rubber);
          }
          box(outer, 3, z - 2, 1, 6, 4, rim);
          box(outer, 4, z - 3, 1, 4, 6, rim);
          box(outer, 5, z - 1, 1, 2, 2, paint);
          box(edge, 12, z - 5, 6, 1, 10, paint);
        }
        box(edge, 5, -nose + 13, 6, 3, nose * 2 - 26, steel);
        box(edge, 8, -nose + 13, 6, 2, nose * 2 - 26, paint);
      }
      // Undercarriage, belt line and a stepped glass canopy.
      box(-body, 4, -nose + 1, 2 * body, 3, 2 * nose - 2, steel);
      box(-body, 7, -nose + 1, 2 * body, 5, 2 * nose - 2, paint);
      box(-body + 1, 12, -nose + 2, 2 * body - 2, 1, 2 * nose - 4, paint);
      box(-body + 1, 13, -7, 2 * body - 2, 2, 14, 'blue_concrete');
      box(-body + 2, 15, -6, 2 * body - 4, 3, 12, 'cyan_concrete');
      box(-body + 2, 17, -6, 2 * body - 4, 1, 12, 'light_blue_concrete');
      box(-body + 1, 18, -6, 2 * body - 2, 2, 12, paint);
      box(-2, 19, -6, 4, 1, 12, stripe);
      for (const side of [-1, 1]) {
        const x = side < 0 ? -body : body - 3;
        box(x, 7, -nose, 3, 3, 2, 'neon_yellow');
        box(x, 7, nose - 2, 3, 3, 2, 'neon_red');
        box(x, 13, -1, 3, 5, 2, paint);
        box(x, 12, nose - 5, 3, 4, 2, steel);
      }
      box(-body, 4, -nose, body * 2, 2, 1, rim);
      box(-body, 4, nose - 1, body * 2, 2, 1, rim);
      box(-3, 7, nose - 1, 6, 3, 1, rubber);
      box(-2, 8, nose - 1, 4, 1, 1, 'neon_cyan');
      box(-2, 12, -nose + 2, 4, 1, nose - 9, stripe);
      box(-body - 2, 16, nose - 6, 2 * body + 4, 2, 4, paint);
      box(-body - 2, 17, nose - 3, body * 2 + 4, 1, 1, stripe);
      // Wrap the racing stripe over the hatch and inset the rear grille. These
      // all stay within the original wheelbase, spoiler and cabin dimensions.
      box(-2, 12, 7, 4, 1, nose - 9, stripe);
      box(-2, 17, nose - 6, 4, 1, 3, stripe);
      box(-body, 10, nose - 1, 2 * body, 2, 1, rubber);
      box(-body + 1, 10, nose - 1, body * 2 - 2, 1, 1, steel);
      box(-2, 10, nose - 1, 4, 1, 1, 'neon_red');
      box(-body + 1, 6, nose - 1, 2 * body - 2, 1, 1, rubber);
      for (const s of [-1, 1]) {
        const x = s < 0 ? -body : body - 2;
        box(x, 4, nose - 1, 2, 2, 1, steel);
        box(x, 16, nose - 6, 2, 1, 4, rubber);
        box(s < 0 ? -body - 2 : body + 1, 15, nose - 6, 1, 4, 4, steel);
        box(s < 0 ? -body - 3 : body + 1, 16, -4, 2, 1, 2, paint);
        box(s < 0 ? -body - 1 : body - 1, 15, -4, 2, 1, 1, steel);
        box(s < 0 ? -body : body - 1, 13, -6, 1, 5, 1, rubber);
        box(s < 0 ? -body : body - 1, 13, 5, 1, 5, 1, rubber);
      }
      break;
    }
    case 'Crate': {
      const half = r * 4,
        height = h * 4;
      square(half - 1, 0, height, base);
      for (const y of [0, height - 3]) {
        square(half, y, 3, trim);
        for (const x of [-half, half - 4]) for (const z of [-half, half - 4]) box(x, y, z, 4, 3, 4, dark);
      }
      for (const x of [-half, half - 3]) for (const z of [-half, half - 3]) box(x, 3, z, 3, height - 6, 3, dark);
      // Recessed panels and two over-the-top bands with metal buckles.
      for (const x of [3 - half, half - 5]) {
        box(x, 1, -half, 2, height - 1, half * 2, 'gray_concrete');
        for (const z of [-half, half - 1]) box(x, height - 5, z, 2, 2, 1, 'light_gray_concrete');
        for (const z of [-half, half - 3]) box(x, height - 1, z, 2, 1, 3, 'light_gray_concrete');
      }
      const mid = height / 2;
      for (const z of [-half, half - 1]) {
        box(-2, mid - 2, z, 4, 4, 1, 'gray_concrete');
        box(-1, mid - 1, z, 2, 2, 1, 'yellow_concrete');
      }
      for (const x of [-half, half - 1]) {
        box(x, mid - 1, 2 - half, 1, 2, 2 * half - 4, trim);
        for (const z of [-half + 1, half - 2]) box(x, mid - 1, z, 1, 2, 1, 'light_gray_concrete');
      }
      box(-2, height - 1, -2, 4, 1, 4, 'yellow_concrete');
      break;
    }
  }
  return shape(pieces, unit);
}
