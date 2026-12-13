import type { LogicGraph, LogicNode } from '../api/logic';
import type { Project } from './project';
import type { LogicEdit } from './logic/operations';
import { coursePatch } from './course';
import { worldPatch } from './world';

export function sceneContents(p: Project) {
  return {
    objects: p.scene,
    prefabs: p.prefabs ?? { definitions: [], instances: [] },
    packs: p.packs ?? [],
    hands: p.hands ?? [],
    reward: p.reward,
    logic: p.logic ?? { nodes: [] },
    course: coursePatch(p),
    landscape: worldPatch(p),
  };
}
type Snapshot = ReturnType<typeof sceneContents>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function changedFields<T extends LogicNode | Project['scene'][number]>(old: T, next: T) {
  const before = old as Record<string, unknown>,
    after = next as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  for (const key of Object.keys(before))
    if (!(key in after) || after[key] === undefined) {
      if (!['next', 'otherwise', 'pos'].includes(key)) return;
      fields[key] = null;
    }
  for (const key of Object.keys(after)) if (after[key] !== undefined && !same(before[key], after[key])) fields[key] = after[key];
  return fields;
}
function rules(old: LogicGraph, next: LogicGraph) {
  if (!same(old.panels, next.panels) || old.nodes.length !== next.nodes.length) return;
  const edits: LogicEdit[] = [];
  for (const [i, n] of next.nodes.entries()) {
    const prev = old.nodes[i];
    if (n.type !== prev.type || n.id !== prev.id) return;
    const fields = changedFields(prev, n);
    if (!fields) return;
    if (Object.keys(fields).length) edits.push({ op: 'patch', id: n.id, fields });
  }
  return edits.length && edits.length <= 64 ? edits : undefined;
}
function objects(old: Project['scene'], next: Project['scene']) {
  if (old.length !== next.length) return;
  const edits = [];
  for (const [i, n] of next.entries()) {
    const prev = old[i];
    if (n.id !== prev.id) return;
    const changes = changedFields(prev, n);
    if (!changes) return;
    if (Object.keys(changes).length) edits.push({ op: 'update', id: n.id, changes });
  }
  return edits.length ? edits : undefined;
}

/** Build a single optimistic-revision request. Prefer a small patch for
 * moves and dialogue changes. Structural edits still commit atomically.
 * Never send unchanged model bytes back over the network. */
export function sceneSave(baseline: string, p: Project, mapEditable = false) {
  const old = JSON.parse(baseline) as Snapshot;
  const next = sceneContents(p);
  const changed = (Object.keys(next) as (keyof Snapshot)[]).filter((k) => !same(old[k], next[k]));
  if (changed.length === 1) {
    if (changed[0] === 'reward') return { tool: 'configure_reward', args: { reward: next.reward } };
    if (changed[0] === 'logic') {
      const edits = rules(old.logic, next.logic);
      return edits ? { tool: 'edit_logic', args: { edits } } : { tool: 'set_logic', args: { logic: next.logic } };
    }
    if (changed[0] === 'objects') {
      const edits = objects(old.objects, next.objects);
      if (edits) return { tool: 'edit_objects', args: { edits } };
    }
  }
  const args: Record<string, unknown> = { objects: next.objects };
  for (const key of changed) {
    if (!mapEditable && (key === 'course' || key === 'landscape'))
      throw Error('This map is managed in shared.ts. Reopen Scene to load the latest map.');
    args[key] = next[key];
  }
  return { tool: 'update_scene', args };
}
