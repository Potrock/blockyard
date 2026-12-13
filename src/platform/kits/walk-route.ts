import type { Entity, Vec3, WorldApi } from '@platform';

type Surface = Pick<WorldApi, 'fits'>;
type Body = { width: number; height: number };
type Step = { pos: Vec3; g: number; f: number; from?: Step };
export type RouteState = 'moving' | 'arrived' | 'blocked';
const dirs = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const center = (n: number) => Math.floor(n) + 0.5;
const foot = (n: number) => Math.round(n * 2) * 0.5;
const cellKey = (p: Vec3) => (p.x * 4096 + p.z) * 1024 + p.y * 2;
const cost = (a: Vec3, b: Vec3) => {
  const x = Math.abs(a.x - b.x),
    z = Math.abs(a.z - b.z);
  return Math.max(x, z) + Math.min(x, z) * 0.414 + Math.abs(a.y - b.y) * 0.25;
};

/** A small, incremental path query over currently loaded ground. The same public
 * fit test as the player covers terrain, slabs and moving solid scene props.
 * No volume scan, background work or listeners are needed for idle actors. */
export class WalkRoute {
  private queue: Step[] = [];
  private known = new Map<number, number>();
  private fits = new Map<number, boolean>();
  private readonly goal: Vec3;
  private opened = 0;
  private result: Vec3[] | null | undefined;
  constructor(
    private readonly world: Surface,
    from: Vec3,
    to: Vec3,
    private readonly limit = 480,
    private readonly body?: Body,
  ) {
    this.goal = { x: center(to.x), y: foot(to.y), z: center(to.z) };
    const start = { x: center(from.x), y: foot(from.y), z: center(from.z) };
    if (!(start.y > 0 && this.goal.y > 0 && distance(start, this.goal) <= 96 && Math.abs(start.y - this.goal.y) <= 24)) {
      this.result = null;
      return;
    }
    this.add(start, 0);
  }
  get visited() {
    return this.opened;
  }
  private room(p: Vec3) {
    const key = cellKey(p);
    const before = this.fits.get(key);
    if (before !== undefined) return before;
    const ok = p.y >= 0 && p.y < 256 && this.world.fits(p, this.body);
    this.fits.set(key, ok);
    return ok;
  }
  private stand(a: Vec3, dx: number, dz: number) {
    const p = { x: a.x + dx, y: a.y, z: a.z + dz };
    if (this.room(p)) {
      // Walk down at most a block and a half, never over an unsupported edge.
      for (let n = 0; n <= 3; n++) {
        p.y -= 0.5;
        if (p.y < 0) return;
        if (!this.room(p)) {
          p.y += 0.5;
          return p;
        }
      }
    } else {
      // Step on a slab or jump one block. Check headroom at takeoff too.
      p.y += 0.5;
      if (!this.room(p)) {
        p.y += 0.5;
        if (!this.room(p)) return;
      }
      if (this.room({ x: a.x, y: p.y, z: a.z })) return p;
    }
  }
  private add(pos: Vec3, g: number, from?: Step) {
    const key = cellKey(pos);
    if (g > 140 || (this.known.get(key) ?? Infinity) <= g) return;
    this.known.set(key, g);
    const step = { pos, from, g, f: g + cost(pos, this.goal) * 1.03 };
    let k = this.queue.length;
    while (k) {
      const i = (k - 1) >> 1;
      if (this.queue[i].f <= step.f) break;
      this.queue[k] = this.queue[i];
      k = i;
    }
    this.queue[k] = step;
  }
  private take() {
    const q = this.queue,
      top = q[0],
      last = q.pop()!;
    if (q.length) {
      let k = 0;
      while (k * 2 + 1 < q.length) {
        let i = k * 2 + 1;
        if (i + 1 < q.length && q[i + 1].f < q[i].f) i++;
        if (q[i].f >= last.f) break;
        q[k] = q[i];
        k = i;
      }
      q[k] = last;
    }
    return top;
  }
  /** Undefined means more work remains. Null means there is no route in budget. */
  advance(cells = 16): Vec3[] | null | undefined {
    if (this.result !== undefined) return this.result;
    for (let k = 0; k < cells && this.opened < this.limit && this.queue.length; k++) {
      const at = this.take(),
        a = at.pos;
      if ((this.known.get(cellKey(a)) ?? Infinity) < at.g) continue;
      this.opened++;
      if (a.x === this.goal.x && a.z === this.goal.z && Math.abs(a.y - this.goal.y) <= 1.5) {
        const path: Vec3[] = [];
        for (let n: Step = at; n.from; n = n.from) path.push(n.pos);
        return (this.result = path.reverse());
      }
      const sides = dirs.map(([dx, dz]) => this.stand(a, dx, dz));
      for (const [i, side] of sides.entries()) {
        if (!side) continue;
        const dy = side.y - a.y;
        this.add(side, at.g + 1 + Math.abs(dy) * 0.5 + (dy > 0.55 ? 0.9 : 0), at);
        const other = sides[(i + 1) % 4];
        // A diagonal needs both cardinal neighbors, with no corner jump.
        if (dy || !other || other.y !== a.y) continue;
        const diagonal = this.stand(a, dirs[i][0] + dirs[(i + 1) % 4][0], dirs[i][1] + dirs[(i + 1) % 4][1]);
        if (diagonal && diagonal.y === a.y) this.add(diagonal, at.g + Math.SQRT2, at);
      }
    }
    if (this.opened >= this.limit || !this.queue.length) return (this.result = null);
  }
}

/** Replan on obstruction. Remember an unreachable goal briefly, so a boxed-in
 * character spends most ticks waiting instead of restarting A* at full rate. */
export class ActorMotor {
  private goal?: Vec3;
  private query?: WalkRoute;
  private path?: Vec3[];
  private step = 0;
  private best = Infinity;
  private progress = 0;
  private cooldown = 0;
  private attempts = 0;
  constructor(
    private readonly world: Surface,
    private readonly npc: Entity,
    private readonly body?: Body,
  ) {}
  stop() {
    this.npc.stop();
    this.goal = undefined;
    this.path = undefined;
    this.query = undefined;
    this.cooldown = 0;
    this.attempts = 0;
  }
  private restart(now: number) {
    this.npc.stop();
    this.query = new WalkRoute(this.world, this.npc.position, this.goal!, 480, this.body);
    this.path = undefined;
    this.step = 0;
    this.best = Infinity;
    this.progress = now;
  }
  private fail(now: number): RouteState {
    this.npc.stop();
    this.path = undefined;
    this.query = undefined;
    this.attempts = 0;
    this.cooldown = now + 1.5;
    return 'blocked';
  }
  move(to: Vec3, now: number): RouteState {
    const self = this.npc;
    const p = self.position;
    if (distance(p, to) < 0.34 && Math.abs(p.y - to.y) < 1.6) {
      this.stop();
      return 'arrived';
    }
    if (!this.goal || distance(this.goal, to) > 0.05 || Math.abs(this.goal.y - to.y) > 0.1) {
      this.goal = { ...to };
      this.cooldown = 0;
      this.attempts = 0;
      this.restart(now);
    }
    if (now < this.cooldown) return 'blocked';
    if (!this.path && !this.query) this.restart(now);
    if (this.query) {
      const path = this.query.advance();
      if (path === undefined) return 'moving';
      if (!path) return this.fail(now);
      this.path = path;
      this.query = undefined;
      this.progress = now;
    }
    const steps = this.path!;
    while (this.step < steps.length && distance(p, steps[this.step]) < 0.32 && Math.abs(p.y - steps[this.step].y) < 0.64) {
      this.step++;
      this.best = Infinity;
      this.progress = now;
      this.attempts = 0;
    }
    const last = steps.at(-1);
    const next = steps[this.step] ?? { x: to.x, y: last?.y ?? foot(p.y), z: to.z };
    const d = distance(p, next);
    if (d < this.best - 0.07) {
      this.best = d;
      this.progress = now;
    }
    const room = this.world.fits(next, this.body);
    const supported = room && next.y > 0 && !this.world.fits({ x: next.x, y: next.y - 0.47, z: next.z }, this.body);
    if (!room || !supported || now - this.progress > 1.1) {
      if (this.step === steps.length || ++this.attempts > 2) return this.fail(now);
      this.restart(now);
      return 'moving';
    }
    if (next.y - p.y > 0.56 && self.onGround && d < 1.35) self.jump();
    self.moveTo(next);
    return 'moving';
  }
}
