import { animationNames, limits, loop, timeline, type Block, type Design, type Part, type Pose, type XYZ } from './design';
import { compileModel, poseAt, withClip } from './rig';
import { applyBrush, type Brush } from './sculpt';

export interface Selection {
  part: number;
  box: number;
  time: number;
  clip: string;
}
interface Snapshot extends Selection {
  design: Design;
}
export const snapTime = (v: number) => Math.round(v * 1000) / 1000;
export const boxCentre = ([x, y, z, w, h, d]: Block): XYZ => [x + w * 0.5, y + h * 0.5, z + d * 0.5];

function keysFor(d: Design, clip: string, p: Part, create = false) {
  if (clip === loop) return p.keys ?? (create ? (p.keys = []) : []);
  const { tracks } = timeline(d, clip);
  const active = tracks.find((t) => t.part === p.id);
  if (active) return active.keys;
  if (!create) return [];
  const t = { part: p.id, keys: [] };
  tracks.push(t);
  return t.keys;
}

export function availableId(wanted: string, ids: string[]) {
  if (!ids.includes(wanted)) return wanted;
  const root = wanted.replace(/-\d+$/, '').slice(0, 27);
  let n = 2;
  while (ids.includes(root + '-' + n)) n++;
  return root + '-' + n;
}

export function moveBlock(box: Block, mode: 'move' | 'size', axis: number, amount: number) {
  const i = (axis + (mode === 'size' ? 3 : 0)) as 0 | 1 | 2 | 3 | 4 | 5;
  box[i] += amount;
  if (mode === 'size') box[i] = Math.max(1, box[i]);
}

/** Keep source snapshots, never binary GLBs or geometry buffers. A failed edit
 * leaves the view and both undo stacks untouched. */
export class ModelSession {
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private _rig;
  private selected: Selection = { part: 0, box: 0, time: 0, clip: loop };
  private readonly baseline: string;
  private changed = false;
  constructor(design: Design) {
    this._rig = compileModel(design);
    this.selected.clip = this._rig.clip;
    this.baseline = JSON.stringify(this.design);
  }

  get rig() {
    return this._rig;
  }
  get design() {
    return this._rig.design;
  }
  get part() {
    return this.design.parts[this.selected.part];
  }
  get box() {
    return this.part.boxes[this.selected.box];
  }
  get index() {
    return this.selected.part;
  }
  get cell() {
    return this.selected.box;
  }
  get time() {
    return this.selected.time;
  }
  get clip() {
    return this.selected.clip;
  }
  get clips() {
    return [loop, ...(this.design.clips ?? []).map((c) => c.name)];
  }
  keys(part = this.part) {
    return keysFor(this.design, this.clip, part);
  }
  get key() {
    return this.keys().find((p) => p.at === this.time);
  }
  get dirty() {
    return this.changed;
  }
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  select(part: number, box = 0) {
    if (!this.design.parts[part]?.boxes[box]) throw Error('Select a box in this model.');
    this.selected = { ...this.selected, part, box };
  }
  seek(time: number) {
    this.selected.time = Math.max(0, Math.min(time, this.rig.duration));
  }
  selectClip(clip: string) {
    const rig = withClip(this.rig, clip);
    this._rig = rig;
    this.selected = { ...this.selected, clip, time: 0 };
  }
  addClip(copy = false) {
    this.edit((d, _p, _b, s) => {
      const clips = (d.clips ??= []);
      if (clips.length >= limits.clips) throw Error('Use up to ' + limits.clips + ' named clips besides Loop.');
      const current = timeline(d, s.clip);
      const ids = this.clips.map((name) => name.toLowerCase());
      const stem = copy ? s.clip.slice(0, 24).trimEnd() + ' copy' : 'Wave';
      let name = copy
        ? stem
        : (['Wave', 'Walk', 'Run', 'Speak', 'Nod', 'Collect', 'Victory', 'Point', 'Tip_hat', 'Idle'].find(
            (v) => !ids.includes(v.toLowerCase()),
          ) ?? 'Motion');
      for (let i = 2; ids.includes(name.toLowerCase()); i++) name = stem + ' ' + i;
      clips.push({ name, duration: current.duration, tracks: copy ? structuredClone(current.tracks) : [] });
      s.clip = name;
      if (!copy) s.time = 0;
    });
  }
  renameClip(name: string) {
    if (this.clip === loop) throw Error('The main timeline is always called Loop.');
    this.edit((d, _p, _b, s) => {
      timeline(d, s.clip).name = name;
      s.clip = name;
    });
  }
  deleteClip() {
    this.edit((d, _p, _b, s) => {
      if (s.clip === loop) {
        for (const p of d.parts) delete p.keys;
      } else {
        d.clips = d.clips?.filter((clip) => clip.name !== s.clip);
      }
      s.clip = loop;
      s.time = 0;
    });
  }

  private snapshot(): Snapshot {
    return { design: this.design, ...this.selected };
  }
  private commit({ design, ...sel }: Snapshot) {
    const rig = compileModel(design, this._rig, sel.clip);
    if (!rig.design.parts[sel.part]?.boxes[sel.box]) throw Error('Selection outside this design.');
    this._rig = rig;
    // Compiling creates a fresh Design even on undo. Compare its canonical
    // source, so undoing to the original also restores live draft actions.
    this.changed = JSON.stringify(rig.design) !== this.baseline;
    this.selected = sel;
    this.seek(sel.time);
  }
  undo(redo = false) {
    const [from, to] = redo ? [this.redoStack, this.undoStack] : [this.undoStack, this.redoStack];
    const next = from.at(-1);
    if (!next) return;
    const before = this.snapshot();
    this.commit(next);
    to.push(before);
    from.pop();
  }
  edit(fn: (model: Design, part: Part, box: Block, selection: Selection) => void) {
    const before = this.snapshot();
    const after = structuredClone(before);
    const part = after.design.parts[after.part];
    fn(after.design, part, part.boxes[after.box], after);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    this.commit(after);
    this.redoStack.length = 0;
    this.undoStack.push(before);
    if (this.undoStack.length > 60) this.undoStack.shift();
  }

  sculpt(index: number, brush: Brush, cells: ReadonlySet<number>) {
    let changed = 0;
    this.edit((design, _p, _b, selection) => {
      const part = design.parts[index];
      if (!part) throw Error('Pick a part in this model.');
      changed = applyBrush(part, brush, cells);
      if (!changed) return;
      selection.part = index;
      selection.box = brush.tool === 'erase' ? 0 : part.boxes.length - 1;
    });
    return changed;
  }
  replace(design: Design) {
    this.edit((d, _p, _b, s) => {
      delete d.clips;
      Object.assign(d, design);
      s.part = s.box = s.time = 0;
      s.clip = animationNames(design)[0] ?? loop;
    });
  }
  renamePart(id: string) {
    this.edit((d, p) => {
      for (const child of d.parts) if (child.parent === p.id) child.parent = id;
      for (const clip of d.clips ?? []) for (const track of clip.tracks) if (track.part === p.id) track.part = id;
      p.id = id;
    });
  }
  addPart(mode: 'add' | 'split' | 'copy') {
    this.edit((d, p, b, s) => {
      if (mode === 'split' && p.boxes.length < 2) throw Error('Leave at least one box in the original part.');
      const id = availableId(
        mode === 'copy' ? p.id : 'part',
        d.parts.map((p) => p.id),
      );
      const part: Part =
        mode === 'copy'
          ? { ...structuredClone(p), id }
          : {
              id,
              parent: p.id,
              boxes: [mode === 'split' ? p.boxes.splice(s.box, 1)[0] : [b[0], b[1] + b[4], b[2], 2, 2, 2, 'accent']],
              pivot: [0, 0, 0],
            };
      if (mode !== 'copy') part.pivot = boxCentre(part.boxes[0]);
      d.parts.push(part);
      if (mode === 'copy')
        for (const clip of d.clips ?? []) {
          const track = clip.tracks.find((t) => t.part === p.id);
          if (track) clip.tracks.push({ part: id, keys: structuredClone(track.keys) });
        }
      s.part = d.parts.length - 1;
      s.box = 0;
    });
  }
  deletePart() {
    this.edit((d, p, _b, s) => {
      if (d.parts.length === 1) throw Error('A model needs at least one part.');
      for (const child of d.parts) if (child.parent === p.id) child.parent = p.parent;
      for (const clip of d.clips ?? []) clip.tracks = clip.tracks.filter((t) => t.part !== p.id);
      d.parts.splice(s.part, 1);
      s.part = Math.min(s.part, d.parts.length - 1);
      s.box = 0;
    });
  }
  addBox(mode: 'new' | 'copy' | 'mirror') {
    this.edit((_d, p, b, s) => {
      const c: Block = [...b];
      if (mode === 'mirror') c[0] = -c[0] - c[3];
      else if (mode === 'new') c.splice(0, 7, b[0], b[1] + b[4], b[2], 2, 2, 2, 'accent');
      else c[0] += c[0] + c[3] < 128 ? 1 : -1;
      p.boxes.push(c);
      s.box = p.boxes.length - 1;
    });
  }
  deleteBox() {
    this.edit((_d, p, _b, s) => {
      if (p.boxes.length === 1) throw Error('A part needs a box. Remove the entire part instead.');
      p.boxes.splice(s.box, 1);
      s.box = Math.min(s.box, p.boxes.length - 1);
    });
  }
  reorder(offset: number) {
    this.edit((_d, p, b, s) => {
      const index = Math.max(0, Math.min(s.box + offset, p.boxes.length - 1));
      p.boxes.splice(s.box, 1);
      p.boxes.splice(index, 0, b);
      s.box = index;
    });
  }
  duration(seconds: number) {
    this.edit((d, _p, _b, s) => {
      const clip = timeline(d, s.clip);
      const scale = seconds / clip.duration;
      for (const t of clip.tracks) for (const k of t.keys) k.at = snapTime(k.at * scale);
      s.time = snapTime(s.time * scale);
      if (s.clip === loop) d.duration = seconds;
      else clip.duration = seconds;
    });
  }
  addKey(channel?: 'move' | 'rotate', axis?: number, value?: number) {
    this.edit((d, p, _b, s) => {
      const keys = keysFor(d, s.clip, p, true);
      let key = keys.find((k) => k.at === s.time);
      if (!key) {
        key = poseAt(this.rig, s.part, s.time);
        keys.push(key);
        keys.sort((a, b) => a.at - b.at);
      }
      if (channel && axis !== undefined && value !== undefined) (key[channel] ??= [0, 0, 0])[axis] = value;
    });
  }
  copyPose(): Pose {
    return this.key ? structuredClone(this.key) : poseAt(this.rig, this.index, this.time);
  }
  pastePose(source: Pose, mirror = false) {
    this.edit((d, p, _b, s) => {
      const keys = keysFor(d, s.clip, p, true);
      const pose = structuredClone(source);
      pose.at = s.time;
      if (mirror) {
        if (pose.move) pose.move[0] *= -1;
        if (pose.rotate) {
          pose.rotate[1] *= -1;
          pose.rotate[2] *= -1;
        }
      }
      const index = keys.findIndex((k) => k.at === s.time);
      if (index !== -1) keys[index] = pose;
      else keys.push(pose);
      keys.sort((a, b) => a.at - b.at);
    });
  }
  retime(at: number, copy = false) {
    this.edit((d, p, _b, s) => {
      const keys = keysFor(d, s.clip, p);
      const key = keys.find((k) => k.at === s.time);
      if (!key) throw Error('Select a key first.');
      if (key.at === at) return;
      if (keys.some((k) => k.at === at)) throw Error('This part already has a key at ' + at + 's.');
      if (copy) keys.push(structuredClone(key));
      key.at = s.time = at;
      keys.sort((a, b) => a.at - b.at);
    });
  }
  deleteKey() {
    this.edit((d, p, _b, s) => {
      const keys = keysFor(d, s.clip, p);
      const index = keys.findIndex((k) => k.at === s.time);
      if (index !== -1) keys.splice(index, 1);
    });
  }
}
