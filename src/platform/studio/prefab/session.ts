import { castLook, type SceneObject } from '../../api/scene';
import {
  emptyPrefabs,
  inspectPrefab,
  prefabKey,
  type Prefab,
  type PrefabPart,
  type Placement,
  type PrefabInstance,
} from '../../api/prefab';
import { editPrefabs, importPrefab, ImportConflict, linkedGroup, validateLinks, definitionTree, type PrefabEdit } from '../prefabs';
import { placement, type Surface } from './placement';
import type { Project } from '../project';

type Point = Pick<Placement, 'x' | 'y' | 'z'>;
type State = { project: Project; id?: string; selected?: string; sceneKey?: string };
export type CaptureRow = { id: string; name: string; objects: string[]; linked: boolean };
const nextKey = (stem: string, list: { id: string }[]) => {
  const key =
    stem
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 32)
      .replace(/(^-|-$)/g, '') || 'part';
  const ids = new Set(list.map((item) => item.id));
  if (!ids.has(key)) return key;
  let i = 2;
  while (ids.has(key + '-' + i)) i++;
  return key + '-' + i;
};
const channels = (scene: SceneObject[]) =>
  scene.flatMap((o) => o.components.flatMap((c) => (['Plate', 'Latch'].includes(c.type) ? [Math.round(c.value)] : [])));

/** Immutable project values are shared across undo steps. GLBs and unchanged
 * packs are never cloned during a gesture. Commit to Studio just once. */
export class PrefabSession {
  private past: State[] = [];
  private future: State[] = [];
  private state: State;
  constructor(
    readonly original: Project,
    preferred?: string,
  ) {
    const group = linkedGroup(original, preferred);
    this.state = { project: original, sceneKey: preferred };
    this.open(group?.instance.prefab ?? this.definitions[0]?.id);
    if (group) {
      const index = group.objects.findIndex((o) => o.id === preferred);
      const preview = inspectPrefab(this.book, this.id!, original.packs);
      this.state.selected = preview.owners.get(preview.objects[index].id);
    }
  }
  get id() {
    return this.state.id;
  }
  get selected() {
    return this.state.selected;
  }
  get sceneKey() {
    return this.state.sceneKey;
  }
  get project() {
    return this.state.project;
  }
  get dirty() {
    return this.original !== this.project;
  }
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
  get book() {
    return this.project.prefabs ?? emptyPrefabs();
  }
  get definitions() {
    return this.book.definitions;
  }
  get current() {
    return this.definitions.find((d) => d.id === this.id);
  }
  get part() {
    return this.current?.parts.find((p) => p.id === this.selected);
  }
  get nestable() {
    return this.definitions.filter((d) => !definitionTree(this.book, d.id).some((n) => n.id === this.id));
  }
  get links() {
    return this.book.instances.filter((i) => definitionTree(this.book, i.prefab).some((d) => d.id === this.id));
  }
  get captureRows(): CaptureRow[] {
    const { loose, groups } = validateLinks(this.project);
    return [
      ...loose.map((o) => ({ id: o.id, name: o.asset.split(' ')[0], objects: [o.id], linked: false })),
      ...groups.map((g) => ({ id: g.objects[0].id, name: g.instance.id, objects: g.objects.map((o) => o.id), linked: true })),
    ];
  }
  open(id?: string, part?: string) {
    this.state = { ...this.state, id, selected: part };
    if (!this.part) this.state.selected = this.current?.parts[0].id;
  }
  select(id?: string) {
    this.state = { ...this.state, selected: id };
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
  private record(project: Project, id = this.id, selected = this.selected, sceneKey = this.sceneKey) {
    this.past.push(this.state);
    if (this.past.length > 60) this.past.shift();
    this.future = [];
    this.state = { project, sceneKey };
    this.open(id, selected);
  }
  private edit(change: PrefabEdit, id = this.id, selected = this.selected) {
    this.record(editPrefabs(this.project, [change]), id, selected);
  }
  create(example: Prefab) {
    const id = nextKey(example.id, this.definitions);
    const name = id === example.id ? example.name : example.name + ' ' + id.split('-').pop();
    this.edit({ op: 'define', definition: { ...example, name, id } }, id, example.parts[0].id);
  }
  capture(name: string, objects: string[], rules: boolean) {
    if (!name.trim()) throw Error('Name this prefab first.');
    const id = nextKey(name, this.definitions);
    this.edit({ op: 'capture', name, id, objects, rules }, id, '');
  }
  import(raw: unknown) {
    const next = importPrefab(this.project, raw);
    this.record(next, (raw as { root: string }).root, '');
  }
  fromPack(pack: string, prefab: string, packs = this.project.packs) {
    const key = prefabKey(pack, prefab);
    const input = { ...this.project, packs };
    const load = (as: string) => editPrefabs(input, [{ op: 'import', pack, prefab, as }]);
    let next: Project;
    try {
      next = load(key);
    } catch (e) {
      if (!(e instanceof ImportConflict)) throw e;
      // Keep the user's customizations on the original and all linked copies.
      const fresh = nextKey(key, [...this.definitions, { id: key }]);
      this.record(load(fresh), fresh, '');
      return 'Imported a separate copy. Your edited definition is unchanged.';
    }
    if (packs === this.project.packs && this.definitions.some((d) => d.id === key)) {
      this.open(key);
      return 'Opened the existing definition.';
    }
    this.record(next, key, '');
    return 'Review the parts and events, then place a copy.';
  }
  define(changes: Partial<Pick<Prefab, 'name' | 'parts' | 'logic'>>, selected = this.selected) {
    const definition = { ...this.current!, ...changes };
    this.edit({ op: 'define', definition, replace: true }, definition.id, selected);
  }
  delete() {
    const key = this.id!;
    const linked = this.links.length;
    const parent = this.definitions.find((d) => d.parts.some((part) => 'prefab' in part && part.prefab === key));
    if (parent) throw Error('Used inside ' + parent.name + '. Remove that part first.');
    if (linked) throw Error('Remove or detach the ' + linked + ' linked ' + (linked === 1 ? 'copy' : 'copies') + ' in the scene first.');
    const project = editPrefabs(this.project, [{ op: 'delete', id: key }]);
    this.record(project, project.prefabs?.definitions[0].id ?? '', '');
  }
  patch(changes: Partial<PrefabPart>) {
    if (!this.part) return;
    const parts = this.current!.parts.map((p) => (p.id === this.selected ? { ...p, ...changes } : p));
    this.define({ parts });
  }
  add(kind: 'asset' | 'prefab', value: string) {
    const parts = this.current!.parts;
    const id = nextKey(value.split(' ')[0].split('/').pop()!, parts);
    const pose = { id, x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
    for (let ring = 1; ring <= 8; ring++) {
      const x = ring * 1.5;
      const available = [
        [x, 0],
        [-x, 0],
        [0, x],
        [0, -x],
        [x, x],
        [-x, x],
        [x, -x],
        [-x, -x],
      ].find(([a, b]) => parts.every((p) => Math.hypot(p.x - a, p.z - b) > 1));
      if (available) {
        [pose.x, pose.z] = available;
        break;
      }
    }
    const part: PrefabPart =
      kind === 'prefab'
        ? { ...pose, prefab: value }
        : {
            ...pose,
            asset: value,
            components: castLook(value) ? [{ type: 'Greet', value: 4 }] : value.includes('/') ? [{ type: 'Decoration', value: 1 }] : [],
          };
    this.define({ parts: [...parts, part] }, id);
  }
  duplicate() {
    if (!this.part) return;
    const { parts } = this.current!;
    const id = nextKey(this.part.id, parts);
    const x = this.part.x + (this.part.x > 254 ? -1.5 : 1.5);
    this.define({ parts: [...parts, { ...this.part, id, x }] }, id);
  }
  remove() {
    const parts = this.current!.parts.filter((p) => p.id !== this.selected);
    if (!parts.length) throw Error('Keep one part or remove the entire prefab.');
    this.define({ parts }, parts[0].id);
  }
  place(origin: Point, surface?: Surface) {
    const { project, id, book } = this;
    if (!id) return;
    const key = nextKey(id, book.instances);
    const instance: PrefabInstance = { id: key, prefab: id, ...origin, yaw: 0, scale: 1 };
    const { objects, nodes } = inspectPrefab(book, id, project.packs);
    const local = objects.map((o) => ({ ...o, x: o.x - 0.5, y: o.y - 70.5, z: o.z - 0.5 }));
    Object.assign(instance, placement(origin, local, project.scene, surface));
    const used = new Set(channels(project.scene));
    for (const n of validateLinks(project).compiled.nodes) if (n.type === 'open') used.add(n.channel);
    const localChannels = [...channels(objects), ...nodes.flatMap((n) => (n.type === 'open' ? [n.channel] : []))];
    let offset = 0;
    while (offset < 30 && localChannels.some((n) => used.has(((n + offset - 1) % 30) + 1))) offset++;
    if (offset === 30) throw Error('No free channel combination. Free a gate channel or change the prefab before placing another copy.');
    if (offset) instance.channelOffset = offset;
    const next = editPrefabs(project, [{ op: 'place', instance }]);
    const group = validateLinks(next).groups.find((g) => g.instance.id === key)!;
    this.record(next, id, this.selected, group.objects[0].id);
    return key;
  }
}
