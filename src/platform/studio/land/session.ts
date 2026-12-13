import {
  checkSpawn,
  copyGround,
  generateGround,
  groundAt,
  groundChanges,
  landscapeGround,
  paintGround,
  type Ground,
} from '../../art/landscape/plan';
import {
  indexOfCell,
  readBrush,
  readLandscape,
  type Brush,
  type BrushKind,
  type Cell,
  type Landscape,
  type Surface,
} from '../../art/landscape/settings';
import type { LandTheme } from '../../art/landscape/paint';
import { siteAt, sitesFor, readSites, type SiteKind, type Site } from '../../art/landscape/sites';
import type { Project } from '../project';
import { changeWorld } from '../world';

type Snapshot = { theme: LandTheme; settings: Landscape; ground: Ground };
interface Stroke {
  before: Snapshot;
  seen: Set<number>;
  prev: Cell;
  brush: Brush;
}
export type Tool = BrushKind | 'spawn' | 'pan' | 'site' | 'sample';

/** The current grid is mutable during a stroke. History entries own a frozen copy.
 * A complete grid uses 28 KB, and we only encode changes for export or preview. */
export class LandSession {
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private stroke?: Stroke;
  private base: Ground;
  settings: Landscape;
  ground: Ground;
  theme: LandTheme;
  follow = true;
  tool: Tool = 'raise';
  radius = 3;
  amount = 1;
  level = 70;
  square = false;
  material: Surface = 'trail';
  siteKind: SiteKind = 'cabin';
  siteId?: string;
  placement: 'add' | 'select' | 'move' | 'copy' = 'select';
  get sites() {
    return sitesFor(this.settings);
  }
  get current() {
    return this.sites.find((item) => item.id === this.siteId);
  }
  chooseSite(id?: string) {
    this.siteId = id;
    this.placement = id ? 'select' : 'add';
    if (this.current) this.siteKind = this.current.kind;
  }
  updateSite(patch: Partial<Site> | null) {
    const current = this.current;
    if (!current) return;
    const sites = this.sites.flatMap((item) => (item.id !== current.id ? [item] : patch ? [{ ...item, ...patch }] : []));
    this.configure({ sites: readSites(sites) });
    this.chooseSite(patch ? (patch.id ?? current.id) : undefined);
  }
  target(cell: Cell): Site {
    const current = this.current;
    if (current && this.placement === 'move') return { ...current, ...cell };
    const sites = this.sites;
    const prototype = this.placement === 'copy' ? current : undefined;
    const kind = prototype?.kind ?? this.siteKind;
    let id: string = kind,
      n = 1;
    while (sites.some((o) => o.id === id)) id = kind + '-' + ++n;
    return { ...prototype, kind, ...cell, id };
  }
  private place(cell: Cell) {
    const other = siteAt(this.sites, cell);
    if (other && this.placement !== 'move' && this.placement !== 'copy') {
      this.chooseSite(other.id);
      return;
    }
    if (this.placement === 'select' && this.current) {
      this.chooseSite();
      return;
    }
    const added = this.target(cell);
    const sites = this.sites.filter((item) => item.id !== added.id);
    this.configure({ sites: readSites([...sites, added]) });
    this.chooseSite(added.id);
  }
  constructor(readonly project: Project) {
    if (project.template !== 'world') throw Error('Open the world template first.');
    const s = readLandscape(project.landscape);
    this.settings = { ...s, changes: undefined };
    this.theme = project.theme;
    this.ground = landscapeGround(s);
    this.base = generateGround(s);
  }
  get canUndo() {
    return !!this.past.length;
  }
  get canRedo() {
    return !!this.future.length;
  }
  get brushing() {
    return !!this.stroke;
  }
  private snapshot(): Snapshot {
    return { ground: copyGround(this.ground), theme: this.theme, settings: this.settings };
  }
  private remember(before: Snapshot) {
    this.past.push(before);
    if (this.past.length > 48) this.past.shift();
    this.future.length = 0;
  }
  history(redo = false) {
    if (this.stroke) return;
    const state = (redo ? this.future : this.past).pop();
    if (!state) return;
    (redo ? this.past : this.future).push(this.snapshot());
    this.settings = state.settings;
    this.theme = state.theme;
    this.ground = state.ground;
    this.base = generateGround(state.settings);
    this.chooseSite(this.current?.id);
  }
  configure(data: Partial<Omit<Landscape, 'changes'>>, theme = this.theme) {
    if (this.stroke) return;
    const next = readLandscape({ ...this.settings, ...data });
    if (this.theme === theme && JSON.stringify(next) === JSON.stringify(this.settings)) return;
    this.remember(this.snapshot());
    if (
      this.settings.preset !== next.preset ||
      this.settings.seed !== next.seed ||
      JSON.stringify(this.settings.sites) !== JSON.stringify(next.sites)
    ) {
      // Retain sculpted paths and pads when regenerating the rest of the land.
      const changes = groundChanges(this.ground, this.base);
      this.base = generateGround(next);
      this.ground = changes.length ? landscapeGround({ ...next, changes }) : copyGround(this.base);
    }
    this.settings = next;
    this.theme = theme;
    if (this.siteId && !this.current) this.chooseSite();
  }
  reset() {
    if (this.stroke) return;
    this.remember(this.snapshot());
    this.ground = copyGround(this.base);
  }
  sample(cell: Cell) {
    const sample = groundAt(this.ground, cell.x, cell.z);
    this.level = sample.y;
    this.material = sample.material;
  }
  brush(start: Cell) {
    const tool = this.tool;
    if (tool === 'pan' || tool === 'spawn' || tool === 'site' || tool === 'sample') return;
    return readBrush({
      tool,
      ...start,
      radius: this.radius,
      shape: this.square ? 'square' : 'circle',
      ...(tool === 'raise' || tool === 'lower' ? { amount: this.amount } : {}),
      ...(tool === 'level' ? { height: this.level } : {}),
      ...(tool === 'paint' ? { material: this.material } : {}),
    });
  }
  begin(cell: Cell) {
    if (this.stroke) return;
    if (this.tool === 'site') return this.place(cell);
    if (this.tool === 'sample') return this.sample(cell);
    if (this.tool === 'spawn') {
      checkSpawn(this.ground, cell);
      this.configure({ spawn: { ...cell, yaw: this.settings.spawn.yaw } });
      return;
    }
    const brush = this.brush(cell);
    if (!brush) return;
    this.stroke = { before: this.snapshot(), seen: new Set(), prev: cell, brush };
    this.move(cell);
  }
  move(cell: Cell) {
    const s = this.stroke;
    if (!s || (s.seen.has(indexOfCell(cell.x, cell.z)) && s.prev.x === cell.x && s.prev.z === cell.z)) return;
    paintGround(this.ground, this.base, { ...s.brush, ...s.prev, to: cell }, s.seen, s.before.ground.heights);
    s.prev = cell;
  }
  end(cancel = false) {
    const s = this.stroke;
    if (!s) return;
    this.stroke = undefined;
    if (cancel) this.ground = s.before.ground;
    else {
      const prev = s.before.ground,
        g = this.ground;
      for (const i of s.seen)
        if (prev.heights[i] !== g.heights[i] || prev.materials[i] !== g.materials[i] || prev.plants[i] !== g.plants[i]) {
          this.remember(s.before);
          break;
        }
    }
  }
  changes() {
    return groundChanges(this.ground, this.base);
  }
  result(): Project {
    return changeWorld(this.project, {
      ...this.settings,
      backdrop: this.settings.backdrop ?? 'open',
      sites: this.settings.sites ?? null,
      theme: this.theme,
      changes: this.changes(),
      follow: this.follow,
    });
  }
  get changed() {
    const l = this.project.landscape;
    if (!l) return true;
    const { changes, ...rest } = l;
    return (
      this.theme !== this.project.theme ||
      JSON.stringify(rest) !== JSON.stringify(this.settings) ||
      JSON.stringify(changes ?? []) !== JSON.stringify(this.changes())
    );
  }
}
