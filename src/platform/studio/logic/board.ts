import { Focus, Minus, Network, Plus, Unplug } from 'lucide';
import { hasBranch, isTrigger, unusedLogic, type LogicGraph, type LogicNode } from '../../api/logic';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { arrange, bounds, destination, height, inputY, outlet, outputLabel, place, ports, width, type Output, type Point } from './graph';
import { catalog, detail, groups } from './catalog';

type Interaction = {
  select: (id?: string) => void;
  move: (id: string, point: Point) => void;
  wire: (from?: Output, to?: string) => void;
  layout: () => void;
};
interface Gesture {
  pointer: number;
  origin: Point;
  offset: Point;
  node?: string;
  link?: Output;
  moved: boolean;
}
type Edge = { path: SVGPathElement; source: Output; to?: string };
const svg = 'http://www.w3.org/2000/svg';
const branch = (o: Output) => (o.port === 'otherwise' ? '#fc9d90' : '#7ed5ba');
const curve = (a: Point, b: Point) => {
  const dx = Math.max(42, Math.min(180, Math.abs(b[0] - a[0]) * 0.52));
  return `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`;
};
function translated([x, y]: Point) {
  return 'translate(' + x + 'px,' + y + 'px)';
}
function target(el: EventTarget | null) {
  if (!(el instanceof Element)) return {};
  return {
    id: el.closest<HTMLElement>('[data-node]')?.dataset.node,
    port: el.closest<HTMLElement>('[data-port]')?.dataset.port as Output['port'] | undefined,
  };
}

/** Only coordinates and adjacent paths change during a drag. No animation loop. */
export class Board {
  readonly surface = h<'div'>('div.lg-surface', { tabindex: 0, 'aria-label': 'Rule graph. Drag the background to pan or scroll to zoom.' });
  private world = h('div.lg-space');
  private lines = document.createElementNS(svg, 'svg');
  private cards = new Map<string, HTMLElement>();
  private get portrait() {
    return this.surface.clientWidth < 565 && this.surface.clientHeight > this.surface.clientWidth * 1.12;
  }
  private vertical = false;
  layout(g: LogicGraph, reset = false) {
    return place(g, reset, reset ? this.portrait : this.vertical);
  }
  after(p: Point, branch: boolean): Point {
    return this.vertical ? [p[0] + (branch ? 232 : 0), p[1] + 180] : [p[0] + 278, p[1] + (branch ? 180 : 0)];
  }
  private coords = new Map<string, Point>();
  private edges: Edge[] = [];
  private selected?: string;
  private zoom = 1;
  private xy: Point = [0, 0];
  private pending?: Output;
  private drag?: Gesture;
  private ghost?: Edge;
  private touches = new Map<number, Point>();
  private pinch?: { distance: number; center: Point };
  private readout = tool(Focus, 'Fit graph', () => this.fit());
  readonly actions = h(
    'div.lg-zoom',
    {},
    tool(Minus, 'Zoom out', () => this.scale(1 / 1.2)),
    this.readout,
    tool(Plus, 'Zoom in', () => this.scale(1.2)),
    h('i'),
    tool(Network, 'Arrange nodes', () => this.controls.layout(), 'Arrange'),
  );
  constructor(private controls: Interaction) {
    this.lines.classList.add('lg-wires');
    this.surface.append(this.world);
    this.surface.onpointerdown = (e) => this.down(e);
    this.surface.onpointermove = (e) => this.move(e);
    this.surface.onpointerup = (e) => this.end(e, false);
    this.surface.onpointercancel = (e) => this.end(e, true);
    this.surface.onlostpointercapture = (e) => {
      if (this.touches.has(e.pointerId)) this.end(e, true);
    };
    this.surface.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.drag || this.pinch) return;
        if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          this.xy = [this.xy[0] - (e.deltaX || e.deltaY), this.xy[1] - (e.deltaX ? e.deltaY : 0)];
          this.transform();
        } else this.scale(Math.exp(-Math.sign(e.deltaY) * Math.min(0.22, Math.abs(e.deltaY) * (e.ctrlKey ? 0.018 : 0.003))), this.local(e));
      },
      { passive: false },
    );
  }
  private local(e: MouseEvent): Point {
    const r = this.surface.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  get center(): Point {
    return this.toWorld([this.surface.clientWidth / 2, this.surface.clientHeight / 2]);
  }
  private toWorld([x, y]: Point): Point {
    return [(x - this.xy[0]) / this.zoom, (y - this.xy[1]) / this.zoom];
  }
  private transform() {
    this.world.style.transform = translated(this.xy) + ' scale(' + this.zoom + ')';
    const d = 22 * this.zoom * Math.max(1, Math.ceil(0.5 / this.zoom));
    this.surface.style.backgroundSize = d + 'px ' + d + 'px';
    this.surface.style.backgroundPosition = this.xy[0] + 'px ' + this.xy[1] + 'px';
    this.readout.replaceChildren(icon(Focus, 15), Math.round(this.zoom * 100) + '%');
  }
  private scale(factor: number, pt: Point = [this.surface.clientWidth / 2, this.surface.clientHeight / 2]) {
    const [x, y] = this.toWorld(pt);
    this.zoom = Math.max(0.02, Math.min(2, this.zoom * factor));
    this.xy = [pt[0] - x * this.zoom, pt[1] - y * this.zoom];
    this.transform();
  }
  fit(readable?: string) {
    const w = this.surface.clientWidth,
      h = this.surface.clientHeight;
    if (!w || !h) return;
    const b = bounds(this.coords);
    this.zoom = b.w ? Math.max(0.02, Math.min(1.12, (w - (this.vertical ? 25 : 66)) / b.w, (h - 128) / b.h)) : 1;
    if (readable && this.zoom < 0.62 && this.coords.has(readable)) return this.focus(readable);
    this.xy = [(w - b.w * this.zoom) / 2 - b.x * this.zoom, (h - b.h * this.zoom) / 2 - b.y * this.zoom - 8];
    this.transform();
  }
  focus(id: string) {
    const p = this.coords.get(id);
    if (!p) return;
    const w = this.surface.clientWidth,
      h = this.surface.clientHeight;
    if (
      this.zoom >= 0.75 &&
      this.xy[0] + p[0] * this.zoom > 24 &&
      this.xy[1] + p[1] * this.zoom > 50 &&
      this.xy[0] + (p[0] + width) * this.zoom < w - 24 &&
      this.xy[1] + (p[1] + 134) * this.zoom < h - 65
    )
      return;
    this.zoom = Math.max(0.85, this.zoom);
    this.xy = [w / 2 - (p[0] + width / 2) * this.zoom, h / 2 - (p[1] + 68) * this.zoom - 12];
    this.transform();
  }
  private edge(source: Output, to?: string) {
    const path = document.createElementNS(svg, 'path');
    path.setAttribute('stroke', branch(source));
    this.lines.append(path);
    return { path, source, to };
  }
  private trace({ path, source, to }: Edge, mouse?: Point) {
    const p = this.coords.get(source.id);
    const q = to && this.coords.get(to);
    if (!p || (!q && !mouse)) return;
    if (this.vertical) {
      const split = this.cards.get(source.id)?.classList.contains('branching');
      const ox = p[0] + width * (split ? (source.port === 'next' ? 0.25 : 0.75) : 0.5),
        oy = p[1] + 106;
      const [x, y] = q ? [q[0] + width / 2, q[1]] : mouse!;
      const dy = Math.max(42, Math.min(180, Math.abs(y - oy) * 0.52));
      path.setAttribute('d', `M${ox} ${oy} C${ox} ${oy + dy} ${x} ${y - dy} ${x} ${y}`);
    } else path.setAttribute('d', curve([p[0] + width, p[1] + outlet(source.port)], q ? [q[0], q[1] + inputY] : mouse!));
  }
  private position(id: string, p: Point) {
    this.coords.set(id, p);
    this.cards.get(id)!.style.transform = translated(p);
    for (const e of this.edges) if (e.source.id === id || e.to === id) this.trace(e);
  }
  select(id?: string, pending?: Output) {
    this.selected = id;
    this.pending = pending;
    for (const [key, card] of this.cards) {
      card.classList.toggle('chosen', id === key);
      for (const btn of card.querySelectorAll<HTMLElement>('[data-port]'))
        btn.classList.toggle('routing', key === pending?.id && btn.dataset.port === pending.port);
    }
    for (const edge of this.edges) edge.path.classList.toggle('lit', edge.source.id === id || edge.to === id);
    this.surface.classList.toggle('routing', !!pending);
  }
  private card(n: LogicNode, disconnected: boolean) {
    const m = catalog[n.type];
    const desc = detail(n);
    const box = h(
      'div.lg-card',
      { 'data-node': n.id, style: { height: (this.vertical ? 106 : height(n)) + 'px', transform: translated(this.coords.get(n.id)!) } },
      h<'button'>(
        'button.lg-select',
        {
          type: 'button',
          'aria-label': m.name + ' · ' + n.id,
          title: desc,
          onclick: (e: MouseEvent) => {
            if (!e.detail) this.activate(n.id);
          },
        },
        h(
          'span.lg-cap',
          {},
          icon(m.icon, 17),
          h('b', {}, m.name),
          disconnected ? h('span', { title: 'No event reaches this node' }, icon(Unplug, 14)) : null,
        ),
        h('span.lg-summary', {}, desc),
      ),
    );
    box.style.setProperty('--lg-shade', groups[m.category]);
    if (!isTrigger(n)) box.append(h('i.lg-in'));
    for (const port of ports(n)) {
      const source = { id: n.id, port };
      const label = outputLabel(n, port),
        dest = destination(n, port);
      if (dest) this.edges.push(this.edge(source, dest));
      const btn = h(
        'button.lg-port',
        {
          type: 'button',
          'data-port': port,
          'aria-label': 'Connect ' + n.id + ' · ' + label,
          title: dest ? 'Change link to ' + dest : 'Choose a destination',
          style: { top: outlet(port) - 14 + 'px' },
          onclick: (e: MouseEvent) => {
            if (!e.detail) this.controls.wire(source);
          },
        },
        h('span', {}, label),
        h('i'),
      );
      btn.classList.toggle('linked', !!dest);
      box.append(btn);
    }
    box.classList.toggle('branching', hasBranch(n));
    return box;
  }
  show(g: LogicGraph, selected?: string, pending?: Output) {
    this.cancel();
    this.lines.replaceChildren();
    this.edges = [];
    this.cards.clear();
    this.coords = arrange(g, false, this.portrait);
    let directions = 0;
    for (const n of g.nodes) {
      const a = this.coords.get(n.id)!;
      for (const port of ports(n)) {
        const b = this.coords.get(destination(n, port) ?? '');
        if (b) directions += Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0]) ? 1 : -1;
      }
    }
    this.vertical = directions === 0 ? this.portrait : directions > 0;
    this.surface.classList.toggle('vertical', this.vertical);
    const unused = new Set(unusedLogic(g));
    for (const n of g.nodes) this.cards.set(n.id, this.card(n, unused.has(n.id)));
    this.world.replaceChildren(this.lines, ...this.cards.values());
    for (const e of this.edges) this.trace(e);
    this.select(selected, pending);
    this.transform();
  }
  private activate(id?: string) {
    if (this.pending) this.controls.wire(id ? this.pending : undefined, id);
    else this.controls.select(id);
  }
  private touchPair() {
    const [a, b] = [...this.touches.values()];
    return { distance: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point };
  }
  private down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 1) return;
    const origin = this.local(e);
    this.touches.set(e.pointerId, origin);
    this.surface.setPointerCapture(e.pointerId);
    if (this.touches.size >= 2) {
      this.cancel();
      this.pinch = this.touchPair();
      return;
    }
    const { id, port } = e.button === 0 ? target(e.target) : {};
    const link = id && port ? { id, port } : undefined;
    this.drag = { pointer: e.pointerId, origin, node: id, link, moved: false, offset: id ? this.coords.get(id)! : this.xy };
    this.surface.focus({ preventScroll: true });
  }
  private move(e: PointerEvent) {
    if (!this.touches.has(e.pointerId)) return;
    const pt = this.local(e);
    this.touches.set(e.pointerId, pt);
    if (this.pinch && this.touches.size >= 2) {
      const next = this.touchPair();
      this.xy = [this.xy[0] + next.center[0] - this.pinch.center[0], this.xy[1] + next.center[1] - this.pinch.center[1]];
      this.scale(next.distance / this.pinch.distance, next.center);
      this.pinch = next;
      return;
    }
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = pt[0] - d.origin[0],
      dy = pt[1] - d.origin[1];
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    if (d.link) {
      if (!this.ghost) {
        this.ghost = this.edge(d.link);
        this.ghost.path.classList.add('ghost');
      }
      this.trace(this.ghost, this.toWorld(pt));
      const hover = target(document.elementFromPoint(e.clientX, e.clientY)).id;
      for (const [id, box] of this.cards) box.classList.toggle('drop', id === hover && id !== d.node);
    } else if (d.node) {
      if (this.selected !== d.node) this.select(d.node);
      const snap = (x: number) => Math.max(-50000, Math.min(50000, Math.round(x / 8) * 8));
      this.position(d.node, [snap(d.offset[0] + dx / this.zoom), snap(d.offset[1] + dy / this.zoom)]);
    } else {
      this.surface.classList.add('panning');
      this.xy = [d.offset[0] + dx, d.offset[1] + dy];
      this.transform();
    }
  }
  private cancel() {
    if (this.drag?.node && this.drag.moved) this.position(this.drag.node, this.drag.offset);
    this.ghost?.path.remove();
    this.ghost = undefined;
    this.drag = undefined;
    this.surface.classList.remove('panning');
    for (const box of this.cards.values()) box.classList.remove('drop');
  }
  private end(e: PointerEvent, cancel: boolean) {
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = undefined;
    const d = this.drag;
    if (d?.pointer !== e.pointerId) return;
    if (cancel) {
      this.cancel();
      return;
    }
    this.drag = undefined;
    this.cancel();
    if (d.link) {
      const id = d.moved ? target(document.elementFromPoint(e.clientX, e.clientY)).id : undefined;
      this.controls.wire(d.link, id);
    } else if (!d.moved) this.activate(d.node);
    else if (d.node) this.controls.move(d.node, this.coords.get(d.node)!);
  }
}
