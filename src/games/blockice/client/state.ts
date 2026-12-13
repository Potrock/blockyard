import type { Client } from '@platform/client';
import type { SkateState } from '../moves';
import { MSG, type CallMsg, type FlightKind, type MomentMsg, type PuckMsg, type SkatersMsg } from '../protocol';
import { advance, launch, type PuckEvent, type PuckState } from '../puck';

/**
 * What this screen knows of the game, for its kits: the puck (who has it, or its flight played out
 * here from its launch), what each skater is doing (the server's word a few times a second, ours
 * predicted), and this frame's moments and the puck's bounces.
 */
export interface SkaterView {
  /** A shot winding up (0..1) and its follow-through (seconds, 0 none). */
  wind: number;
  shot: number;
  stun: number;
  fire: boolean;
  team: number;
  stop: boolean;
  /** A goalie, its save's kind (0 none) and seconds since. */
  goalie: boolean;
  /** Leave the arms on a special save, hit or celebration pose. */
  freeHand?: boolean;
  save: number;
  saveT: number;
  /** Screen-local stride and action timing. */
  phase?: number;
  lastSpeed?: number;
  accel?: number;
  stopping?: number;
  checkedAt?: number;
  pokedAt?: number;
  scoredAt?: number;
}

export class IceView {
  /** Show the cutaway rail along the spectator's side. */
  reverse = false;
  /** Actual rendered position, including a bounce or a carry on the blade. */
  focus: { x: number; y: number; z: number } | null = null;
  holder: string | null = null;
  flight: PuckState | null = null;
  kind: FlightKind = 'loose';
  flightBy: string | null = null;
  flightFire = false;
  /** When the flight started, on this screen's clock. */
  flightAt = 0;
  skaters = new Map<string, SkaterView>();
  /** This frame's: the puck's bounces, the server's moments and calls. */
  events: PuckEvent[] = [];
  moments: MomentMsg[] = [];
  calls: CallMsg[] = [];
  /** When the puck last changed hands (this screen's clock). */
  caughtAt = 0;

  constructor(client: Client) {
    client.on(MSG.puck, (data) => {
      const m = data as PuckMsg;
      if ('h' in m) {
        if (this.holder !== m.h) this.caughtAt = client.time;
        this.holder = m.h;
        this.flight = null;
      } else {
        const [x, y, z, vx, vy, vz] = m.f;
        this.holder = null;
        this.flight = y < 0 ? null : launch(x, y, z, vx, vy, vz);
        this.kind = m.k;
        this.flightBy = m.by ?? null;
        this.flightFire = !!m.fire;
        this.flightAt = client.time;
      }
    });
    // Each message is the full roster. Keep each player's prediction and animation
    // state while they play, then release it when a substitute takes the slot.
    const active = new Set<string>();
    client.on(MSG.skaters, (data) => {
      active.clear();
      for (const [id, wind, shot, stun, fire, team, stop, save, saveT, goalie] of data as SkatersMsg) {
        active.add(id);
        const b = this.skaters.get(id);
        if (!b) {
          this.skaters.set(id, { wind, shot, stun, fire: !!fire, team, stop: !!stop, save, saveT, goalie: !!goalie });
          continue;
        }
        b.team = team;
        if (id === client.me.id) continue;
        b.wind = wind;
        b.shot = shot;
        b.stun = stun;
        b.fire = !!fire;
        b.stop = !!stop;
        b.save = save;
        b.saveT = saveT;
        b.goalie = !!goalie;
      }
      for (const id of this.skaters.keys()) if (!active.has(id)) this.skaters.delete(id);
    });
    client.on(MSG.moment, (data) => this.moments.push(data as MomentMsg));
    client.on(MSG.call, (data) => this.calls.push(data as CallMsg));
  }

  /** Each frame, before the kits: the flight played on, the clocks run on, ours as predicted. */
  frame(client: Client, dt: number) {
    this.events.length = 0;
    if (this.flight) advance(this.flight, client.time - this.flightAt, this.events);
    for (const b of this.skaters.values()) {
      if (b.shot > 0) b.shot += dt;
      b.saveT += dt;
    }
    const me = client.me.id;
    const s = client.me.abilities?.skate as unknown as SkateState | undefined;
    const local = me && this.skaters.get(me);
    if (local && s) {
      local.wind = s.wind;
      local.shot = s.shot;
      local.stun = s.stun;
      local.fire = !!s.fire;
      local.stop = s.stop > 0;
    }
  }

  /** After the kits: this frame's moments are done with. */
  late() {
    this.moments = [];
    this.calls = [];
  }
}
