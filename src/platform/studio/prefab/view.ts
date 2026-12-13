import * as THREE from 'three';
import { inspectPrefab, type Prefab, type PrefabPart } from '../../api/prefab';
import type { SceneObject } from '../../api/scene';
import { h } from '../../ui/dom';
import { Stage, mapModel, type Light } from '../stage';
import { StageShadows } from '../shadows';
import type { Project } from '../project';

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
type Click = { x: number; y: number; id?: string; moved: boolean };
type Drag = { part: PrefabPart; plane: number; hit: THREE.Vector3; x: number; z: number; shown?: SceneObject[] };
type Callbacks = { select: (id: string) => void; move: (x: number, z: number) => void; failed: () => void };

/** Same meshes, picking and lighting as the scene editor. A drag only updates
 * transforms. The final position is validated as one undoable definition edit. */
export class PrefabView {
  readonly canvas = h<'canvas'>('canvas.pf-canvas', { tabIndex: 0, 'aria-label': 'Prefab 3D preview' });
  private stage?: Stage;
  private key?: string;
  private root?: THREE.GridHelper;
  private parts: PrefabPart[] = [];
  private objects: SceneObject[] = [];
  private owners = new Map<string, string>();
  private readonly observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private yaw = -0.52;
  private pitch = 0.43;
  private zoom = 1;
  private points = new Map<number, THREE.Vector2>();
  private click?: Click;
  private drag?: Drag;
  private pinch = 0;
  private time = 0.1;
  private last = 0;
  private playing = false;
  private grid = true;
  private packs?: Project['packs'];
  private level?: Project;
  private light: Light = 'day';
  step = 0.25;
  constructor(
    private lean: boolean,
    private cb: Callbacks,
  ) {
    const c = this.canvas;
    c.onpointerdown = (e) => this.down(e);
    c.onpointermove = (e) => this.move(e);
    c.onpointerup = (e) => this.end(e);
    c.onpointercancel = (e) => this.end(e, true);
    c.onlostpointercapture = (e) => {
      if (this.points.has(e.pointerId)) this.end(e, true);
    };
    c.oncontextmenu = (e) => e.preventDefault();
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.magnify(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -180, 180) * 0.0017));
      },
      { passive: false },
    );
    this.observer = new ResizeObserver(() => this.refresh());
    this.observer.observe(c);
  }
  refresh = () => {
    if (!this.disposed && !this.frame) this.frame = requestAnimationFrame(this.draw);
  };
  private draw = (now: number) => {
    this.frame = 0;
    const c = this.canvas;
    if (!this.stage || !c.isConnected || !c.clientWidth || !c.clientHeight) return;
    if (this.playing) {
      this.refresh();
      if (now - this.last < (this.lean ? 64 : 32)) return;
      this.time += Math.min(0.12, (now - this.last) / 1000);
    }
    this.last = now;
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      this.lean ? 1 : 2,
      Math.sqrt((this.lean ? 54e4 : 22e5) / (c.clientWidth * c.clientHeight)),
    );
    const w = Math.max(1, Math.round(c.clientWidth * dpr)),
      h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (w !== c.width || h !== c.height) {
      c.width = w;
      c.height = h;
    }
    if (!this.stage.draw(c, this.yaw, this.pitch, this.zoom, this.light, this.time)) {
      this.playing = false;
      this.cb.failed();
    }
  };
  show(p: Project, def: Prefab | undefined, ids: string[], demo = false) {
    if (!def) {
      if (p !== this.level) {
        this.stage?.dispose();
        this.stage = mapModel(p, this.lean, this.refresh);
        this.level = p;
        this.key = undefined;
        this.root = undefined;
        this.owners = new Map(p.scene.map((o) => [o.id, o.id]));
        this.parts = [];
        this.objects = p.scene;
        this.zoom = 1;
        this.pitch = 0.73;
      }
    } else {
      const book = demo ? { definitions: [def], instances: [] } : p.prefabs!;
      const { objects, owners } = inspectPrefab(book, def.id, p.packs);
      const key = (demo ? 'demo-' : 'def-') + def.id;
      const same = this.key === key && p.packs === this.packs;
      const fresh = !same || !this.stage?.reposition(this.objects, objects);
      if (fresh) {
        this.stage?.dispose();
        const group = new THREE.Group();
        const floor = new StageShadows(() => 70.5, objects.length, [], group);
        this.stage = new Stage(group, [], this.refresh, floor);
        for (const o of objects) this.stage.addObject(o, p.packs);
        this.root = new THREE.GridHelper(48, 48, 0x99b4c3, 0x93a2bd);
        this.root.position.y = -0.02;
        this.root.material.transparent = true;
        this.root.material.opacity = 0.24;
        this.root.material.depthWrite = false;
        this.root.visible = this.grid;
        group.add(this.root);
        this.stage.fit(true);
        if (!same) {
          this.pitch = 0.43;
          this.yaw = -0.52;
          this.zoom = 1.09;
          this.time = 0.1;
        }
      }
      this.packs = p.packs;
      this.level = undefined;
      this.key = key;
      this.objects = objects;
      this.parts = demo ? [] : def.parts;
      this.owners = owners;
    }
    this.highlight(ids);
  }
  highlight(ids: string[]) {
    const selected = new Set(ids);
    this.stage?.highlight([...this.owners].filter(([, id]) => selected.has(id)).map(([id]) => id));
    this.refresh();
  }
  frameCopy(objects: SceneObject[]) {
    if (!this.stage || !objects.length) return;
    const box = new THREE.Box3();
    for (const { x, y, z, scale } of objects) {
      box.expandByPoint(new THREE.Vector3(x - scale, y, z - scale));
      box.expandByPoint(new THREE.Vector3(x + scale, y + 2 * scale, z + scale));
    }
    const radius = box.getSize(new THREE.Vector3()).length() * 0.7;
    this.zoom = this.stage.aim(box.getCenter(new THREE.Vector3()), Math.max(5, radius));
    this.yaw = -0.4;
    this.pitch = 0.61;
    this.refresh();
  }
  fit() {
    this.pitch = this.level ? 0.73 : 0.43;
    this.yaw = -0.52;
    this.zoom = this.level ? 1 : 1.09;
    this.stage?.fit(!this.level);
    this.refresh();
  }
  setLight(mode: Light) {
    this.light = mode;
    this.refresh();
  }
  toggleGrid() {
    this.grid = !this.grid;
    if (this.root) this.root.visible = this.grid;
    this.refresh();
    return this.grid;
  }
  togglePlay() {
    this.playing = !this.playing;
    this.last = performance.now();
    this.refresh();
    return this.playing;
  }
  magnify(ratio: number) {
    this.zoom = clamp(this.zoom * ratio, 0.23, this.level ? 54 : 18);
    this.refresh();
  }
  private distance() {
    const [a, b] = this.points.values();
    return a.distanceTo(b);
  }
  private down(e: PointerEvent) {
    const s = this.stage;
    if (!s) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.points.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY));
    if (this.points.size > 1) {
      this.click = undefined;
      this.cancelDrag();
      this.pinch = this.distance();
      return;
    }
    const ray = s.pointer(e);
    const key = e.button === 0 && !e.altKey ? ray.pick() : undefined;
    const id = key ? this.owners.get(key) : undefined;
    this.click = { id, x: e.clientX, y: e.clientY, moved: false };
    if (!id || !this.parts.length) return;
    const part = this.parts.find((item) => item.id === id);
    if (!part) return;
    const plane = 70.5 + part.y;
    const hit = ray.plane(plane);
    if (hit) this.drag = { part, plane, hit, x: part.x, z: part.z };
    this.cb.select(id);
  }
  private move(e: PointerEvent) {
    const last = this.points.get(e.pointerId);
    if (!last || !this.stage) return;
    const dx = e.clientX - last.x,
      dy = e.clientY - last.y;
    last.set(e.clientX, e.clientY);
    if (this.points.size > 1) {
      const distance = this.distance();
      if (this.pinch > 8 && distance > 8) this.magnify(distance / this.pinch);
      this.pinch = distance;
      return;
    }
    const click = this.click;
    if (!click) return;
    if (!click.moved && Math.hypot(e.clientX - click.x, e.clientY - click.y) < 4) return;
    click.moved = true;
    const d = this.drag;
    if (!d) {
      this.yaw -= dx * 0.009;
      this.pitch = clamp(this.pitch + dy * 0.007, -0.12, 1.53);
      this.refresh();
      return;
    }
    const pos = this.stage.pointer(e).plane(d.plane);
    if (!pos) return;
    const snap = (n: number) => clamp(Math.round(n / this.step) * this.step, -256, 256);
    const x = snap(d.part.x + pos.x - d.hit.x),
      z = snap(d.part.z + pos.z - d.hit.z);
    if (d.x === x && d.z === z) return;
    d.x = x;
    d.z = z;
    const next = this.objects.map((o) =>
      this.owners.get(o.id) === d.part.id ? { ...o, x: o.x + x - d.part.x, z: o.z + z - d.part.z } : o,
    );
    this.stage.reposition(d.shown ?? this.objects, next);
    d.shown = next;
    this.refresh();
  }
  private cancelDrag() {
    if (this.drag) for (const o of this.objects) if (this.owners.get(o.id) === this.drag.part.id) this.stage?.pose(o);
    this.drag = undefined;
    this.refresh();
  }
  private end(e: PointerEvent, cancel = false) {
    this.points.delete(e.pointerId);
    const click = this.click,
      d = this.drag;
    this.click = undefined;
    if (cancel) return this.cancelDrag();
    if (d) {
      this.cancelDrag();
      if (d.x !== d.part.x || d.z !== d.part.z) this.cb.move(d.x, d.z);
    } else if (click?.id && !click.moved && this.level) this.cb.select(click.id);
  }
  dispose() {
    this.disposed = true;
    this.points.clear();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    this.stage?.dispose();
  }
}
