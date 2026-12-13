import { readActor, readRoutine, type ActorProgram, type Routine } from '../../api/actors';
import { castLook, type SceneObject } from '../../api/scene';
import { findModel, modelClips } from '../../api/pack-model';
import type { PackModel } from '../../api/asset-pack';
import { readLogic, type LogicGraph, type LogicNode } from '../../api/logic';
import type { CharacterLook } from '../../character/look';
import { freshId } from '../logic/graph';
import type { Project } from '../project';
import { teamOutfits } from '../team-outfits';

export function localTarget(o: { x: number; y: number; z: number; yaw: number; scale: number }, p: { x: number; y: number; z: number }) {
  const a = (o.yaw * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const dx = p.x - o.x,
    dz = p.z - o.z;
  const snap = (v: number, range: number) => Math.max(-range, Math.min(range, Math.round((v / o.scale) * 4) * 0.25));
  return { x: snap(c * dx - s * dz, 48), y: snap(p.y - o.y, 16), z: snap(s * dx + c * dz, 48) };
}

export const roles: Record<string, CharacterLook> = {
  'Trail guide': {
    top: 'camp',
    topColor: '#39876b',
    hat: 'brim',
    hatColor: '#bd804c',
    neckwear: 'bandana',
    bottom: 'shorts',
    bottomColor: '#64453a',
    shoes: 'boots',
    outerwear: 'none',
    gloves: 'bare',
    emblem: 'compass',
    accent: '#f0b54b',
  },
  'Market maker': {
    top: 'apron',
    topColor: '#cd5a36',
    accent: '#ffe28b',
    hat: 'beanie',
    hatColor: '#e3ac4f',
    neckwear: 'scarf',
    bottom: 'trousers',
    bottomColor: '#295060',
    gloves: 'leather',
    shoes: 'boots',
    outerwear: 'none',
    emblem: 'heart',
  },
  'Dock runner': {
    top: 'track',
    topColor: '#2f65ad',
    accent: '#ffe088',
    hat: 'cap',
    hatColor: '#22406a',
    neckwear: 'none',
    outerwear: 'varsity',
    bottom: 'joggers',
    bottomColor: '#202946',
    shoes: 'sneakers',
    gloves: 'padded',
    emblem: 'wings',
  },
  'Night keeper': {
    top: 'tunic',
    topColor: '#6844a8',
    accent: '#ffbb68',
    hat: 'none',
    neckwear: 'scarf',
    outerwear: 'poncho',
    bottom: 'trousers',
    bottomColor: '#392d63',
    shoes: 'boots',
    gloves: 'leather',
    emblem: 'compass',
  },
  ...teamOutfits,
  'Harbor pilot': {
    top: 'jacket',
    topColor: '#1f6475',
    accent: '#efc066',
    hat: 'pilot',
    hatColor: '#2b3c59',
    neckwear: 'bandana',
    outerwear: 'vest',
    bottom: 'jeans',
    bottomColor: '#344968',
    shoes: 'boots',
    gloves: 'leather',
    emblem: 'wings',
  },
};

export const recipes: Record<string, unknown> = {
  'Welcome visitors': {
    type: 'near',
    range: 5,
    child: {
      type: 'sequence',
      children: [
        { type: 'gesture', clip: 'tip_hat' },
        { type: 'say', text: 'Good to see you! Come say hello.' },
        { type: 'face', seconds: 3 },
      ],
    },
  },
  'Walk a route': {
    type: 'selector',
    children: [
      {
        type: 'near',
        range: 2.8,
        child: {
          type: 'sequence',
          children: [
            { type: 'gesture', clip: 'wave' },
            { type: 'face', seconds: 2, range: 3 },
          ],
        },
      },
      {
        type: 'sequence',
        children: [
          { type: 'walk', x: 4, z: 0 },
          { type: 'wait', seconds: 1 },
          { type: 'walk', x: 4, z: -4 },
          { type: 'gesture', clip: 'point' },
          { type: 'wait', seconds: 1.5 },
          { type: 'home' },
        ],
      },
    ],
  },
  'Explore nearby': {
    type: 'sequence',
    children: [
      { type: 'wander', radius: 5 },
      { type: 'wait', seconds: 1 },
      { type: 'gesture', clip: 'nod' },
      { type: 'wait', seconds: 1.5 },
    ],
  },
  'Follow a friend': { type: 'selector', children: [{ type: 'follow', range: 12, distance: 2 }, { type: 'home' }] },
};
export const stepNames: Record<Routine['type'], string> = {
  selector: 'First available',
  sequence: 'Sequence',
  near: 'If player near',
  walk: 'Walk to point',
  home: 'Return home',
  wander: 'Wander',
  face: 'Face visitor',
  follow: 'Follow',
  gesture: 'Gesture',
  say: 'Say a line',
  wait: 'Wait',
};
export const children = (n: Routine) => ('children' in n ? n.children : 'child' in n ? [n.child] : []);
export type Branch = { node: Routine; path: number[] };
export function branches(node: Routine | undefined, path: number[] = []): Branch[] {
  return node ? [{ node, path }, ...children(node).flatMap((child, i) => branches(child, [...path, i]))] : [];
}
export function nodeAt(root: Routine | undefined, path: number[]): Routine | undefined {
  let n = root;
  for (const i of path) {
    if (!n) return;
    n = children(n)[i];
  }
  return n;
}
function initial(type: Routine['type']) {
  const wait = { type: 'wait', seconds: 1 };
  if (type === 'near') return readRoutine({ type, child: wait });
  if (type === 'sequence' || type === 'selector') return readRoutine({ type, children: [wait] });
  if (type === 'walk') return readRoutine({ type, x: 3, z: 0 });
  if (type === 'say') return readRoutine({ type, text: 'Hello, traveler!' });
  return readRoutine({ type });
}

type Snapshot = { object: SceneObject; graph?: LogicGraph; path: number[] };
export class ActorSession {
  private state: Snapshot;
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  readonly original: SceneObject;
  readonly file?: PackModel;
  readonly animations: readonly string[];
  constructor(
    readonly project: Project,
    key: string,
    readonly creating = false,
  ) {
    const o = project.scene.find((node) => node.id === key);
    if (o) this.file = findModel(project.packs ?? [], o.asset);
    if (!o || (!castLook(o.asset) && !this.file)) throw Error('Select a character or installed GLB.');
    this.animations = this.file ? modelClips(this.file) : [];
    this.original = o;
    const object: SceneObject = this.file && !o.actor ? { ...o, components: [], actor: { name: this.file.name.slice(0, 32).trim() } } : o;
    this.state = { object, graph: project.logic, path: [] };
  }
  get object() {
    return this.state.object;
  }
  get settings() {
    return this.object.actor ?? {};
  }
  get name() {
    return this.settings.name ?? this.file?.name.slice(0, 32) ?? this.object.asset.split(' ')[0];
  }
  get look() {
    return castLook(this.object.asset, this.settings)!;
  }
  get graph() {
    return this.state.graph;
  }
  get root() {
    return this.settings.routine;
  }
  get path() {
    return this.state.path;
  }
  get selected() {
    return nodeAt(this.root, this.path);
  }
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
  get dirty() {
    return this.creating || this.original !== this.object || this.project.logic !== this.graph;
  }
  get talk() {
    return this.graph?.nodes.find((n): n is Extract<LogicNode, { type: 'talk' }> => n.type === 'talk' && n.object === this.object.id);
  }
  get scene() {
    return this.project.scene.map((o) => (o.id === this.object.id ? this.object : o));
  }
  /** Only expose inline dialogue fields for nodes on this speaker's own route. */
  get conversation() {
    const nodes = this.graph?.nodes ?? [];
    const found = new Set<string>();
    const follow = (id?: string) => {
      if (!id || found.has(id)) return;
      found.add(id);
      const n = nodes.find((node) => node.id === id);
      if (n) {
        follow(n.next);
        if ('otherwise' in n) follow(n.otherwise);
      }
    };
    follow(this.talk?.id);
    return [...found].map((id) => nodes.find((n) => n.id === id)).filter((n): n is LogicNode => !!n);
  }
  select(path: number[]) {
    this.state = { ...this.state, path };
  }
  private commit(next: Snapshot) {
    this.past.push(this.state);
    if (this.past.length > 60) this.past.shift();
    this.future = [];
    this.state = next;
  }
  undo() {
    if (this.past.length) {
      this.future.push(this.state);
      this.state = this.past.pop()!;
    }
  }
  redo() {
    if (this.future.length) {
      this.past.push(this.state);
      this.state = this.future.pop()!;
    }
  }
  actor(changes: Partial<ActorProgram>, path = this.path) {
    const actor = readActor({ ...this.settings, ...changes });
    if (this.file && actor.look) throw Error('Edit the original model to change its appearance.');
    if (actor.model && !this.file) throw Error('Select a GLB to set clip names.');
    for (const clip of Object.values(actor.model?.clips ?? {}))
      if (!this.animations.includes(clip)) throw Error('Choose a clip from the model.');
    this.commit({ ...this.state, object: { ...this.object, actor }, path });
  }
  asProp(): SceneObject {
    if (!this.file) throw Error('Select a GLB character.');
    const { actor: _, ...base } = this.object;
    const prop: SceneObject = { ...base, components: [{ type: 'Decoration', value: 1 }] };
    if (this.graph)
      readLogic(
        this.graph,
        this.scene.map((o) => (o.id === prop.id ? prop : o)),
      );
    return prop;
  }
  style(look: CharacterLook) {
    this.actor({ look: { ...this.settings.look, ...look } });
  }
  preset(name: string) {
    if (!name) return this.actor({ routine: undefined }, []);
    if (!Object.hasOwn(recipes, name)) throw Error('Select a routine.');
    this.actor({ routine: readRoutine(recipes[name]) }, []);
  }
  patch(changes: Record<string, unknown>, path = this.path) {
    if (!this.root) return;
    const root = structuredClone(this.root);
    const n = nodeAt(root, path);
    if (!n) throw Error('Select a step first.');
    Object.assign(n, changes);
    this.actor({ routine: root }, path);
  }
  /** Keep the map's + Point command on the walking branch of a reactive routine. */
  addPoint(at?: Vec3) {
    const steps = branches(this.root);
    const path =
      this.selected?.type === 'sequence'
        ? this.path
        : steps
            .filter((b) => b.node.type === 'walk')
            .at(-1)
            ?.path.slice(0, -1);
    const group = path && nodeAt(this.root, path);
    if (!path || group?.type !== 'sequence' || !this.root) return this.add('walk', at);
    const root = structuredClone(this.root);
    const branch = nodeAt(root, path)!;
    if (!('children' in branch)) return;
    const list = branch.children;
    const dest = list.findIndex((n) => n.type === 'home');
    const index = dest === -1 ? list.length : dest;
    const from = list
      .slice(0, index)
      .reverse()
      .find((n) => n.type === 'walk');
    const offset = at ?? (from ? { x: from.x > 0 ? from.x - 3 : from.x + 3, y: from.y, z: from.z } : { x: 3, y: 0, z: 0 });
    list.splice(index, 0, { type: 'walk', ...offset });
    this.actor({ routine: root }, [...path, index]);
  }
  add(type: Routine['type'], at?: Vec3) {
    const insert = initial(type);
    if (at && type === 'walk') Object.assign(insert, at);
    if (!this.root) return this.actor({ routine: insert }, []);
    const root = structuredClone(this.root);
    const parent = nodeAt(root, this.path)!;
    if ('children' in parent) {
      parent.children.push(insert);
      this.actor({ routine: root }, [...this.path, parent.children.length - 1]);
    } else if ('child' in parent) {
      parent.child = { type: 'sequence', children: [parent.child, insert] };
      this.actor({ routine: root }, [...this.path, 0, 1]);
    } else {
      const path = this.path.slice(0, -1);
      const list = nodeAt(root, path)!;
      if ('children' in list) {
        const index = this.path.at(-1)! + 1;
        list.children.splice(index, 0, insert);
        this.actor({ routine: root }, [...path, index]);
      } else if ('child' in list) {
        list.child = { type: 'sequence', children: [list.child, insert] };
        this.actor({ routine: root }, [...path, 0, 1]);
      } else this.actor({ routine: { type: 'sequence', children: [root, insert] } }, [1]);
    }
  }
  reorder(op: 'up' | 'down' | 'copy' | 'remove') {
    if (!this.root) return;
    const root = structuredClone(this.root);
    if (!this.path.length && op === 'remove') return this.preset('');
    const index = this.path.at(-1) ?? 0;
    const path = this.path.slice(0, -1);
    const parent = nodeAt(root, path);
    if (!parent || !this.path.length || !('children' in parent)) throw Error('Choose a step in a sequence or selector.');
    const list = parent.children;
    let target = index;
    switch (op) {
      case 'remove':
        if (list.length <= 1) throw Error('Leave one step or remove the parent group.');
        list.splice(index, 1);
        target = Math.min(index, list.length - 1);
        break;
      case 'copy':
        target++;
        list.splice(target, 0, structuredClone(list[index]));
        break;
      case 'up':
      case 'down':
        target += op === 'up' ? -1 : 1;
        if (target < 0 || target >= list.length) return;
        [list[target], list[index]] = [list[index], list[target]];
        break;
    }
    this.actor({ routine: root }, [...path, target]);
  }
  logic(graph: LogicGraph) {
    this.commit({ ...this.state, graph: readLogic(graph, this.scene) });
  }
  line(id: string, change: Record<string, unknown>) {
    if (!this.graph) return;
    this.logic({ ...this.graph, nodes: this.graph.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)) });
  }
  /** Insert a question on a single answer. Its first answer preserves all
   * existing actions on that path. Declining takes a new private reply. */
  followUp(id: string, edge: 'next' | 'otherwise') {
    const n = this.conversation.find((node) => node.id === id);
    if (!this.graph || n?.type !== 'choice') throw Error('Choose a question first.');
    const ask = freshId(this.graph, 'ask');
    const nodes = this.graph.nodes.map((node) => (node.id === id ? { ...node, [edge]: ask } : node));
    const end = freshId(this.graph, 'later');
    const yes = n[edge] ?? freshId(this.graph, 'reply');
    nodes.push(
      {
        id: ask,
        type: 'choice',
        title: n.title,
        text: 'Would you like to hear more?',
        yes: 'Go on',
        no: 'Maybe later',
        next: yes,
        otherwise: end,
      },
      { id: end, type: 'toast', text: 'Come back anytime.' },
    );
    if (!n[edge]) nodes.push({ id: yes, type: 'toast', text: 'The trail starts by the old oak.' });
    this.logic({ ...this.graph, nodes });
    return ask;
  }
  startDialogue() {
    if (this.talk) return;
    const graph: LogicGraph = { ...this.graph, nodes: [...(this.graph?.nodes ?? [])] };
    const add = (base: string, n: LogicNode) => {
      n.id = freshId(graph, base);
      graph.nodes.push(n);
      return n.id;
    };
    const hello = add('meet', { type: 'talk', id: '', object: this.object.id, range: 3.5, once: false });
    const answer = add('ask', {
      type: 'choice',
      id: '',
      title: this.name,
      text: 'Would you like a tip for exploring?',
      yes: 'Tell me',
      no: 'Maybe later',
    });
    const yes = add('tip', { type: 'toast', id: '', text: 'Climb somewhere high to plan a route.' });
    const no = add('later', { type: 'toast', id: '', text: 'See you around!' });
    const next = graph.nodes.find((n) => n.id === hello)!;
    next.next = answer;
    const question = graph.nodes.find((n) => n.id === answer)!;
    if (question.type === 'choice') {
      question.next = yes;
      question.otherwise = no;
    }
    this.logic(graph);
  }
}
type Vec3 = { x: number; y: number; z: number };
