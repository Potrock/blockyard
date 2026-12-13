import {
  hasBranch,
  isTrigger,
  readLogic,
  targets,
  type Counter,
  type CounterPanel,
  type LogicGraph,
  type LogicKind,
  type LogicNode,
} from '../../api/logic';
import { isActor, type SceneObject } from '../../api/scene';
import type { HandProp } from '../../api/hand-prop';

export const width = 202,
  pitch = 278,
  row = 180;
export const height = (n: LogicNode) => (hasBranch(n) ? 134 : 106);
export type Port = 'next' | 'otherwise';
export type Output = { id: string; port: Port };
export type Point = [number, number];
export const outlet = (port: Port) => (port === 'next' ? 84 : 112);
export const inputY = 53;
export const ports = (n: LogicNode): Port[] => (hasBranch(n) ? ['next', 'otherwise'] : ['next']);
export const destination = (n: LogicNode, port: Port) => (port === 'next' ? n.next : hasBranch(n) ? n.otherwise : undefined);
export const outputLabel = (n: LogicNode, port: Port) =>
  n.type === 'choice' ? (port === 'next' ? n.yes : n.no) : n.type === 'check' ? (port === 'next' ? 'Yes' : 'No') : 'Next';
export const byId = (g: LogicGraph, id?: string) => g.nodes.find((n) => n.id === id);
export const scopeLabel = { player: 'Player · round', team: 'Team · round', profile: 'Player · saved', world: 'World · saved' };

export function bounds(points: Map<string, Point>) {
  const coords = [...points.values()];
  if (!coords.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = coords.map((p) => p[0]),
    ys = coords.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) + width - x, h: Math.max(...ys) + 134 - y };
}

/** Place each node after its last predecessor. Visit the two branches in order.
 * Authored positions win and even a partial MCP layout gets non-overlapping defaults. */
export function arrange(g: LogicGraph, reset = false, vertical = false) {
  const result = new Map<string, Point>();
  const columns = new Map<string, number>();
  const incoming = new Map<string, number>();
  const list = new Map(g.nodes.map((n) => [n.id, n]));
  for (const n of g.nodes) {
    if (!reset && n.pos) result.set(n.id, n.pos);
    for (const t of targets(n)) incoming.set(t, (incoming.get(t) ?? 0) + 1);
  }
  const queue = g.nodes.filter((n) => !incoming.has(n.id)).sort((a, b) => Number(isTrigger(b)) - Number(isTrigger(a)));
  const groups: LogicNode[][] = [];
  for (const node of queue) {
    const col = columns.get(node.id) ?? 0;
    (groups[col] ??= []).push(node);
    for (const t of targets(node)) {
      columns.set(t, Math.max(col + 1, columns.get(t) ?? 0));
      const left = incoming.get(t)! - 1;
      incoming.set(t, left);
      if (!left) queue.push(list.get(t)!);
    }
  }
  for (const [col, nodes] of groups.entries())
    nodes.forEach((n, i) => {
      if (result.has(n.id)) return;
      const k = i - (nodes.length - 1) / 2;
      const pos: Point = vertical ? [Math.round(k * (width + 30)), col * row] : [col * pitch, Math.round(k * row)];
      result.set(n.id, free(result, pos));
    });
  return result;
}
export function free(coords: Map<string, Point>, [x, y]: Point): Point {
  const clamp = (v: number) => Math.round(Math.max(-49990, Math.min(49990, v)));
  const taken = [...coords.values()];
  const start = clamp(y);
  x = clamp(x);
  for (let i = 0; i <= taken.length; i++) {
    const py = start + i * row * (start < 0 ? 1 : -1);
    if (taken.every(([tx, ty]) => Math.abs(tx - x) >= width + 18 || Math.abs(ty - py) >= 155)) return [x, py];
  }
  return [x, start];
}
export function place(g: LogicGraph, reset = false, vertical = false) {
  const coords = arrange(g, reset, vertical);
  for (const n of g.nodes) n.pos = coords.get(n.id)!;
  return coords;
}

export function unlink(g: LogicGraph, id: string) {
  for (const n of g.nodes) {
    if (n.next === id) delete n.next;
    if (hasBranch(n) && n.otherwise === id) delete n.otherwise;
  }
}
export function connect(g: LogicGraph, output: Output, to?: string) {
  const n = byId(g, output.id);
  if (!n) throw Error('Select a node first.');
  if (output.port === 'next') {
    if (to) n.next = to;
    else delete n.next;
  } else if (hasBranch(n)) {
    if (to) n.otherwise = to;
    else delete n.otherwise;
  }
}
export function available(g: LogicGraph, from: string) {
  const blocked = new Set([from]);
  // Exclude every predecessor of the source to prevent accidental cycles.
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of g.nodes)
      if (!blocked.has(n.id) && targets(n).some((t) => blocked.has(t))) {
        blocked.add(n.id);
        changed = true;
      }
  }
  return g.nodes.filter((n) => !blocked.has(n.id) && !isTrigger(n));
}

export function eligible(objects: SceneObject[], kind: LogicKind) {
  if (kind === 'hide' || kind === 'show') return objects.filter(o => o.components.some(c => c.type === 'Decoration'));
  if (kind === 'wave'||kind==='talk') return objects.filter(isActor);
  if (kind === 'collect') return objects.filter((o) => o.components.some((c) => c.type === 'Pickup'));
  return objects;
}
export function blockedReason(kind: LogicKind, objects: SceneObject[]) {
  if ((kind === 'hide' || kind === 'show') && !eligible(objects, kind).length) return 'Add Decoration to a non-solid object first.';
  if ((kind === 'wave'||kind==='talk') && !eligible(objects, kind).length) return 'Add a character to the scene first.';
  if (kind === 'collect' && !eligible(objects, kind).length) return 'Give a scene object a Pickup component first.';
  if (!objects.length && ['enter', 'mark', 'warp'].includes(kind)) return 'Place an object in the scene first.';
  return '';
}
export const defaultCounter: Counter = { key: 'stars', scope: 'player' };
export function counters(g: LogicGraph) {
  const found = new Map<string, Counter>();
  for (const v of [...g.nodes, ...(g.panels ?? [])]) if ('key' in v) found.set(v.scope + ':' + v.key, { scope: v.scope, key: v.key });
  return [...found.values()];
}
export function panelFor(c: Counter): CounterPanel {
  return {
    title: c.key[0].toUpperCase() + c.key.slice(1).replace(/[-_]/g, ' '),
    key: c.key,
    scope: c.scope,
    color: '#ffc457',
    style: 'ticks',
    at: 'top-right',
    goal: 5,
  };
}

export function freshId(g: LogicGraph, base: string) {
  const busy = new Set(g.nodes.map((n) => n.id));
  let id = base;
  for (let i = 2; busy.has(id); i++) id = base.slice(0, 36) + '-' + i;
  return id;
}
export function makeNode(
  kind: LogicKind,
  g: LogicGraph,
  objects: SceneObject[],
  preferred?: string,
  counter = counters(g)[0] ?? defaultCounter,
  prop?: HandProp,
): LogicNode {
  const id = freshId(g, kind),
    reason = blockedReason(kind, objects);
  if (reason) throw Error(reason);
  const candidates = eligible(objects, kind).filter(o=>kind!=='talk'||!g.nodes.some(n=>n.type==='talk'&&n.object===o.id));
  if(kind==='talk'&&!candidates.length)throw Error('All characters have a conversation already. Edit an existing Talk event.');
  const object = (candidates.find((o) => o.id === preferred) ?? candidates[0])?.id;
  switch (kind) {
    case 'start':
    case 'clear':
    case 'celebrate':
      return { id, type: kind };
    case 'carry':
      if (!prop) throw Error('Choose a hand prop first.');
      return { id, type: kind, prop };
    case 'stow':
      return { id, type: kind, hand: prop?.hand ?? 'right' };
    case 'award': {
      const previous = g.nodes.find(n => n.type === 'award');
      return { id, type: kind, title: previous?.title ?? 'Storyteller', text: previous?.text ?? 'Complete the quest' };
    }
    case 'talk':
    case 'enter':
      return { id, type: kind, object, range: 3, once: false };
    case 'collect':
    case 'hide':
    case 'show':
    case 'wave':
    case 'warp':
      return { id, type: kind, object };
    case 'mark':
      return { id, type: kind, object, text: 'Over here' };
    case 'choice':
      return { id, type: kind, title: 'Mira', text: 'Ready to explore?', yes: 'Let’s go', no: 'Maybe later' };
    case 'set':
    case 'add':
    case 'check':
      return { id, type: kind, ...counter, value: 1 };
    case 'toast':
      return { id, type: kind, text: 'Good luck!' };
    case 'banner':
      return { id, type: kind, title: 'Well done!', text: 'The path is open.' };
    case 'sound':
      return { id, type: kind, sound: 'pickup' };
    case 'delay':
      return { id, type: kind, seconds: 1 };
    case 'open':
      return { id, type: kind, channel: objects.flatMap((o) => o.components).find((c) => c.type === 'Latch')?.value ?? 1, seconds: 8 };
  }
}

export function sample(objects: SceneObject[], selected?: string) {
  const guide = eligible(objects, 'wave').find((o) => o.id === selected) ?? eligible(objects, 'wave')[0];
  const gem = eligible(objects, 'collect').find((o) => o.id === selected) ?? eligible(objects, 'collect')[0];
  const graph: LogicGraph = {
    nodes: [
      guide
        ? { type: 'enter', id: 'near', object: guide.id, range: 3, once: true, next: 'ask' }
        : { type: 'start', id: 'join', next: 'ask' },
      {
        type: 'choice',
        id: 'ask',
        title: 'Mira',
        text: gem ? 'Can you find the hidden treasure?' : 'Want a lucky star for your first journey?',
        yes: 'Count me in',
        no: 'Maybe later',
        next: gem ? 'find' : 'earn',
        otherwise: 'tip',
      },
      { type: 'toast', id: 'tip', text: 'Enjoy the view!' },
      { type: 'add', id: 'earn', key: 'stars', scope: 'player', value: 1, next: 'spark' },
      { type: 'celebrate', id: 'spark' },
    ],
    panels: [panelFor(defaultCounter)],
  };
  if (gem)
    graph.nodes.push(
      { type: 'mark', id: 'find', object: gem.id, text: 'Find the treasure' },
      { type: 'collect', id: 'found', object: gem.id, next: 'done' },
      { type: 'clear', id: 'done', next: 'earn' },
    );
  return readLogic(graph, objects);
}
