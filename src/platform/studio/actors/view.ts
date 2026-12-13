import { h } from '../../ui/dom';
import { actorTarget, actorIdle } from '../../api/actors';
import { modelPortrait } from './model';
import { characterView, type ViewOptions } from '../../ui/characterview';
import { mapModel, type Stage } from '../stage';
import { branches, localTarget, type ActorSession } from './session';
type Point = { x: number; z: number };
type Marker = Point & { path: number[] };
type Pointer = Point & { id: number; yaw: number; center: Point; marker?: Marker; moved: boolean; pan: boolean };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** An isolated character portrait and a cached overhead map. Redraw the map
 * only if its camera, geometry or dimensions change. Ghost markers are 2D. */
export class ActorView {
  readonly canvas = h<'canvas'>('canvas.ac-view', { 'aria-label': 'Character preview', tabIndex: 0 });
  private readonly observer: ResizeObserver;
  private readonly layer = h<'canvas'>('canvas');
  private disposed = false;
  private frame = 0;
  private last = 0;
  private time = 0.28;
  private stage?: Stage;
  private portrait?: Awaited<ReturnType<typeof modelPortrait>>;
  showBody = false;
  get dimensions() {
    return this.portrait?.fit;
  }
  private dirtyMap = true;
  private gesture?: Pointer;
  private markers: Marker[] = [];
  private ghost?: Point;
  private span = 8;
  private center: Point;
  private route = false;
  private yaw = 0.32;
  private pinches = new Map<number, Point>();
  private pinch = 0;
  playing = false;
  pose = 'wave';
  light: ViewOptions['light'] = 'day';
  close = false;
  constructor(
    private s: ActorSession,
    private local: boolean,
    private lean: boolean,
    private cb: {
      choose: (path: number[]) => void;
      place: (v: Point & { y: number }, path?: number[]) => void;
      failed: () => void;
    },
  ) {
    this.center = { x: s.object.x, z: s.object.z };
    if (s.file) {
      this.pose = actorIdle(s.settings, s.file.animation) ?? '';
      void modelPortrait(s.file).then(
        (p) => {
          if (this.disposed) {
            p.dispose();
            return;
          }
          this.portrait = p;
          this.refresh();
        },
        () => {
          if (!this.disposed) this.cb.failed();
        },
      );
    }
    const c = this.canvas;
    this.observer = new ResizeObserver(() => this.refresh(true));
    this.observer.observe(c);
    c.onpointerdown = (e) => this.down(e);
    c.onpointermove = (e) => this.move(e);
    c.onpointerup = (e) => this.up(e);
    c.onpointercancel = (e) => this.up(e, true);
    c.onlostpointercapture = (e) => {
      if (this.pinches.has(e.pointerId)) this.up(e, true);
    };
    c.oncontextmenu = (e) => e.preventDefault();
    c.addEventListener(
      'wheel',
      (e) => {
        if (!this.route) return;
        e.preventDefault();
        this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 15 : 1), -150, 150) * 0.002));
      },
      { passive: false },
    );
  }
  show(map: boolean) {
    if (this.route !== map) {
      this.route = map;
      if (map && !this.local && !this.stage) {
        this.stage = mapModel({ ...this.s.project, scene: this.s.scene }, this.lean, () => this.refresh(true));
      }
      this.canvas.setAttribute('aria-label', map ? 'Character route map' : 'Character preview');
      this.fit();
    }
    this.refresh();
  }
  fit() {
    if (this.route) {
      const o = this.s.object,
        points = [o, ...this.destinations()];
      const xs = points.map((p) => p.x),
        zs = points.map((p) => p.z);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      this.center = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
      this.span = Math.max(7, Math.max(x1 - x0, z1 - z0) * 0.72 + 2);
    } else this.yaw = 0.32;
    this.refresh(true);
  }
  zoom(factor: number) {
    this.span = clamp(this.span / factor, 2, 88);
    this.refresh(true);
  }
  private get unit() {
    return Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / (2 * this.span);
  }
  private screen(p: Point) {
    return {
      x: this.canvas.clientWidth / 2 + (p.x - this.center.x) * this.unit,
      z: this.canvas.clientHeight / 2 + (p.z - this.center.z) * this.unit,
    };
  }
  private destinations(): Marker[] {
    const o = this.s.object;
    return branches(this.s.root).flatMap(({ node, path }) => (node.type === 'walk' ? [{ ...actorTarget(o, node), path }] : []));
  }
  private drawMap() {
    const c = this.canvas,
      w = c.clientWidth,
      h = c.clientHeight;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (this.stage) {
      const off = this.layer;
      if (this.dirtyMap || off.width !== c.width || off.height !== c.height) {
        off.width = c.width;
        off.height = c.height;
        const zoom = this.stage.frameTiles(this.center.x - 0.5, this.center.z - 0.5, h / (2 * this.unit), w / h);
        if (!this.stage.draw(off, 0, Math.PI / 2 - 0.000001, zoom, 'day', 0.3)) this.cb.failed();
        this.dirtyMap = false;
      }
      ctx.drawImage(off, 0, 0);
      ctx.fillStyle = '#11192c42';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    const ox = this.screen({ x: 0, z: 0 });
    const step = this.unit * (this.unit < 12 ? 4 : 1);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#d2ecff23';
    ctx.beginPath();
    for (let x = ox.x % step; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let z = ox.z % step; z < h; z += step) {
      ctx.moveTo(0, z);
      ctx.lineTo(w, z);
    }
    ctx.stroke();
    const home = this.screen(this.s.object);
    this.markers = this.destinations().map(({ path, ...pos }) => ({ path, ...this.screen(pos) }));
    const points = this.markers.map((m) =>
      this.ghost && this.gesture?.marker?.path.join('.') === m.path.join('.') ? { ...m, ...this.ghost } : m,
    );
    const selected = this.s.selected;
    if (selected && ('range' in selected || 'radius' in selected)) {
      const r = 'range' in selected ? selected.range : selected.radius * this.s.object.scale;
      ctx.fillStyle = '#63dcac2b';
      ctx.strokeStyle = '#85e9d3d9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(home.x, home.z, r * this.unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(home.x, home.z);
    for (const p of points) ctx.lineTo(p.x, p.z);
    if (points.length && branches(this.s.root).some((v) => v.node.type === 'home')) ctx.lineTo(home.x, home.z);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1b233b90';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#cfefec';
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
    const dot = (p: Point, text: string, fill: string, active = false) => {
      ctx.beginPath();
      ctx.arc(p.x, p.z, active ? 15 : 13, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#152335';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = '#17232e';
      ctx.font = 'bold 13px system-ui';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(text, p.x, p.z);
    };
    dot(home, 'H', '#ffc16f');
    for (const [i, p] of points.entries()) {
      const active = this.s.path.join('.') === p.path.join('.');
      dot(p, String(i + 1), active ? '#ffffff' : '#91f7d1', active);
    }
  }
  private draw = (now: number) => {
    this.frame = 0;
    const c = this.canvas;
    if (!c.isConnected || !c.clientWidth || !c.clientHeight) return;
    if (this.playing && !this.route) {
      this.refresh();
      if (now - this.last < (this.lean ? 62 : 32)) return;
      this.time += Math.min(0.12, (now - this.last) / 1000);
    }
    this.last = now;
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      this.lean ? 1 : 2,
      Math.sqrt((this.lean ? 48e4 : 18e5) / (c.clientWidth * c.clientHeight)),
    );
    const w = Math.round(c.clientWidth * dpr),
      h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    if (this.route) return this.drawMap();
    if (this.s.file && !this.portrait) return;
    const result = this.portrait
      ? this.portrait.draw(c, this.s, this.pose, this.yaw, this.light, this.time, this.close, this.showBody)
      : characterView().draw(c, this.s.look, [], {
          yaw: this.yaw,
          pose: this.pose,
          time: this.time,
          light: this.light,
          focus: this.close ? 'face' : 'body',
        });
    if (!result) {
      this.playing = false;
      this.cb.failed();
    }
  };
  refresh(map = false) {
    if (map) this.dirtyMap = true;
    if (!this.disposed && !this.frame) this.frame = requestAnimationFrame(this.draw);
  }
  private point(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, z: e.clientY - r.top };
  }
  private gap() {
    const [a, b] = this.pinches.values();
    return distance(a, b);
  }
  private down(e: PointerEvent) {
    const p = this.point(e);
    this.canvas.setPointerCapture(e.pointerId);
    this.pinches.set(e.pointerId, p);
    if (this.pinches.size > 1) {
      this.gesture = this.ghost = undefined;
      this.pinch = this.gap();
      this.refresh();
      return;
    }
    const marker = this.route ? this.markers.find((m) => distance(m, p) < 21) : undefined;
    this.gesture = { ...p, id: e.pointerId, yaw: this.yaw, center: this.center, marker, moved: false, pan: e.button !== 0 || e.shiftKey };
    if (marker) this.cb.choose(marker.path);
  }
  private move(e: PointerEvent) {
    if (!this.pinches.has(e.pointerId)) return;
    const p = this.point(e);
    this.pinches.set(e.pointerId, p);
    if (this.pinches.size > 1) {
      const g = this.gap();
      if (this.route && this.pinch > 8 && g > 8) this.zoom(g / this.pinch);
      this.pinch = g;
      return;
    }
    const d = this.gesture;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && distance(d, p) < 5) return;
    d.moved = true;
    if (!this.route) this.yaw = d.yaw + (p.x - d.x) * 0.011;
    else if (d.marker && !d.pan) this.ghost = p;
    else {
      d.pan = true;
      this.center = { x: d.center.x - (p.x - d.x) / this.unit, z: d.center.z - (p.z - d.z) / this.unit };
      this.dirtyMap = true;
    }
    this.refresh();
  }
  private up(e: PointerEvent, cancel = false) {
    this.pinches.delete(e.pointerId);
    const d = this.gesture;
    if (!d || d.id !== e.pointerId) return;
    this.ghost = this.gesture = undefined;
    this.refresh();
    if (cancel || !this.route || d.pan || (d.marker && !d.moved)) return;
    const point = this.point(e),
      o = this.s.object;
    const x = this.center.x + (point.x - this.canvas.clientWidth / 2) / this.unit,
      z = this.center.z + (point.z - this.canvas.clientHeight / 2) / this.unit;
    const ground = this.stage?.ground({ x, y: o.y + 3, z });
    this.cb.place(localTarget(o, { x, y: ground !== undefined && Number.isFinite(ground) ? ground : o.y, z }), d.marker?.path);
  }
  dispose() {
    this.disposed = true;
    this.observer.disconnect();
    this.pinches.clear();
    cancelAnimationFrame(this.frame);
    this.stage?.dispose();
    this.portrait?.dispose();
  }
}
