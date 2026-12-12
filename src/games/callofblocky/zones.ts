import { Blueprint, type Bot, type GameContext, type Prop, type PropModel, type Vec3 } from '@platform';
import { match, type Fighter } from './match';
import { TEAMS, ZONE_LIMIT, ZONE_RADIUS, type Team } from './modes';

export const ZONE_TIME = 36;
const STEP = 5;
const LIGHTS = { open: 'neon_yellow', contested: 'neon_red', 0: 'neon_pink', 1: 'neon_cyan' };
type Control = Team | 'open' | 'contested';

// A dashed strip of lights, with eight knee-high posts. This is a non-solid prop,
// so the capture circle survives holes in the ground and never blocks movement.
function ring(game: GameContext, block: string) {
  const r = ZONE_RADIUS * 8;
  const b = new Blueprint({ x: -r, y: 0, z: -r }, { x: 2 * r + 1, y: 7, z: 2 * r + 1 });
  for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
    const d = Math.hypot(x, z);
    if (d < r - 1.7 || d > r + 0.4) continue;
    const angle = Math.atan2(z, x);
    if (Math.cos(32 * angle) > -0.7) b.set(x, 0, z, block);
    if (Math.cos(8 * angle) > 0.94) {
      for (let y = 0; y <= 6; y++) b.set(x, y, z, y === 4 ? 'black_concrete' : block);
    }
  }
  return game.props.model(b, { scale: 1 / 8, pivot: { x: 0.5, y: 0, z: 0.5 } });
}

function inside(p: Vec3, q: Vec3) {
  return Math.abs(p.y - q.y) <= 2 && (p.x - q.x) ** 2 + (p.z - q.z) ** 2 <= ZONE_RADIUS ** 2;
}

export class HotZone {
  private models = new Map<Control, PropModel>();
  private light?: Prop;
  private index = 0;
  private remaining = ZONE_TIME;
  private held = [0, 0];
  private lastOwner: Team | null = null;
  private heldSince = 0;
  private cueAt = 0;
  private markers = new Map<string, string>();
  state: Control = 'open';

  constructor(private game: GameContext, private earn: (f: Fighter) => void) {}

  get site() { return match.map.zones[this.index]; }
  get seconds() { return Math.ceil(this.remaining); }
  get next() { return match.map.zones[(this.index + 1) % match.map.zones.length]; }
  get color() {
    return this.state === 'open' ? '#ffbb27' : this.state === 'contested' ? '#ff6043' : TEAMS[this.state].color;
  }
  action(f: Fighter) {
    if (this.state === 'open') return 'Capture';
    if (this.state === 'contested') return 'Contested';
    return this.state === f.team ? 'Defend' : 'Retake';
  }

  start() {
    this.held = [0, 0];
    this.markers.clear();
    this.open(0);
  }

  private open(index: number) {
    this.index = index;
    this.remaining = ZONE_TIME;
    this.lastOwner = null;
    this.cueAt = 0;
    this.paint('open');
  }

  private paint(state: Control) {
    this.state = state;
    this.light?.remove();
    if (!this.models.has(state)) this.models.set(state, ring(this.game, LIGHTS[state]));
    this.light = this.game.props.spawn(this.models.get(state)!, { position: this.site.at });
  }

  end() {
    this.light?.remove();
    this.light = undefined;
    this.markers.clear();
    for (const { player } of match.fighters.values()) if (!player.bot) player.hud.marker('zone', null);
  }

  near(point: Vec3) {
    return Math.hypot(point.x - this.site.at.x, point.z - this.site.at.z) < ZONE_RADIUS + 4;
  }

  /** Split a squad around the point. The navigation grid finds the nearest walkable cell. */
  goal(bot: Bot) {
    let hash = 0;
    for (const c of bot.id) hash = (hash * 31 + c.charCodeAt(0)) | 0;
    const { x, y, z } = this.site.at;
    return { x: x + Math.cos(hash * 2.4) * 2, y, z: z + Math.sin(hash * 2.4) * 2 };
  }

  /** Only the team's uncontested time counts. A crowd earns the same single point each second. */
  update(dt: number): Team | null {
    const present: Fighter[] = [];
    let control: Control = 'open';
    for (const f of match.fighters.values()) {
      const p = f.player;
      if (!p.alive || p.spectating || p.vehicle || f.team === null || !inside(p.position, this.site.at)) continue;
      present.push(f);
      control = control === 'open' || control === f.team ? f.team : 'contested';
    }
    if (control !== this.state) {
      this.heldSince = this.game.clock.now;
      this.paint(control);
    }
    const elapsed = Math.min(dt, this.remaining);
    if (typeof control === 'number') {
      // Chime for a sustained change of hands, never for a split-second step over the line.
      const now = this.game.clock.now;
      if (this.lastOwner !== control && now - this.heldSince > .65 && now >= this.cueAt) {
        for (const f of match.fighters.values()) if (!f.player.bot && !f.staging) {
          f.player.audio.play(f.team === control ? 'zone_claim' : 'zone_lost');
        }
        this.lastOwner = control;
        this.cueAt = now + 3;
      }
      this.held[control] += elapsed;
      match.score[control] = Math.floor(this.held[control] + 1e-6);
      for (const f of present) {
        const was = Math.floor((f.control + 1e-6) / STEP);
        f.control += elapsed;
        if (Math.floor((f.control + 1e-6) / STEP) > was) this.earn(f);
      }
      if (match.score[control] >= ZONE_LIMIT) return control;
    }
    this.remaining -= elapsed;
    if (this.remaining < 1e-6) {
      this.open((this.index + 1) % match.map.zones.length);
      this.game.audio.play('zone_move');
      this.game.hud.feed([{ text: 'Hot Zone', color: this.color }, ' moved to ' + this.site.label]);
    }
    for (const { player: p } of match.fighters.values()) {
      if (p.bot) continue;
      const hide = p.spectating || !p.alive || inside(p.position, this.site.at);
      const dh = this.site.at.y - p.position.y;
      const floor = dh > 3 ? '↑ ' : dh < -3 ? '↓ ' : '';
      const key = hide ? 'hidden' : this.index + '-' + this.state + floor;
      if (this.markers.get(p.id) === key) continue;
      this.markers.set(p.id, key);
      const { x, y, z } = this.site.at;
      p.hud.marker('zone', hide ? null : { x, y: y + 2.3, z }, {
        shape: 'diamond', color: this.color, label: floor + this.site.label, edge: true, size: 20,
      });
    }
    return null;
  }
}
