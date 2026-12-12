import {
  castLook,
  componentChoices,
  assetModel,
  library,
  families,
  components,
  cuts,
  finishes,
  readScene,
  sceneLimit,
  type SceneObject,
  type ComponentName,
} from '../api/scene';
import { h } from '../ui/dom';
import { characterView } from '../ui/characterview';
import type { Project } from './project';
import { colors, type Stage } from './stage';

const action = (text: string, onclick: () => void, disabled = false) =>
  h('button.studio-button', { type: 'button', onclick, disabled }, text);
const row = (...items: HTMLElement[]) => h('div.studio-row.wrap', {}, ...items);
const choice = (label: string, items: string[], current: string, onchange: (val: string) => void) => {
  const input = h<'select'>(
    'select.studio-input',
    { 'aria-label': label },
    ...items.map((i) => h('option', { value: i, selected: current === i }, i)),
  );
  input.onchange = () => onchange(input.value);
  return input;
};
const input = (label: string, value: number, change: (n: number) => void, step = 0.25) => {
  const field = h<'input'>('input.studio-input', { type: 'number', step, value, 'aria-label': label });
  field.onchange = () => {
    const n = field.valueAsNumber;
    field.valueAsNumber = value;
    if (Number.isFinite(n)) change(n);
  };
  return h('label.studio-field', {}, h('span', {}, label), field);
};

// Reuse a small number of painted swatches while typing in the search box.
// Portraits use the same rig and single WebGL context as the wardrobe.
const swatches = new Map<string, HTMLCanvasElement>();
function swatch(key: string) {
  const old = swatches.get(key);
  if (old) return old;
  if (swatches.size >= 72) swatches.delete(swatches.keys().next().value!);
  const tile = thumbnail(key);
  swatches.set(key, tile);
  return tile;
}
function thumbnail(key: string) {
  const canvas = h<'canvas'>('canvas', { width: 144, height: 100 });
  const actor = castLook(key);
  if (actor && characterView().draw(canvas, actor, [], { focus: 'face', yaw: 0.38, time: 0.38 })) return canvas;
  const ctx = canvas.getContext('2d')!;
  const { pieces, w, h: t, d } = assetModel(key);
  const s = Math.min(124 / (w + d), 82 / (t + (w + d) * 0.46));
  ctx.translate(72, 50);
  ctx.scale(s, s);
  for (const [x, y, z, a, b, c, color] of pieces.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2])) {
    const face = (shade: number, ...points: number[][]) => {
      ctx.fillStyle = '#' + colors[color].toString(16).padStart(6, '0');
      ctx.beginPath();
      for (const [i, j, k] of points) {
        const u = x + i - w / 2,
          v = z + k - d / 2;
        ctx.lineTo(u - v, (u + v) * 0.46 - y - j + t / 2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,' + shade + ')';
      ctx.fill();
    };
    face(0.28, [a, 0, 0], [a, 0, c], [a, b, c], [a, b, 0]);
    face(0.1, [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]);
    face(0, [0, b, 0], [a, b, 0], [a, b, c], [0, b, c]);
  }
  return canvas;
}

export class SceneEditor {
  private history: SceneObject[][] = [];
  private future: SceneObject[][] = [];
  private selected?: string;
  private dragging?: { x: number; z: number; before: SceneObject[] };
  private inspector = h('div.studio-section');
  private notice = h('div.live-note');
  private cut = 'Classic';
  private finish = 'Orchard';
  private step = 0.25;
  private list = h('div.scene-tiles');
  private search = h<'input'>('input.studio-input', { type: 'search', placeholder: 'Search objects', 'aria-label': 'Search objects' });
  constructor(
    private p: Project,
    tools: HTMLElement,
    private stage: () => Stage,
    private commit: (rebuild: boolean) => void,
    private focus: (o?: SceneObject) => void,
  ) {
    this.search.oninput = () => this.browse();
    tools.append(
      h(
        'div.studio-panel-head',
        {},
        h('h2', {}, 'Scene'),
        action('Frame all', () => this.focus()),
      ),
      this.notice,
      this.inspector,
      h(
        'div.studio-section',
        {},
        h('h2', {}, 'Library · ' + library.length.toLocaleString() + ' variants'),
        this.search,
        h(
          'div.studio-twins',
          {},
          choice('Style', cuts, this.cut, (v) => {
            this.cut = v;
            this.browse();
          }),
          choice('Finish', Object.keys(finishes), this.finish, (v) => {
            this.finish = v;
            this.browse();
          }),
        ),
        this.list,
      ),
    );
    this.draw();
    this.browse();
  }
  private browse() {
    const tiles = families
      .filter((f) => f.toLowerCase().includes(this.search.value.toLowerCase().trim()))
      .map((f) => {
        const key = [f, this.cut, this.finish].join(' ');
        return h('button.scene-tile', { title: 'Add ' + key, onclick: () => this.add(key) }, swatch(key), f);
      });
    this.list.replaceChildren(...(tiles.length ? tiles : ['No matching objects']));
  }
  private get object() {
    return this.p.scene.find((o) => o.id === this.selected);
  }
  private apply(scene: SceneObject[], id = this.selected, remember = true) {
    try {
      scene = readScene(scene);
    } catch (e) {
      this.notice.textContent = (e as Error).message;
      return false;
    }
    this.notice.textContent = '';
    if (remember) {
      this.history.push(this.p.scene);
      if (this.history.length > 60) this.history.shift();
      this.future = [];
    }
    this.p.scene = scene;
    this.selected = id;
    this.commit(true);
    this.draw();
    return true;
  }
  private add(asset: string, copy?: SceneObject) {
    let n = 1;
    while (this.p.scene.some((o) => o.id === 'part-' + n)) n++;
    const id = 'part-' + n;
    const o: SceneObject = copy
      ? { ...copy, x: copy.x + (copy.x > 0 ? -1.75 : 1.75), id }
      : { id, asset, x: 1.75, y: 70, z: -0.75, yaw: 0, scale: 1, components: castLook(asset) ? [{ type: 'Greet', value: 4 }] : [] };
    if (!copy) {
      for (const [x, z] of [
        [1.75, -0.75],
        [-0.75, -0.75],
        [1.75, 1.75],
        [-0.75, 1.75],
        [0.5, -1.5],
        [0.5, 2.5],
      ]) {
        if (!this.p.scene.some((p) => Math.hypot(p.x - x, p.z - z) < 1)) {
          o.x = x;
          o.z = z;
          break;
        }
      }
    }
    if (this.apply([...this.p.scene, o], id)) this.focus(o);
  }
  private draw() {
    const o = this.object;
    const undo = (from: SceneObject[][], to: SceneObject[][]) => {
      if (!from.length) return;
      to.push(this.p.scene);
      this.apply(from.pop()!, this.selected, false);
    };
    this.stage().highlight(o?.id);
    const title = (v: SceneObject) => v.id + ' · ' + v.asset.split(' ')[0];
    this.inspector.replaceChildren(
      row(
        action('Undo', () => undo(this.history, this.future), !this.history.length),
        action('Redo', () => undo(this.future, this.history), !this.future.length),
        choice('Snap', ['0.25', '0.5', '1'], String(this.step), (v) => (this.step = Number(v))),
      ),
      choice('Selection', ['Objects · ' + this.p.scene.length + ' / ' + sceneLimit, ...this.p.scene.map(title)], o ? title(o) : '', (v) => {
        this.selected = this.p.scene.find((item) => title(item) === v)?.id;
        this.draw();
        this.focus(this.object);
      }),
    );
    if (!o && this.p.scene.some((p) => p.id === 'portcullis'))
      this.inspector.append(
        h(
          'p.studio-hint',
          {},
          'Lantern Square · Push the crate onto the gold plate to raise the gate. Pick the guide to edit their greeting.',
        ),
      );
    if (!o) {
      this.inspector.append(h('p.studio-hint', {}, 'Add an object below. Drag it across the map, or drag the background to orbit.'));
      return;
    }
    const update = (delta: Partial<SceneObject>) => this.apply(this.p.scene.map((a) => (a === o ? { ...o, ...delta } : a)));
    this.inspector.append(
      h(
        'div.scene-fields',
        {},
        ...(['x', 'y', 'z', 'yaw', 'scale'] as const).map((k) =>
          input(k.toUpperCase(), o[k], (n) => update({ [k]: n }), k === 'yaw' ? 15 : this.step),
        ),
        action('Rotate', () => update({ yaw: (o.yaw + 90) % 360 })),
      ),
      row(
        action('Focus', () => this.focus(o)),
        action('Duplicate', () => this.add(o.asset, o)),
        action('Delete', () => this.apply(this.p.scene.filter((a) => a !== o))),
      ),
      h('h2', {}, 'Components'),
    );
    if (o.components.some((c) => c.type === 'Remote'))
      this.inspector.append(
        h(
          'p.studio-hint',
          {},
          'Press E near the rover to take the remote. Use WASD to drive, R to reset and E to let go. Rovers can press plates.',
        ),
      );
    if (o.components.some((c) => c.type === 'Plate' || c.type === 'Latch'))
      this.inspector.append(h('p.studio-hint', {}, 'A player or pushable object on a plate raises latches on the same channel.'));
    for (const c of o.components) {
      const name = Object.keys(components[c.type])[0];
      this.inspector.append(
        h(
          'div.studio-row',
          {},
          name
            ? input(c.type + ' · ' + name, c.value, (value) =>
                update({ components: o.components.map((item) => (item === c ? { ...item, value } : item)) }),
              )
            : h('span', {}, c.type),
          action('Remove', () => update({ components: o.components.filter((item) => item !== c) })),
        ),
      );
    }
    this.inspector.append(
      choice(
        'Add component',
        ['+ Add component', ...componentChoices(o.asset).filter((key) => !o.components.some((c) => c.type === key))],
        '',
        (key) => {
          const type = key as ComponentName;
          if (key in components && !update({ components: [...o.components, { type, value: Object.values(components[type])[0] ?? 1 }] }))
            this.draw();
        },
      ),
    );
  }
  down(e: PointerEvent) {
    if (e.button !== 0) return false;
    const ray = this.stage().pointer(e);
    this.selected = ray.pick();
    this.draw();
    const o = this.object;
    if (!o) return false;
    const hit = ray.plane(o.y);
    if (!hit) return false;
    this.dragging = { x: o.x - hit.x, z: o.z - hit.z, before: structuredClone(this.p.scene) };
    return true;
  }
  move(e: PointerEvent) {
    const d = this.dragging,
      o = this.object;
    if (!o || !d) return;
    const hit = this.stage().pointer(e).plane(o.y);
    if (!hit) return;
    const snap = (v: number) => Math.min(256, Math.max(-256, Math.round(v / this.step) * this.step));
    o.x = snap(hit.x + d.x);
    o.z = snap(hit.z + d.z);
    this.stage().pose(o);
    return true;
  }
  up() {
    const d = this.dragging;
    if (!d) return;
    this.dragging = undefined;
    if (JSON.stringify(d.before) !== JSON.stringify(this.p.scene)) {
      this.history.push(d.before);
      if (this.history.length > 60) this.history.shift();
      this.future = [];
      this.commit(false);
    }
    this.draw();
  }
}
