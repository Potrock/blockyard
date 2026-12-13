import { isActor, type SceneObject } from './scene';
import type { AssetPack } from './asset-pack';
import { readHand, type HandProp } from './hand-prop';

export const logicScopes = ['player', 'team', 'profile', 'world'] as const;
export const logicSounds = ['pickup', 'wave', 'click', 'heal', 'victory', 'whoosh', 'countdown', 'spawn'] as const;
export const panelPlaces = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'left', 'right'] as const;
export type LogicScope = (typeof logicScopes)[number];
export type Counter = { key: string; scope: LogicScope };
export type CounterPanel = Counter & {
  title: string;
  color: string;
  at: (typeof panelPlaces)[number];
  style: 'value' | 'meter' | 'ticks';
  goal: number;
};
export type LogicNode = {
  id: string;
  /** Studio position, in graph space. Omit to use automatic arrangement. */
  pos?: [number, number];
  next?: string;
} & (
  | { type: 'start' }
  | { type: 'enter'; object: string; range: number; once: boolean }
  | { type: 'talk'; object: string; range: number; once: boolean }
  | { type: 'collect'; object: string }
  | { type: 'choice'; title: string; text: string; yes: string; no: string; otherwise?: string }
  | ({ type: 'check'; value: number; otherwise?: string } & Counter)
  | ({ type: 'add' | 'set'; value: number } & Counter)
  | { type: 'open'; channel: number; seconds: number }
  | { type: 'mark'; object: string; text: string }
  | { type: 'hide' | 'show'; object: string }
  | { type: 'clear' }
  | { type: 'carry'; prop: HandProp; share?: boolean }
  | { type: 'stow'; hand: HandProp['hand'] }
  | { type: 'award'; title: string; text: string }
  | { type: 'wave' | 'warp'; object: string }
  | { type: 'toast'; text: string }
  | { type: 'banner'; title: string; text: string }
  | { type: 'celebrate' }
  | { type: 'sound'; sound: (typeof logicSounds)[number] }
  | { type: 'delay'; seconds: number }
);
export type LogicKind = LogicNode['type'];
export interface LogicGraph {
  nodes: LogicNode[];
  panels?: CounterPanel[];
}
export const logicLimits = { nodes: 128, path: 64, events: 16, panels: 6 };
export const isTrigger = (n: LogicNode) => n.type === 'start' || n.type === 'enter' || n.type === 'talk' || n.type === 'collect';
export const hasBranch = (n: LogicNode): n is Extract<LogicNode, { type: 'choice' | 'check' }> => n.type === 'choice' || n.type === 'check';
export const targets = (n: LogicNode) => [n.next, hasBranch(n) ? n.otherwise : undefined].filter((id): id is string => !!id);

/** One model for Studio, source, MCP and the server. Expressions use only named
 * counters and explicit links. No parsing of user-provided script or markup. */
function fields(raw: unknown, path: string) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error(path + ' needs an object.');
  const data = raw as Record<string, unknown>;
  const known = new Set<string>();
  const get = (name: string) => {
    known.add(name);
    return data[name];
  };
  const text = (name: string, max: number, fallback?: string) => {
    const raw = get(name),
      value = raw === undefined ? fallback : raw;
    if (typeof value !== 'string' || value.length > max || !value.trim() || /[\u0000-\u001f]/.test(value))
      throw Error(path + '.' + name + ' needs 1–' + max + ' printable characters.');
    return value.trim();
  };
  const pick = <T extends string>(name: string, list: readonly T[], fallback?: T) => {
    const value = text(name, 48, fallback);
    if (!list.includes(value as T)) throw Error('Choose ' + path + '.' + name + ' from ' + list.join(', ') + '.');
    return value as T;
  };
  const number = (name: string, min: number, max: number, fallback?: number, whole = false) => {
    const raw = get(name),
      v = raw === undefined ? fallback : raw;
    if (typeof v !== 'number' || !Number.isFinite(v) || (whole && !Number.isInteger(v)) || v < min || v > max)
      throw Error(path + '.' + name + ' needs a ' + (whole ? 'whole ' : '') + 'number from ' + min + ' to ' + max + '.');
    return v;
  };
  const counter = (): Counter => {
    const key = text('key', 32);
    if (!/^[a-z][a-z0-9_-]*$/.test(key))
      throw Error(path + '.key needs a lowercase letter first, then lowercase letters, digits, underscores or dashes.');
    return { key, scope: pick('scope', logicScopes, 'player') };
  };
  const finish = () => {
    const extra = Object.keys(data).find((k) => !known.has(k));
    if (extra) throw Error('Unknown field ' + path + '.' + extra.slice(0, 60) + '.');
  };
  return { get, text, pick, number, counter, finish };
}

export function readLogic(input: unknown, objects: readonly SceneObject[], packs?: readonly AssetPack[]): LogicGraph {
  const raw = fields(input, 'logic');
  const list = raw.get('nodes');
  const hud = raw.get('panels');
  raw.finish();
  if (!Array.isArray(list) || list.length > logicLimits.nodes) throw Error('Choose up to ' + logicLimits.nodes + ' logic nodes.');
  if (hud !== undefined && (!Array.isArray(hud) || hud.length > logicLimits.panels)) throw Error('Use up to six HUD panels.');
  const panels: CounterPanel[] = ((hud as unknown[] | undefined) ?? []).map((item, i) => {
    const f = fields(item, 'panels[' + i + ']');
    const color = f.text('color', 7, '#ffbe4a');
    if (!/^#[a-f0-9]{6}$/i.test(color)) throw Error('Use six-digit hex colours for HUD panels.');
    const panel = {
      ...f.counter(),
      title: f.text('title', 32),
      color,
      at: f.pick('at', panelPlaces, 'top-right'),
      style: f.pick('style', ['value', 'meter', 'ticks'] as const, 'value'),
      goal: f.number('goal', 1, 999999, 10, true),
    };
    if (panel.style === 'ticks' && panel.goal > 24) throw Error('Use at most 24 ticks or choose a continuous meter.');
    f.finish();
    return panel;
  });
  const objectsById = new Map(objects.map((o) => [o.id, o]));
  const nodes: LogicNode[] = list.map((value, i) => {
    const f = fields(value, 'nodes[' + i + ']');
    const id = f.text('id', 40),
      type = f.text('type', 20);
    if (!/^[\w-]+$/.test(id)) throw Error('Use letters, digits, dashes and underscores in a node ID.');
    const xy = f.get('pos');
    if (xy !== undefined && (!Array.isArray(xy) || xy.length !== 2 || xy.some((v) => !Number.isSafeInteger(v) || Math.abs(v) > 50000)))
      throw Error(id + '.pos needs [x,y] with whole coordinates within 50,000.');
    const next = f.get('next') === undefined ? undefined : f.text('next', 40);
    const base = { id, ...(xy ? { pos: [...xy] as [number, number] } : {}), ...(next ? { next } : {}) };
    const branch = () => {
      const other = f.get('otherwise');
      return other === undefined ? {} : { otherwise: f.text('otherwise', 40) };
    };
    const target = () => {
      const object = f.text('object', 40),
        o = objectsById.get(object);
      if (!o) throw Error('Node ' + id + ' needs object ' + object + '. Reconnect or remove that node before removing the object.');
      if (type === 'collect' && !o.components.some((c) => c.type === 'Pickup'))
        throw Error('Node ' + id + ' needs a scene object with Pickup.');
      if ((type === 'hide' || type === 'show') && !o.components.some((c) => c.type === 'Decoration'))
        throw Error('Node ' + id + ' needs an object with Decoration so it can be hidden without leaving a solid obstacle.');
      if ((type === 'wave' || type === 'talk') && !isActor(o)) throw Error('Node ' + id + ' needs a character.');
      return object;
    };
    const parse = (): LogicNode => {
      switch (type) {
        case 'start':
        case 'celebrate':
        case 'clear':
          return { ...base, type };
        case 'talk':
        case 'enter': {
          const once = f.get('once');
          if (once !== undefined && typeof once !== 'boolean') throw Error(id + '.once needs a boolean.');
          return { ...base, type, object: target(), range: f.number('range', 0.25, type === 'talk' ? 10 : 30, 3), once: once ?? false };
        }
        case 'collect':
        case 'hide':
        case 'show':
        case 'wave':
        case 'warp':
          return { ...base, type, object: target() };
        case 'choice':
          return {
            ...base,
            type,
            ...branch(),
            title: f.text('title', 42),
            text: f.text('text', 180),
            yes: f.text('yes', 44, 'Yes'),
            no: f.text('no', 44, 'No'),
          };
        case 'check':
          return { ...base, type, ...branch(), ...f.counter(), value: f.number('value', -999999, 999999, 1, true) };
        case 'add':
        case 'set':
          return { ...base, type, ...f.counter(), value: f.number('value', -999999, 999999, 1, true) };
        case 'open':
          return { ...base, type, channel: f.number('channel', 1, 30, 1, true), seconds: f.number('seconds', 0.1, 3600, 8) };
        case 'mark':
          return { ...base, type, object: target(), text: f.text('text', 40) };
        case 'carry': {
          const share = f.get('share');
          if (share !== undefined && typeof share !== 'boolean') throw Error(id + '.share needs a boolean.');
          return { ...base, type, prop: readHand(f.get('prop'), id + '.prop', packs), ...(share ? { share: true } : {}) };
        }
        case 'stow':
          return { ...base, type, hand: f.pick('hand', ['left', 'right'] as const, 'right') };
        case 'award':
          return { ...base, type, title: f.text('title', 24, 'Storyteller'), text: f.text('text', 80, 'Complete the quest') };
        case 'toast':
          return { ...base, type, text: f.text('text', 120) };
        case 'banner':
          return { ...base, type, title: f.text('title', 42), text: f.text('text', 96) };
        case 'sound':
          return { ...base, type, sound: f.pick('sound', logicSounds, 'pickup') };
        case 'delay':
          return { ...base, type, seconds: f.number('seconds', 0.1, 300, 1) };
        default:
          throw Error('Unknown logic node type ' + type + '.');
      }
    };
    const n = parse();
    f.finish();
    return n;
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (nodes.length !== byId.size) throw Error('Each logic node needs a unique ID.');
  if (nodes.filter(isTrigger).length > logicLimits.events) throw Error('Use at most 16 event nodes.');
  const talkers = new Set<string>();
  for (const node of nodes)
    if (node.type === 'talk') {
      if (talkers.has(node.object)) throw Error('Use one Talk event per character. Branch the dialogue for ' + node.object + '.');
      talkers.add(node.object);
    }
  // More independent story lines need no extra simulation work. Maintain
  // the previous upper bound on the number of actions a trigger can run.
  const done = new Map<string, number>(),
    path = new Set<string>();
  function visit(node: LogicNode): number {
    const known = done.get(node.id);
    if (known !== undefined) return known;
    if (path.has(node.id)) throw Error('Loop detected at ' + node.id + '. Start a new sequence from an event instead.');
    path.add(node.id);
    let depth = 1;
    for (const id of targets(node)) {
      const dest = byId.get(id);
      if (!dest) throw Error(node.id + ' links to missing node ' + id + '.');
      if (isTrigger(dest)) throw Error('An event such as ' + id + ' starts a sequence. Connect to an action or condition.');
      depth = Math.max(depth, 1 + visit(dest));
    }
    path.delete(node.id);
    if (depth > logicLimits.path) throw Error('A single path can have up to ' + logicLimits.path + ' nodes. Start a new event after ' + node.id + '.');
    done.set(node.id, depth);
    return depth;
  }
  for (const n of nodes) visit(n);
  const graph = { nodes, ...(panels.length ? { panels } : {}) };
  storyGoal(graph);
  return graph;
}

/** Studio provides one account achievement and reward per game. Unconnected
 * cards are drafts. Linked copies may all point to the same achievement. */
export function storyGoal(graph?: LogicGraph) {
  if (!graph?.nodes.some(n => n.type === 'award')) return;
  const unused = new Set(unusedLogic(graph));
  let goal: Extract<LogicNode, { type: 'award' }> | undefined;
  for (const n of graph.nodes) {
    if (n.type !== 'award' || unused.has(n.id)) continue;
    if (goal && (n.title !== goal.title || n.text !== goal.text))
      throw Error('The game has one reward. Connect both paths to the same Award card or match its title and description.');
    goal = n;
  }
  return goal;
}

/** In-progress graphs may include disconnected nodes. Expose them to assistants and the editor. */
export function unusedLogic(graph: LogicGraph) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  function visit(n: LogicNode) {
    if (visited.has(n.id)) return;
    visited.add(n.id);
    for (const id of targets(n)) visit(byId.get(id)!);
  }
  graph.nodes.filter(isTrigger).forEach(visit);
  return graph.nodes.filter((n) => !visited.has(n.id)).map((n) => n.id);
}
