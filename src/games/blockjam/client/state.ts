import type { Client } from '@platform/client';
import { Vec3 } from '@platform/client/math';
import { advance, launch, type BallEvent, type BallState } from '../ball';
import type { JamState } from '../moves';
import { MSG, type BallMsg, type BallersMsg, type CallMsg, type FlightKind, type MomentMsg } from '../protocol';

/**
 * What this screen knows of the game, for its kits: the ball (who has it, or its flight played out
 * here from its launch), what each baller is doing (the server's word a few times a second, ours
 * predicted), who's on fire, and this frame's moments and the ball's bounces.
 */
export interface Baller {
  air: number;
  /** Seconds into it: the server's, run on here between its words. */
  t: number;
  style: number;
  stun: number;
  fire: boolean;
  team: number;
  /** A dunk's flight time. */
  dur: number;
  shovedAt?: number;
  swipedAt?: number;
}

export class JamView {
  /** Actual rendered position, including a dribble or a gather. */
  focus: { x: number; y: number; z: number } | null = null;
  holder: string | null = null;
  dunking = false;
  flight: BallState | null = null;
  kind: FlightKind = 'loose';
  flightBy: string | null = null;
  flightFire = false;
  /** When the flight started, on this screen's clock. */
  flightAt = 0;
  private readonly release = new Vec3();
  ballers = new Map<string, Baller>();
  /** This frame's: the ball's bounces, the server's moments and calls. */
  events: BallEvent[] = [];
  moments: MomentMsg[] = [];
  calls: CallMsg[] = [];
  /** The holder's current bounce in radians, shared by the hand, ball and sound. */
  dribble = 0;
  bounced = false;

  constructor(client: Client) {
    client.on(MSG.ball, (data) => {
      const m = data as BallMsg;
      if ('h' in m) {
        if (this.holder !== m.h) this.dribble = 0;
        this.holder = m.h;
        this.dunking = !!m.dunk;
        this.flight = null;
      } else {
        const [x, y, z, vx, vy, vz] = m.f;
        // The simulation starts a shot above the head. On screen it leaves
        // the palm, even if the last frame was partway through a gather.
        this.release.set(0, 0, 0);
        if (this.focus && this.holder === m.by && (m.k === 'shot' || m.k === 'slam' || m.k === 'pass')) {
          this.release.set(this.focus.x - x, this.focus.y - y, this.focus.z - z);
          if (this.release.lengthSq() > 4) this.release.set(0, 0, 0);
        }
        this.holder = null;
        this.dunking = false;
        this.flight = launch(x, y, z, vx, vy, vz);
        this.kind = m.k;
        this.flightBy = m.by ?? null;
        this.flightFire = !!m.fire;
        this.flightAt = client.time;
      }
    });
    // Each message is the full roster. Keep each player's prediction and animation
    // state while they play, then release it when a substitute takes the slot.
    const active = new Set<string>();
    client.on(MSG.ballers, (data) => {
      active.clear();
      for (const [id, air, t, style, stun, fire, team, dur] of data as BallersMsg) {
        active.add(id);
        const b = this.ballers.get(id);
        if (!b) {
          this.ballers.set(id, { air, t, style, stun, fire: !!fire, team, dur });
          continue;
        }
        b.team = team;
        if (id === client.me.id) continue;
        b.air = air;
        b.t = t;
        b.style = style;
        b.stun = stun;
        b.fire = !!fire;
        b.dur = dur;
      }
      for (const id of this.ballers.keys()) if (!active.has(id)) this.ballers.delete(id);
    });
    client.on(MSG.moment, (data) => this.moments.push(data as MomentMsg));
    client.on(MSG.call, (data) => this.calls.push(data as CallMsg));
  }

  /** Ease into the simulated trajectory, matching its velocity at the join.
   * A catch or collision always wins over the release animation. */
  drawFlight(out: Vec3) {
    const f = this.flight;
    if (!f) return false;
    if (this.events.length) this.release.set(0, 0, 0);
    const u = Math.min(1, f.t / (this.kind === 'shot' ? 0.14 : 0.09));
    out.copy(f).addScaledVector(this.release, (1 + u) * (1 - u) ** 2);
    return true;
  }

  /** Each frame, before the kits: the flight played on, the ballers' clocks run on. */
  frame(client: Client, dt: number) {
    this.bounced = false;
    this.events.length = 0;
    if (this.flight) advance(this.flight, client.time - this.flightAt, this.events);
    for (const b of this.ballers.values()) b.t += dt;
    // Ours, as our screen predicts it (it answers at once).
    const me = client.me.id;
    const s = client.me.abilities?.jam as unknown as JamState | undefined;
    const local = me && this.ballers.get(me);
    if (local && s) {
      local.air = s.air;
      local.t = s.t;
      local.style = s.style;
      local.stun = s.stun;
      local.fire = !!s.fire;
      local.dur = s.dur;
    }
  }

  /** After the kits: this frame's moments are done with. */
  late() {
    this.moments.length = 0;
    this.calls.length = 0;
  }
}
