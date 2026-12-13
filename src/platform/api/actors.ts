import { STYLES, isJerseyNumber, type CharacterLook } from '../character/look';

/** A repeatable routine. Local coordinates rotate and scale with the character
 * placement, including when the character is in a nested prefab. */
export type Routine =
  | { type: 'sequence' | 'selector'; children: Routine[] }
  | { type: 'near'; range: number; child: Routine }
  | { type: 'walk'; x: number; y: number; z: number }
  | { type: 'home' }
  | { type: 'wander'; radius: number }
  | { type: 'wait'; seconds: number }
  | { type: 'face'; seconds: number; range: number }
  | { type: 'follow'; range: number; distance: number }
  | { type: 'gesture'; clip: ActorGesture; cooldown: number }
  | { type: 'say'; text: string; range: number; cooldown: number };

export type ActorProgram = {
  name?: string;
  speed?: number;
  look?: CharacterLook;
  /** Optional collision dimensions and named clips from an installed GLB.
   * These measurements are before the scene placement's scale is applied. */
  model?: ActorModel;
  /** Takes over movement and greetings from the simple Patrol and Greet components. */
  routine?: Routine;
};
export const actorGestures = ['wave', 'point', 'nod', 'speak', 'tip_hat', 'victory', 'collect', 'lineup'] as const;
export type ActorGesture = (typeof actorGestures)[number];
/** A still for a widget's data-outfit portrait. Time is in seconds, yaw in radians. */
export interface OutfitPortrait {
  pose?: ActorGesture;
  time?: number;
  yaw?: number;
}

/** Four moments from a team introduction. Pass the index of the card, starting at zero. */
export function teamPortrait(index: number): OutfitPortrait {
  const i = index & 3;
  return { pose: 'lineup', time: [0.44, 1.16, 1.94, 2.7][i], yaw: [0.54, -0.32, 0.32, -0.44][i] };
}
export const actorClips = ['idle', 'walk', 'run', ...actorGestures] as const;
export type ActorClip = (typeof actorClips)[number];
export interface ActorModel {
  width?: number;
  height?: number;
  stride?: number;
  clips?: Partial<Record<ActorClip, string>>;
}
export function actorBody(actor?: ActorProgram) {
  return { width: actor?.model?.width ?? 0.6, height: actor?.model?.height ?? 1.8 };
}
/** A gait is driven by distance, so it cannot also be the default idle loop. */
export function actorIdle(actor: ActorProgram | undefined, animation?: string) {
  const clips = actor?.model?.clips;
  return clips?.idle ?? (animation === clips?.walk || animation === clips?.run ? undefined : animation);
}
export const routineLimits = { nodes: 32, depth: 6 };
export const actorStyles = STYLES;
export const actorColors = [
  'skin',
  'eyes',
  'hairColor',
  'topColor',
  'accent',
  'bottomColor',
  'shoeColor',
  'gloveColor',
  'hatColor',
  'trim',
] as const;

const fields = (raw: unknown, context: string) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Expected ' + context + '.');
  const input = raw as Record<string, unknown>;
  const used = new Set<string>();
  const read = (key: string, optional?: unknown) => {
    used.add(key);
    return Object.hasOwn(input, key) && input[key] !== undefined ? input[key] : optional;
  };
  const num = (key: string, low: number, high: number, initial?: number) => {
    const v = read(key, initial);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high)
      throw Error(context + ' ' + key + ' must be between ' + low + ' and ' + high + '.');
    return v;
  };
  const text = (key: string, max: number) => {
    const v = read(key);
    if (typeof v !== 'string' || v.length > max || !v.trim() || /[\u0000-\u001f]/.test(v))
      throw Error(context + ' ' + key + ' needs 1–' + max + ' printable characters.');
    return v.trim();
  };
  function done<T>(result: T): T {
    for (const key of Object.keys(input)) if (!used.has(key)) throw Error('Unknown ' + context + ' field ' + key.slice(0, 48) + '.');
    return result;
  }
  return { read, num, text, done };
};

function readAppearance(value: unknown): CharacterLook {
  const f = fields(value, 'character look');
  const result: Record<string, string | boolean> = {};
  const number = f.read('jerseyNumber');
  if (number !== undefined) {
    if (!isJerseyNumber(number)) throw Error('Use a string of up to two digits for jerseyNumber.');
    result.jerseyNumber = number;
  }
  for (const [key, choices] of Object.entries(actorStyles)) {
    const v = f.read(key);
    if (v === undefined) continue;
    if (typeof v !== 'string' || !(choices as string[]).includes(v)) throw Error('Choose ' + key + ' from ' + choices.join(', ') + '.');
    result[key] = v;
  }
  for (const key of actorColors) {
    const v = f.read(key);
    if (v === undefined) continue;
    if (typeof v !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(v)) throw Error('Use a six-digit hex color for ' + key + '.');
    result[key] = v.toLowerCase();
  }
  for (const key of ['curvy', 'ragged', 'hatHair']) {
    const v = f.read(key);
    if (v === undefined) continue;
    if (typeof v !== 'boolean') throw Error('Choose true or false for ' + key + '.');
    result[key] = v;
  }
  return f.done(result);
}

export function readRoutine(raw: unknown): Routine {
  let count = 0;
  function walk(raw: unknown, depth: number): Routine {
    if (depth > routineLimits.depth || ++count > routineLimits.nodes) throw Error('Keep a routine within 32 steps and 6 levels.');
    const { read, num, text, done } = fields(raw, 'routine step ' + count);
    const type = read('type');
    const range = () => num('range', 0.5, 32, 5);
    switch (type) {
      case 'sequence':
      case 'selector': {
        const children = read('children');
        if (!Array.isArray(children) || children.length === 0 || children.length > routineLimits.nodes)
          throw Error('Add one or more steps to ' + type + '.');
        return done({ type, children: Array.from(children, (item) => walk(item, depth + 1)) });
      }
      case 'near':
        return done({ type, range: range(), child: walk(read('child'), depth + 1) });
      case 'walk':
        return done({ type, x: num('x', -48, 48), y: num('y', -16, 16, 0), z: num('z', -48, 48) });
      case 'home':
        return done({ type });
      case 'wander':
        return done({ type, radius: num('radius', 1, 24, 5) });
      case 'wait':
        return done({ type, seconds: num('seconds', 0.1, 120, 1) });
      case 'face':
        return done({ type, range: range(), seconds: num('seconds', 0.1, 120, 2) });
      case 'follow': {
        const r = range();
        return done({ type, range: r, distance: num('distance', 0.4, r, Math.min(1.8, r)) });
      }
      case 'gesture': {
        const clip = read('clip', 'wave') as ActorGesture;
        if (!actorGestures.includes(clip)) throw Error('Choose a gesture from ' + actorGestures.join(', ') + '.');
        return done({ type, clip, cooldown: num('cooldown', 0.5, 120, 4) });
      }
      case 'say':
        return done({ type, text: text('text', 160), range: range(), cooldown: num('cooldown', 2, 120, 8) });
      default:
        throw Error('Unknown routine step. Try sequence, selector, near, walk, home, wander, wait, face, follow, gesture or say.');
    }
  }
  return walk(raw, 1);
}

function readModel(value: unknown): ActorModel {
  const f = fields(value, 'actor model');
  const model: ActorModel = {};
  if (f.read('width') !== undefined) model.width = f.num('width', 0.2, 2);
  if (f.read('height') !== undefined) model.height = f.num('height', 0.2, 4);
  if (f.read('stride') !== undefined) model.stride = f.num('stride', 0.1, 12);
  if (f.read('clips') !== undefined) {
    const clips = fields(f.read('clips'), 'model clips');
    const result: NonNullable<ActorModel['clips']> = {};
    for (const key of actorClips) if (clips.read(key) !== undefined) result[key] = clips.text(key, 96);
    if (result.idle && (result.idle === result.walk || result.idle === result.run))
      throw Error('Choose a different walk or run clip, or leave it empty to keep the idle loop.');
    model.clips = clips.done(result);
  }
  return f.done(model);
}

export function readActor(raw: unknown): ActorProgram {
  const f = fields(raw, 'character');
  const result: ActorProgram = {};
  if (f.read('name') !== undefined) result.name = f.text('name', 32);
  if (f.read('speed') !== undefined) result.speed = f.num('speed', 0.4, 6);
  if (f.read('look') !== undefined) result.look = readAppearance(f.read('look'));
  if (f.read('model') !== undefined) result.model = readModel(f.read('model'));
  if (f.read('routine') !== undefined) result.routine = readRoutine(f.read('routine'));
  return f.done(result);
}

export function actorTarget(
  origin: { x: number; y: number; z: number; yaw: number; scale: number },
  local: { x: number; y: number; z: number },
) {
  const theta = (origin.yaw * Math.PI) / 180,
    c = Math.cos(theta),
    s = Math.sin(theta);
  return {
    x: origin.x + (c * local.x + s * local.z) * origin.scale,
    y: origin.y + local.y * origin.scale,
    z: origin.z + (c * local.z - s * local.x) * origin.scale,
  };
}
