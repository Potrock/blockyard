import * as THREE from 'three';
import { characterView } from '../../ui/characterview';
import { h } from '../../ui/dom';
import { axes, type Block, type Paint, type Pose } from './design';
import { gridMaterial, gridUV, pickFace, SculptPreview, type Pencil } from './sculpt-view';
import type { Brush } from './sculpt';
import { atTime, rigBounds, poseAt, poseJoint, type Rig } from './rig';
import { type ModelSession, moveBlock } from './session';

type Direction = 'iso' | 'front' | 'side' | 'top';
export type Handle = 'move' | 'size' | 'offset' | 'turn';
const rad = Math.PI / 180;
const limit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dragThreshold = 4;
interface Callbacks {
  select: (part: number, box: number) => void;
  change: (mode: Handle, axis: number, delta: number, pose?: Pose) => void;
  sculpt: (part: number, brush: Brush, cells: ReadonlySet<number>) => void;
  sample: (paint: Paint) => void;
  tick: () => void;
  pause: () => void;
  hint: (text?: string) => void;
}

/** Renders the same indexed triangles and clip transforms as an exported GLB.
 * Only the active drag's outline moves until pointer-up, so the mouse never
 * triggers a stream of remeshes or history entries. */
export class ModelViewport {
  readonly canvas = h<'canvas'>('canvas', { 'aria-label': 'Orbit the model or pick a box', tabindex: 0 });
  readonly root = h('div.ms-viewport', {}, this.canvas);
  private readonly world = new THREE.Group();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 });
  private readonly lattice = gridMaterial(this.material);
  private readonly selected = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry()),
    new THREE.LineBasicMaterial({ color: 0xffc14c, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false }),
  );
  private readonly pivot = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfefaff, transparent: true, depthTest: false, depthWrite: false }),
  );
  private readonly anchor = new THREE.Vector3();
  private readonly grid = new THREE.GridHelper(2, 20, 0x9daecc, 0x7283a0);
  private readonly axes = axes.map((text, i) => {
    const el = h<'button'>('button.ms-axis', { type: 'button', 'data-axis': text }, text);
    el.onpointerdown = (e) => this.handleDown(e, i);
    el.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1;
      const pose = this.animatedPose();
      if (pose) (this.mode === 'turn' ? pose.rotate! : pose.move!)[i] += delta;
      this.events.change(this.mode, i, delta, pose);
    };
    return el;
  });
  private readonly lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly directions = axes.map((__, i) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    shape.dataset.axis = axes[i];
    this.lines.append(shape);
    return shape;
  });
  private readonly meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly resize = new ResizeObserver(() => this.invalidate());
  private rig?: Rig;
  private frame = 0;
  private last = 0;
  private yaw = 54 * rad;
  private pitch = 20 * rad;
  private span = 1;
  private zoom = 1;
  private play = false;
  private helpers = true;
  private mode: Handle = 'move';
  private disposed = false;
  private readonly preview: SculptPreview;
  private pencil?: Pencil;
  private drag?: { id: number; x: number; y: number; projection: THREE.Vector2; axis: number; delta: number; initial: number; pose?: Pose };
  private orbit?: { id: number; x: number; y: number; yaw: number; pitch: number; pan: boolean; centre: THREE.Vector3; turned: boolean };

  constructor(
    private session: ModelSession,
    private lean: boolean,
    private events: Callbacks,
  ) {
    this.preview = new SculptPreview(this.invalidate, events.hint);
    this.root.append(this.lines, ...this.axes);
    this.grid.material.transparent = true;
    this.grid.material.depthWrite = false;
    this.grid.material.opacity = 0.28;
    this.grid.position.y = -0.002;
    this.world.add(this.grid);
    this.selected.renderOrder = 24;
    this.pivot.renderOrder = 25;
    this.lines.setAttribute('aria-hidden', 'true');
    this.canvas.oncontextmenu = (e) => e.preventDefault();
    this.canvas.onwheel = (e) => {
      e.preventDefault();
      this.scale(Math.exp(-limit(e.deltaY, -150, 150) * 0.0025));
    };
    this.canvas.onpointerdown = (e) => {
      if (this.dragging || this.orbit) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.preview.clear();
      if (this.pencil && !this.play && !e.shiftKey && !e.altKey && e.button === 0) {
        const face = this.hit(e);
        if (face) {
          if (this.pencil === 'sample') this.events.sample(this.session.design.parts[face.part].boxes[face.box][6]);
          else this.preview.start(this.session.design, face, this.pencil, e.pointerId);
          return;
        }
      }
      this.orbit = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        yaw: this.yaw,
        pitch: this.pitch,
        pan: e.shiftKey || e.button !== 0,
        centre: this.anchor.clone(),
        turned: false,
      };
    };
    this.canvas.onpointermove = (e) => {
      const o = this.orbit;
      if (!o && this.pencil && !this.play) {
        if (this.preview.pointer !== undefined) {
          if (this.preview.pointer === e.pointerId && this.pencil !== 'sample')
            this.preview.extend(this.session.design, this.pencil, this.ray(e).ray);
        } else if (!e.buttons && e.pointerType !== 'touch') {
          const face = !e.altKey && !e.shiftKey && this.hit(e);
          if (face) this.preview.start(this.session.design, face, this.pencil);
          else this.preview.clear();
        }
        return;
      }
      if (o?.id !== e.pointerId) return;
      const dx = e.clientX - o.x,
        dy = e.clientY - o.y;
      if (!o.turned && Math.hypot(dx, dy) < dragThreshold) return;
      o.turned = true;
      if (o.pan) {
        const step = (2 * this.camera.top) / this.canvas.clientHeight;
        const axis = new THREE.Vector3();
        this.anchor
          .copy(o.centre)
          .addScaledVector(axis.setFromMatrixColumn(this.camera.matrixWorld, 0), -dx * step)
          .addScaledVector(axis.setFromMatrixColumn(this.camera.matrixWorld, 1), dy * step);
      } else {
        this.yaw = o.yaw - dx * 0.009;
        this.pitch = limit(o.pitch + dy * 0.009, -Math.PI / 2 + 0.0001, Math.PI / 2 - 0.0001);
      }
      this.invalidate();
    };
    this.canvas.onpointerleave = () => {
      if (this.preview.pointer === undefined) this.preview.clear();
    };
    this.canvas.onpointerup = (e) => {
      if (this.preview.pointer === e.pointerId && this.pencil && this.pencil !== 'sample') {
        this.preview.extend(this.session.design, this.pencil, this.ray(e).ray);
        const stroke = this.preview.clear()!;
        if (stroke.error) this.events.hint(stroke.error);
        else this.events.sculpt(stroke.face.part, this.pencil, stroke.cells);
        return;
      }
      const o = this.orbit;
      if (o?.id !== e.pointerId) return;
      this.orbit = undefined;
      if (!o.turned && !o.pan && (!this.pencil || this.play)) {
        const face = this.hit(e);
        if (face) {
          this.helpers = true;
          this.events.select(face.part, face.box);
        }
      }
    };
    this.canvas.onlostpointercapture = (e) => {
      if (this.preview.pointer === e.pointerId) this.preview.clear();
      if (this.orbit?.id === e.pointerId) this.orbit = undefined;
    };
    this.resize.observe(this.canvas);
    this.frameAll();
  }

  get playing() {
    return this.play;
  }
  get visible() {
    return this.helpers;
  }
  get action() {
    return this.mode;
  }
  get dragging() {
    return !!this.drag || this.preview.pointer !== undefined;
  }
  get motion() {
    return this.mode === 'offset' || this.mode === 'turn';
  }

  private animatedPose() {
    if (!this.motion) return;
    const s = this.session;
    const frame = s.key ?? poseAt(s.rig, s.index, s.time);
    return { at: s.time, move: frame.move ? [...frame.move] : [0, 0, 0], rotate: frame.rotate ? [...frame.rotate] : [0, 0, 0] } as Pose;
  }

  brush(pencil?: Pencil) {
    this.preview.clear();
    this.pencil = pencil;
    this.canvas.classList.toggle('ms-sculpt', !!pencil && !this.play);
    this.invalidate();
  }
  cancelStroke() {
    if (this.preview.pointer === undefined) return false;
    this.preview.clear();
    return true;
  }
  handle(mode: Handle) {
    this.mode = mode;
    this.helpers = true;
    this.invalidate();
  }

  toggleHelpers() {
    this.helpers = !this.helpers;
    this.invalidate();
  }

  animate(play: boolean) {
    this.play = play && this.session.rig.animated;
    this.brush(this.pencil);
    this.last = performance.now();
    this.invalidate();
  }

  scale(ratio: number) {
    this.zoom = limit(this.zoom * ratio, 0.14, 12);
    this.invalidate();
  }
  view(which: Direction) {
    this.pitch = which === 'iso' ? 20 * rad : which === 'top' ? Math.PI / 2 - 0.0001 : 0;
    this.yaw = which === 'iso' ? 54 * rad : which === 'side' ? Math.PI / 2 : 0;
    this.frameAll();
  }
  frameAll() {
    const model = this.session.rig;
    const bounds = rigBounds(model, this.session.time);
    if (model.animated) for (let i = 0; i < 8; i++) bounds.union(rigBounds(model, (i * model.duration) / 8));
    bounds.getCenter(this.anchor);
    const dim = bounds.getSize(new THREE.Vector3());
    this.span = Math.max(0.03, Math.max(dim.x, dim.y, dim.z) * 0.65, dim.length() * 0.49);
    this.zoom = 1;
    this.grid.scale.setScalar(this.span * 1.8);
    this.invalidate();
  }
  focus() {
    const mesh = this.meshes[this.session.index];
    if (!mesh) return;
    const [x, y, z, w, h, d] = this.session.box;
    this.anchor
      .set(x + w * 0.5, y + h * 0.5, z + d * 0.5)
      .sub(new THREE.Vector3(...this.session.part.pivot))
      .divideScalar(this.session.design.unit);
    mesh.localToWorld(this.anchor);
    this.zoom = limit(this.span / ((Math.max(...(this.session.box.slice(3, 6) as number[])) * 1.3) / this.session.design.unit), 1, 12);
    this.invalidate();
  }
  invalidate = () => {
    if (!this.frame && !this.disposed) this.frame = requestAnimationFrame(this.draw);
  };
  private clear() {
    this.selected.removeFromParent();
    this.pivot.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.meshes.length = 0;
  }
  private build() {
    this.preview.clear();
    const next = this.session.rig;
    if (
      this.rig?.parts.length === next.parts.length &&
      next.parts.every((p, i) => p.positions === this.rig!.parts[i].positions && p.parent === this.rig!.parts[i].parent)
    ) {
      this.rig = next;
      return;
    }
    this.clear();
    this.rig = this.session.rig;
    for (const p of this.rig.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3));
      g.setAttribute('color', new THREE.BufferAttribute(p.colors, 3));
      g.setIndex(new THREE.BufferAttribute(p.indices, 1));
      this.meshes.push(new THREE.Mesh(g, this.material));
    }
    this.meshes.forEach((m, i) => (this.meshes[this.rig!.parts[i].parent] ?? this.world).add(m));
  }

  private ray(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height), this.camera);
    return ray;
  }
  private hit(e: PointerEvent) {
    if (this.session.rig === this.rig) return pickFace(this.session.design, this.meshes, this.ray(e));
  }

  private project(p: THREE.Vector3) {
    p.project(this.camera);
    return new THREE.Vector2((1 + p.x) * this.canvas.clientWidth * 0.5, (1 - p.y) * this.canvas.clientHeight * 0.5);
  }
  private direction(axis: number) {
    const mesh = this.meshes[this.session.index];
    const basis = this.mode === 'offset' ? mesh.parent! : mesh;
    const v = new THREE.Vector3().setComponent(axis, 1 / this.session.design.unit);
    return this.project(basis.localToWorld(v)).sub(this.project(basis.getWorldPosition(new THREE.Vector3())));
  }

  private handleDown(e: PointerEvent, axis: number) {
    if (e.button !== 0 || this.orbit || this.drag || this.rig !== this.session.rig) return;
    const el = this.axes[axis];
    const projection = this.direction(axis);
    if (this.mode !== 'turn' && projection.length() < 0.25) return;
    this.events.pause();
    el.setPointerCapture(e.pointerId);
    const pose = this.animatedPose();
    const initial = pose ? (this.mode === 'turn' ? pose.rotate! : pose.move!)[axis] : 0;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, projection, axis, delta: 0, initial, pose };
    el.classList.add('active');
    el.onpointermove = (event) => {
      const drag = this.drag;
      if (!drag || drag.id !== event.pointerId) return;
      if (drag.pose) {
        const turn = this.mode === 'turn';
        const dx = event.clientX - drag.x,
          dy = event.clientY - drag.y;
        const step = turn ? (event.shiftKey ? 0.2 : 1) : event.shiftKey ? 0.1 : 0.25;
        const distance = turn ? (dx - dy) * 0.75 : (projection.x * dx + projection.y * dy) / projection.lengthSq();
        const max = turn ? 3600 : 128;
        const value = limit(Math.round((initial + Math.round(distance / step) * step) * 1000) / 1000, -max, max);
        drag.delta = value - initial;
        (turn ? drag.pose.rotate! : drag.pose.move!)[axis] = value;
        this.events.hint(
          axes[axis] + (turn ? ' rotation · ' : ' offset · ') + value + (turn ? '°' : ' cells') + ' at ' + drag.pose.at + 's',
        );
        this.invalidate();
        return;
      }
      const dot = projection.x * (event.clientX - drag.x) + projection.y * (event.clientY - drag.y);
      const delta = Math.round(dot / projection.lengthSq());
      const b = this.session.box;
      const start = Number(b[axis]),
        size = Number(b[axis + 3]);
      drag.delta = limit(delta, this.mode === 'move' ? -128 - start : 1 - size, 128 - start - size);
      this.events.hint(axes[axis] + ' ' + this.mode + ' · ' + (drag.delta > 0 ? '+' : '') + drag.delta + ' cells');
      this.invalidate();
    };
    const stop = (event: PointerEvent) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      this.drag = undefined;
      el.classList.remove('active');
      el.onpointermove = el.onpointerup = el.onpointercancel = el.onlostpointercapture = null;
      this.events.hint();
      if (event.type === 'pointerup' && drag.delta) this.events.change(this.mode, axis, drag.delta, drag.pose);
      this.invalidate();
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = stop;
  }

  private outline(visible: boolean) {
    this.selected.visible = this.pivot.visible = visible;
    this.lines.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) {
      for (const el of this.axes) el.hidden = true;
      return;
    }
    const s = this.session;
    const unit = s.design.unit;
    const mesh = this.meshes[s.index];
    const box: Block = [...s.box];
    if (this.drag && (this.mode === 'move' || this.mode === 'size')) moveBlock(box, this.mode, this.drag.axis, this.drag.delta);
    const [x, y, z, w, h, d] = box,
      [a, b, c] = s.part.pivot;
    if (this.motion) {
      const bounds = s.rig.parts[s.index].bounds;
      bounds.getCenter(this.selected.position);
      bounds.getSize(this.selected.scale);
    } else {
      this.selected.position.set((x + w * 0.5 - a) / unit, (y + h * 0.5 - b) / unit, (z + d * 0.5 - c) / unit);
      this.selected.scale.set(w / unit, h / unit, d / unit);
    }
    this.pivot.scale.setScalar((this.camera.top * 8) / Math.max(1, this.canvas.clientHeight));
    if (this.selected.parent !== mesh) mesh.add(this.selected, this.pivot);
    mesh.updateWorldMatrix(true, true);
    const centre = this.project((this.motion ? this.pivot : this.selected).getWorldPosition(new THREE.Vector3()));
    for (let i = 0; i < 3; i++) {
      const el = this.axes[i],
        line = this.directions[i];
      const v = this.direction(i);
      if (this.mode === 'turn') v.set(Math.cos((i * 2 * Math.PI) / 3 + 0.5), Math.sin((i * 2 * Math.PI) / 3 + 0.5));
      const length = v.length();
      line.style.visibility = '';
      el.hidden = length < 0.25;
      if (el.hidden) {
        line.style.visibility = 'hidden';
        continue;
      }
      const half = this.motion ? 46 : Number(box[i + 3]) * length * 0.5;
      const end = v
        .normalize()
        .multiplyScalar(Math.max(60, half + 27))
        .add(centre);
      el.style.left = end.x + 'px';
      el.style.top = end.y + 'px';
      el.title =
        this.mode === 'turn'
          ? 'Rotate joint ' + axes[i]
          : this.mode === 'offset'
            ? 'Offset joint ' + axes[i]
            : (this.mode === 'move' ? 'Move' : 'Resize') + ' along ' + axes[i];
      el.setAttribute('aria-label', el.title);
      line.setAttribute('x1', String(centre.x));
      line.setAttribute('y1', String(centre.y));
      line.setAttribute('x2', String(end.x));
      line.setAttribute('y2', String(end.y));
    }
  }

  private draw = (now: number) => {
    this.frame = 0;
    const canvas = this.canvas,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (this.disposed || !w || !h) return;
    if (this.rig !== this.session.rig) this.build();
    if (this.play) {
      this.invalidate();
      if (now - this.last < 1000 / (this.lean ? 24 : 45)) return;
      this.session.seek((this.session.time + Math.min(100, now - this.last) / 1000) % this.session.rig.duration);
      this.last = now;
      this.events.tick();
    }
    const s = Math.min(devicePixelRatio, this.lean ? 1 : 2, (this.lean ? 970 : 1680) / Math.max(w, h));
    if (canvas.width !== Math.round(w * s) || canvas.height !== Math.round(h * s)) {
      canvas.width = Math.round(w * s);
      canvas.height = Math.round(h * s);
    }
    const camera = this.camera,
      ratio = w / h;
    const half = this.span / (this.zoom * Math.min(ratio, 1));
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * ratio;
    camera.right = half * ratio;
    camera.near = 0.001;
    camera.far = this.span * 20;
    camera.position.setFromSphericalCoords(this.span * 8, Math.PI / 2 - this.pitch, this.yaw).add(this.anchor);
    camera.lookAt(this.anchor);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.meshes.forEach((m, i) => {
      atTime(this.rig!.parts[i], this.session.time, m.position, m.quaternion);
      if (this.pencil && this.helpers && !this.play) {
        gridUV(m.geometry, this.session.design, i);
        m.material = this.lattice;
      } else m.material = this.material;
    });
    if (this.drag?.pose) {
      const index = this.session.index,
        mesh = this.meshes[index];
      poseJoint(this.rig!.parts[index], this.drag.pose, this.session.design.unit, mesh.position, mesh.quaternion);
    }
    this.grid.visible = this.helpers && !this.play;
    this.outline(this.helpers && !this.play && !this.pencil);
    characterView().drawObject(canvas, this.world, camera, 'day');
  };

  dispose() {
    this.disposed = true;
    this.resize.disconnect();
    this.preview.dispose();
    cancelAnimationFrame(this.frame);
    this.clear();
    this.grid.dispose();
    this.material.dispose();
    this.lattice.dispose();
    for (const helper of [this.selected, this.pivot]) {
      helper.geometry.dispose();
      helper.material.dispose();
    }
  }
}
