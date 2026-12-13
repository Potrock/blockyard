import { landscapeGrove } from '../../art/landscape/grove';
import { landscapePixels } from '../../art/landscape/map';
import { landscapeColors } from '../../art/landscape/paint';
import { dimensions, readSites, siteAt, siteNames, type Site } from '../../art/landscape/sites';
import { brushCells, groundAt } from '../../art/landscape/plan';
import { inside, landRadius as R, landSide as side, pointOfCell, surfaces, type Cell } from '../../art/landscape/settings';
import { h } from '../../ui/dom';
import { mapModel, type Stage } from '../stage';
import type { LandSession } from './session';

type Point = [x: number, y: number];
type Drag = { type: 'pan' | 'stroke' | 'rotate' | 'tap'; id: number; start: Point; ox: number; oy: number; theta: number; pitch: number };
const angle = (a: number) => Math.max(0.16, Math.min(1.54, a));

/** The brush surface is a cached 2D map. A separate 3D view is built on demand.
 * No frame work unless the map, camera, cursor or viewport actually changes. */
export class LandView {
  readonly root = h('div.tr-view');
  readonly map = h<'canvas'>('canvas.tr-map', { tabindex: 0, 'aria-label': 'Terrain brush canvas' });
  readonly preview = h<'canvas'>('canvas.tr-model', { tabindex: 0, hidden: true, 'aria-label': 'Orbit 3D terrain' });
  private raster = h<'canvas'>('canvas');
  private ro = new ResizeObserver(() => this.request());
  private dirty = true;
  private cursor?: Cell;
  private drag?: Drag;
  private stage?: Stage;
  private offset: Point = [0, 0];
  private yaw = -0.46;
  private pitch = 0.82;
  private scale = 1;
  private depth = 1;
  private frame = 0;
  private touches = new Map<number, Point>();
  private pinch?: number;
  private closed = false;
  plants = true;
  grid = true;
  sample: Cell;
  pinned = false;
  constructor(
    private s: LandSession,
    private lean: boolean,
    private feedback: (text: string) => void,
    private coords: (text: string) => void,
    private changed: () => void,
    private zoomed: (zoom: number) => void,
  ) {
    this.sample = { x: s.settings.spawn.x, z: s.settings.spawn.z };
    this.root.append(this.map, this.preview);
    this.ro.observe(this.root);
    for (const canvas of [this.map, this.preview]) {
      canvas.onpointerdown = (e) => this.begin(e);
      canvas.onpointermove = (e) => this.move(e);
      canvas.onpointerup = (e) => this.end(e);
      canvas.onpointercancel = (e) => this.end(e, true);
      canvas.onlostpointercapture = (e) => {
        if (this.touches.has(e.pointerId)) this.end(e, true);
      };
      canvas.onpointerleave = () => {
        if (!this.drag) {
          this.cursor = undefined;
          this.request();
        }
      };
      canvas.oncontextmenu = (e) => e.preventDefault();
      // A tap can open an inspector beneath the finger. Consume the synthetic
      // mouse click so the same touch cannot dismiss it or trigger a control.
      canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const [x, y] = this.local(e);
          this.zoom(Math.exp(-Math.sign(e.deltaY) * Math.min(0.24, Math.abs(e.deltaY) * (e.ctrlKey ? 0.016 : 0.003))), x, y);
        },
        { passive: false },
      );
    }
  }
  get orbit() {
    return !this.preview.hidden;
  }
  setMode(orbit: boolean) {
    if (this.drag) return false;
    if (orbit && !this.stage) {
      try {
        const p = this.s.result();
        if (!this.plants) p.landscape = { ...p.landscape!, foliage: 0 };
        this.stage = mapModel(p, this.lean, () => this.request());
      } catch (e) {
        this.feedback((e as Error).message);
        return false;
      }
    }
    this.preview.hidden = !orbit;
    this.map.hidden = orbit;
    this.zoomed(orbit ? this.depth : this.scale);
    this.request();
    return true;
  }
  refresh() {
    this.dirty = true;
    if (this.stage) {
      this.stage.dispose();
      this.stage = undefined;
    }
    if (this.orbit && !this.setMode(true)) {
      this.preview.hidden = true;
      this.map.hidden = false;
    }
    this.request();
  }
  center() {
    if (this.orbit) {
      this.yaw = -0.46;
      this.pitch = 0.82;
      this.depth = 1;
    } else {
      this.scale = 1;
      this.offset = [0, 0];
    }
    this.zoomed(1);
    this.request();
  }
  focus({ x, z }: Cell) {
    if (this.orbit) this.setMode(false);
    this.scale = Math.max(2, this.scale);
    const { pixel } = this.metrics();
    this.offset = [-x * pixel, -z * pixel];
    this.bound();
    this.zoomed(this.scale);
    this.request();
  }
  zoom(factor: number, x = this.root.clientWidth / 2, y = this.root.clientHeight / 2) {
    if (this.orbit) {
      this.depth = Math.max(0.7, Math.min(9, this.depth * factor));
      this.zoomed(this.depth);
    } else {
      const k = Math.max(0.85, Math.min(12, this.scale * factor));
      const rx = x - this.root.clientWidth / 2,
        ry = y - this.root.clientHeight / 2;
      this.offset = [rx - ((rx - this.offset[0]) * k) / this.scale, ry - ((ry - this.offset[1]) * k) / this.scale];
      this.scale = k;
      this.zoomed(k);
      this.bound();
    }
    this.request();
  }
  private metrics() {
    const w = this.root.clientWidth,
      h = this.root.clientHeight;
    const size = Math.min(w - 26, h - 28) * this.scale;
    return { w, h, size, pixel: size / side, left: (w - size) / 2 + this.offset[0], top: (h - size) / 2 + this.offset[1] };
  }
  private bound() {
    const { size } = this.metrics();
    const limit = Math.max(0, size / 2 - 32);
    this.offset = this.offset.map((v) => Math.min(limit, Math.max(-limit, v))) as Point;
  }
  private local(e: MouseEvent): Point {
    const b = this.root.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  private pick([u, v]: Point) {
    const { left, top, pixel } = this.metrics();
    const x = Math.floor((u - left) / pixel) - R,
      z = Math.floor((v - top) / pixel) - R;
    if (inside(x, z)) return { x, z };
  }
  private distance() {
    const [a, b] = [...this.touches.values()];
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  private begin(e: PointerEvent) {
    const el = e.currentTarget as HTMLCanvasElement;
    this.touches.set(e.pointerId, this.local(e));
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    if (this.touches.size >= 2) {
      this.pinch = this.distance();
      if (this.drag?.type === 'stroke') {
        this.s.end(true);
        this.dirty = true;
      }
      this.drag = undefined;
      this.request();
      return;
    }
    const point = this.local(e);
    const cell = this.pick(point);
    const tap = ['site', 'spawn', 'sample'].includes(this.s.tool);
    const type = this.orbit ? 'rotate' : !cell || e.button !== 0 || e.shiftKey || this.s.tool === 'pan' ? 'pan' : tap ? 'tap' : 'stroke';
    this.drag = { type, id: e.pointerId, start: point, ox: this.offset[0], oy: this.offset[1], theta: this.yaw, pitch: this.pitch };
    if ((type === 'stroke' || type === 'tap') && cell) {
      this.cursor = cell;
      if (e.altKey) {
        this.pin(cell);
        this.s.sample(cell);
        this.drag = undefined;
        this.changed();
        return;
      }
      try {
        if (type === 'stroke') {
          this.s.begin(cell);
          this.dirty = true;
        }
      } catch (err) {
        this.drag = undefined;
        this.feedback((err as Error).message);
      }
    }
    this.request();
  }
  private move(e: PointerEvent) {
    const point = this.local(e);
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, point);
    if (this.pinch && this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()];
      const d = this.distance();
      this.zoom(d / this.pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      this.pinch = d;
      return;
    }
    const d = this.drag;
    if (!this.orbit) {
      const cell = this.pick(point);
      if (d?.type === 'stroke' && cell && d.id === e.pointerId && this.s.brushing) {
        this.s.move(cell);
        this.dirty = true;
      }
      this.cursor = cell;
    }
    if (d && d.id === e.pointerId) {
      const dx = point[0] - d.start[0],
        dy = point[1] - d.start[1];
      if (d.type === 'pan') {
        this.offset = [d.ox + dx, d.oy + dy];
        this.bound();
      }
      if (d.type === 'rotate') {
        this.yaw = d.theta + dx * 0.008;
        this.pitch = angle(d.pitch + dy * 0.006);
      }
    }
    this.request();
  }
  private end(e: PointerEvent, cancel = false) {
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = undefined;
    if (this.drag?.id !== e.pointerId) return;
    if (this.drag.type === 'tap' && !cancel) {
      const cell = this.pick(this.local(e));
      if (cell) {
        try {
          this.s.begin(cell);
          if (this.s.tool === 'sample') this.pin(cell);
          else if (this.s.tool === 'site' && this.s.current) this.pin(this.s.current);
          else if (!this.pinned) this.sample = cell;
          this.dirty = true;
          this.changed();
        } catch (err) {
          this.feedback((err as Error).message);
        }
      }
    }
    if (this.drag.type === 'stroke') {
      if (!this.pinned && this.cursor && !cancel) this.sample = this.cursor;
      this.s.end(cancel);
      this.dirty = true;
      this.changed();
    }
    this.drag = undefined;
    this.request();
  }
  pin({ x, z }: Cell) {
    this.sample = { x, z };
    this.pinned = true;
    this.request();
  }
  private outline(ctx: CanvasRenderingContext2D, site: Site, x: number, z: number, pixel: number, selected: boolean, invalid = false) {
    const { rx, rz } = dimensions(site);
    const w = pixel * (rx * 2 + 1),
      d = pixel * (rz * 2 + 1);
    ctx.save();
    ctx.translate(x, z);
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeStyle = invalid ? '#ff6868' : selected ? '#e8fff7' : '#ffffffac';
    ctx.shadowColor = '#0c2436df';
    ctx.shadowBlur = 4;
    ctx.fillStyle = invalid ? '#ff434369' : selected ? '#68fbd12b' : '#22233829';
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeRect(-w / 2, -d / 2, w, d);
    if (selected) {
      ctx.fillStyle = invalid ? '#ff6868' : '#dbfff6';
      ctx.rotate((-(site.yaw ?? 0) * Math.PI) / 180);
      ctx.translate(0, site.yaw === 90 || site.yaw === 270 ? w / 2 : d / 2);
      ctx.beginPath();
      ctx.moveTo(-5, 1);
      ctx.lineTo(5, 1);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  request() {
    if (!this.closed && !this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }
  private renderMap() {
    const s = this.s;
    const grove = this.plants ? landscapeGrove(s.settings, s.ground) : undefined;
    const { width, data } = landscapePixels(s.ground, landscapeColors(s.settings.preset, s.theme), {
      scale: this.lean ? 4 : 6,
      grid: this.grid,
      grove,
    });
    if (this.raster.width !== width) this.raster.width = this.raster.height = width;
    this.raster.getContext('2d')!.putImageData(new ImageData(data, width, width), 0, 0);
    this.dirty = false;
  }
  private draw() {
    this.frame = 0;
    const s = this.s;
    const { w, h, size, pixel, left, top } = this.metrics();
    if (w < 50 || h < 50 || this.closed) return;
    const canvas = this.orbit ? this.preview : this.map;
    const scale = Math.min(devicePixelRatio, this.lean ? 1 : 2, (this.lean ? 1024 : 1800) / Math.max(w, h));
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (this.orbit && this.stage) {
      const t = s.settings.time,
        light = t < 0.2 || t > 0.81 ? 'cool' : t < 0.325 || t > 0.65 ? 'dusk' : 'day';
      this.root.dataset.light = light;
      this.stage.draw(canvas, this.yaw, this.pitch, this.depth * 1.18, light, 0.25);
      this.coords('Drag to orbit · Scroll or pinch to zoom');
      return;
    }
    this.root.dataset.light = '';
    if (this.dirty) this.renderMap();
    const ctx = this.map.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.shadowColor = '#0006';
    ctx.shadowBlur = 22;
    ctx.drawImage(this.raster, left, top, size, size);
    ctx.restore();
    ctx.strokeStyle = '#ffffff5c';
    ctx.lineWidth = 1;
    ctx.strokeRect(left - 0.5, top - 0.5, size + 1, size + 1);
    const u = (x: number) => left + (x + R + 0.5) * pixel,
      v = (z: number) => top + (z + R + 0.5) * pixel;
    const pt = this.cursor;
    const sites = s.sites;
    const hovered = pt && siteAt(sites, pt);
    if (s.tool === 'site') {
      for (const item of sites) this.outline(ctx, item, u(item.x), v(item.z), pixel, item.id === s.siteId || item === hovered);
      if (pt && (s.placement === 'copy' || s.placement === 'move' || (!s.current && !hovered))) {
        const target = s.target(pt);
        let blocked = false;
        try {
          readSites([...sites.filter((site) => site.id !== target.id), target]);
        } catch {
          blocked = true;
        }
        this.outline(ctx, target, u(pt.x), v(pt.z), pixel, true, blocked);
      }
    }
    if (pt) {
      const brush = s.brush(pt);
      if (brush) {
        ctx.fillStyle = s.tool === 'water' ? '#26caff87' : '#ffffff4d';
        ctx.beginPath();
        for (const i of brushCells(brush)) {
          const c = pointOfCell(i);
          ctx.rect(u(c.x) - pixel / 2, v(c.z) - pixel / 2, pixel, pixel);
        }
        ctx.fill();
        ctx.beginPath();
        const r = (s.radius + 0.5) * pixel;
        if (s.square) ctx.rect(u(pt.x) - r, v(pt.z) - r, r * 2, r * 2);
        else ctx.arc(u(pt.x), v(pt.z), r, 0, Math.PI * 2);
        ctx.strokeStyle = '#22293eaa';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    for (const o of s.project.scene) {
      ctx.save();
      ctx.translate(u(o.x - 0.5), v(o.z - 0.5));
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffbf4f';
      ctx.strokeStyle = '#2a2334';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }
    const { x, z, yaw } = s.settings.spawn;
    ctx.save();
    ctx.translate(u(x), v(z));
    ctx.rotate((-yaw * Math.PI) / 180);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, 2 * Math.PI);
    ctx.shadowColor = '#1715299e';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#17223b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fillStyle = '#8bffe1';
    ctx.fill();
    ctx.restore();
    if (this.pinned && s.tool !== 'site') {
      ctx.save();
      ctx.translate(u(this.sample.x), v(this.sample.z));
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(6, pixel * 0.5), 0, 2 * Math.PI);
      ctx.strokeStyle = '#182b44';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#fff4ae';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    const focus = pt ?? this.sample;
    const p = groundAt(s.ground, focus.x, focus.z);
    this.coords(
      'X ' +
        p.x +
        '   Z ' +
        p.z +
        '   Y ' +
        p.y +
        '   ·   ' +
        (hovered ? siteNames[hovered.kind] : surfaces[p.material] + (p.water ? ' · ' + p.water + ' deep' : '')),
    );
  }
  close() {
    this.closed = true;
    this.ro.disconnect();
    cancelAnimationFrame(this.frame);
    this.stage?.dispose();
  }
}
