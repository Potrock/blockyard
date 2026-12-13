import { defineServer, math, vec, type GameContext, type LoopHandle, type Player, type Prop, type PropModel } from '@platform';
import { melee } from '@platform/kits';
import { shared } from './shared';
import { airship, propeller, helmWheel, DECK_SPAWN, HELM, PROPELLER, WHEEL } from './ship';
import { beaconLamp, beaconPad, ISLES, HOME, MOORING, VOID_Y } from './world';
import { axle, FLIGHT, COURSE, deckHeight, destination, liftHeight, liftReach, type Course, type Flight } from './flight';

/*
 * Skyship: crew an airship across the sky islands and light the five beacons.
 *
 * The airship is a solid prop (`props.spawn(model, { solid: true })`): everyone walks its decks,
 * climbs to the roof, goes into the cabin and jumps off onto islands while it sails, and the
 * platform carries them with it as it moves, turns, banks and bobs. E on deck takes the helm.
 * F at a nearby island takes one player ashore, or brings them back to the ship.
 */

/** Blocks a second ahead, radians a second of turn, blocks a second of climb. */
const MAX_SPEED = 11;
const TURN = 0.42;
const CLIMB = 4;
const LOW = 55;
const HIGH = 170;
/** A voyage this quick (seconds) earns Fair Winds. */
const SWIFT = 6 * 60;

interface ShipState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  turn: number;
  climb: number;
  /** Banked into turns, nose up when climbing: eased, like everything else that moves it. */
  roll: number;
  pitch: number;
  /** Seconds afloat (the bob), and the propeller's angle. */
  t: number;
  spin: number;
}

const Z = new math.Vector3(0, 0, 1);

let shipModel: PropModel;
let moored: Prop | undefined;
let screwModel: PropModel;
let wheelModel: PropModel;
let wheel: Prop;
let ship: Prop;
let screw: Prop;
let s: ShipState;
let helm: Player | null = null;
let berth: { x: number; z: number } | undefined;
let lit: boolean[] = [];
let startedAt = 0;
let done = false;
/** The ship went somewhere by `/warp` (a cheat): this voyage's beacons earn no achievements. */
let warped = false;
let wind: LoopHandle | null = null;
/** When it last hit rock (one thud a bump). */
let thudAt = -Infinity;
const shown = new Map<string, Course>();

/** The ship's pose from its state: where it is, which way it heads, its bank and pitch, bobbing gently. */
function pose(
  st: ShipState,
  p: InstanceType<typeof math.Vector3> = new math.Vector3(),
  q: InstanceType<typeof math.Quaternion> = new math.Quaternion(),
) {
  p.set(st.x, st.y + Math.sin(st.t * 0.8) * 0.18, st.z);
  q.setFromEuler(new math.Euler(st.pitch, st.yaw, st.roll, 'YXZ'));
  return { position: p, quaternion: q };
}

/** How much of the ship would be in rock at this state. */
const inRock = (st: ShipState) => ship.overlap(pose(st));

/** The level is empty sky outside the islands. A sphere of radius 34
 * contains even the tilted envelope, with margin for a full physics step.
 * The pier extends Home Isle farther east. */
function nearLand(x: number, z: number) {
  const within = (at: { x: number; z: number }, r: number) => (x - at.x) ** 2 + (z - at.z) ** 2 <= (r + 34) ** 2;
  if (within(HOME.at, HOME.radius + 12)) return true;
  for (const isle of ISLES) if (within(isle.at, isle.radius + 3)) return true;
  return false;
}

/** The helmsman's controls sail it; nobody at the helm, it drifts to a stop and holds its height. */
function sail(game: GameContext, dt: number) {
  const c = helm?.input;
  const thrust = c ? (c.isDown('KeyW') ? 1 : 0) - (c.isDown('KeyS') ? 1 : 0) : 0;
  const turn = c ? (c.isDown('KeyA') ? 1 : 0) - (c.isDown('KeyD') ? 1 : 0) : 0;
  const lift = c ? (c.isDown('Space') ? 1 : 0) - (c.isDown('ShiftLeft') || c.isDown('ShiftRight') ? 1 : 0) : 0;
  const target = thrust > 0 ? MAX_SPEED : thrust < 0 ? -MAX_SPEED * 0.35 : 0;
  // Cut the throttle near a port to coast about six blocks at full
  // speed. Open sky keeps the long glide, useful for banking into turns.
  const near = nearLand(s.x, s.z);
  const response = thrust ? 0.45 : near ? 1.8 : 0.3;
  s.speed += (target - s.speed) * (1 - Math.exp(-response * dt));
  s.turn += (turn * TURN * Math.min(1, 0.35 + Math.abs(s.speed) / MAX_SPEED) - s.turn) * (1 - Math.exp(-2 * dt));
  s.climb += (lift * CLIMB - s.climb) * (1 - Math.exp(-1.5 * dt));
  // It moves in three parts, like a walker's axes: sailing, turning (and banking), rising (and
  // pitching, and the bob). Each goes ahead unless it would put more of the hull into rock than
  // is in it now; sailing into rock it scrapes along (east-west or north-south alone) if it can.
  // So a ship pressed against an island can always back off, turn away or climb out.
  const ease = 1 - Math.exp(-3 * dt);
  let dx = -Math.sin(s.yaw) * s.speed * dt;
  let dz = -Math.cos(s.yaw) * s.speed * dt;
  if (berth) {
    const x = berth.x - s.x,
      z = berth.z - s.z;
    const left = Math.hypot(x, z);
    const step = left < 0.03 ? 1 : Math.min(1, dt * 4, (8 * dt) / left);
    dx = x * step;
    dz = z * step;
    if (step === 1) berth = undefined;
  }
  const turning = () => ({
    yaw: s.yaw + s.turn * dt,
    roll: s.roll + (s.turn * Math.min(1, Math.abs(s.speed) / MAX_SPEED) * 0.18 - s.roll) * ease,
  });
  const rising = {
    y: Math.max(LOW, Math.min(HIGH, s.y + s.climb * dt)),
    pitch: s.pitch + ((s.climb / CLIMB) * 0.035 - s.pitch) * ease,
    t: s.t + dt,
  };
  if (!near) {
    s.x += dx;
    s.z += dz;
    Object.assign(s, turning(), rising);
  } else {
    let rock = inRock(s);
    const move = (change: Partial<ShipState>) => {
      const trial = { ...s, ...change };
      const count = inRock(trial);
      if (count > rock) return false;
      s = trial;
      rock = count;
      return true;
    };
    const sailed =
      (dx === 0 && dz === 0) ||
      move({ x: s.x + dx, z: s.z + dz }) ||
      (Math.abs(dx) > 1e-6 && Math.abs(dz) > 1e-6 && (move({ x: s.x + dx }) || move({ z: s.z + dz })));
    if (!sailed) {
      // A head-on impact bounces back. Sliding zero blocks along the
      // other axis does not count as getting past the obstacle.
      if (Math.abs(s.speed) > 3 && game.clock.now - thudAt > 1) {
        thudAt = game.clock.now;
        helm?.achieve('aground');
        game.audio.play('thud', { at: ship.position });
        for (const p of game.players) if (p.riding === ship) p.fx.shake(0.3, 0.3);
      }
      s.speed *= -0.25;
    }
    if ((s.turn || s.roll) && !move(turning())) s.turn = 0;
    if (!move(rising)) s.climb = 0;
  }
  pose(s, ship.position, ship.quaternion);
  if (helm && s.y >= HIGH) helm.achieve('cloud_nine');
  s.spin += (s.speed * 1.4 + (helm ? 1.5 : 0.3)) * dt;
  screw.position.set(PROPELLER.x, PROPELLER.y, PROPELLER.z);
  screw.quaternion.setFromAxisAngle(Z, s.spin);
  wheel.quaternion.setFromAxisAngle(Z, (s.turn / TURN) * 0.58);
  wind?.set({ volume: 0.05 + (Math.abs(s.speed) / MAX_SPEED) * 0.3, pitch: 0.8 + (Math.abs(s.speed) / MAX_SPEED) * 0.5 });
}

function takeHelm(game: GameContext, p: Player) {
  berth = undefined;
  helm = p;
  p.achieve('helmsman');
  p.teleport(ship.toWorld(HELM), s.yaw, -0.1);
  p.freeze(true);
  // Scroll out to see the ship from outside while steering (the camera circles her middle).
  p.camera.orbit(ship, { offset: { x: 0.5, y: 9, z: -2 }, firstStep: 41, max: 70 });
  p.hud.toast('At the helm');
  broadcast(game);
}

function leaveHelm(game: GameContext) {
  const p = helm;
  if (!p) return;
  helm = null;
  p.freeze(false);
  p.camera.orbit(null);
  broadcast(game);
}

function broadcast(game: GameContext, to: Player | 'all' = 'all') {
  game.clients.send(to, FLIGHT, { ship: ship.id, wheel: wheel.id, pilot: helm?.id ?? null, beacons: [...lit] } satisfies Flight);
}

function fitDeck(game: GameContext, hull: Prop) {
  screw = game.props.spawn(screwModel);
  screw.attach(hull);
  screw.position.set(PROPELLER.x, PROPELLER.y, PROPELLER.z);
  wheel = game.props.spawn(wheelModel, { scale: 0.6 });
  wheel.attach(hull);
  wheel.position.set(axle.x, axle.y, axle.z);
}

/** Back aboard (fell off, or joined late): on the main deck. */
function aboard(p: Player) {
  const at = ship.toWorld({
    x: DECK_SPAWN.x + (Math.random() - 0.5) * 3,
    y: DECK_SPAWN.y + 0.5,
    z: DECK_SPAWN.z + (Math.random() - 0.5) * 3,
  });
  p.teleport(at, s.yaw, 0);
}

function light(game: GameContext, i: number, by: Player) {
  lit[i] = true;
  broadcast(game);
  const isle = ISLES[i];
  const lamp = beaconLamp(isle);
  game.world.setBlock(lamp.x, lamp.y, lamp.z, 'sea_lantern');
  const pad = beaconPad(isle);
  game.fx.fireworks({ x: pad.x, y: pad.y + 11, z: pad.z }, 4);
  game.audio.play('bell', { at: pad, volume: 1.2 });
  const n = lit.filter(Boolean).length;
  game.hud.banner(`${isle.name} is lit`, `${n} of ${ISLES.length} beacons`, { duration: 2.5, color: '#ffd35a' });
  game.hud.feed(`${by.name} lit the beacon on ${isle.name}`, { color: '#ffd35a' });
  if (!warped) {
    by.achieve('first_beacon');
    // Lit while someone else steers: the crew's, both of them.
    if (helm && helm !== by) {
      by.achieve('crew');
      helm.achieve('crew');
    }
  }
  radar(game);
  if (n === ISLES.length) finish(game);
}

function radar(game: GameContext) {
  game.hud.radar({
    center: ship,
    range: 300,
    blips: [
      ...ISLES.map((isle, i) => ({ x: isle.at.x, z: isle.at.z, y: isle.at.y, color: lit[i] ? '#6ee07a' : '#ffd35a', size: 5 })),
      { x: HOME.at.x, z: HOME.at.z, color: '#ffffff', size: 4 },
    ],
  });
}

const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function finish(game: GameContext) {
  done = true;
  const time = game.clock.now - startedAt;
  const best = game.store.get<number>('best');
  if (best === undefined || time < best) game.store.set('best', time);
  // Everyone aboard for it made the voyage.
  if (!warped)
    for (const p of game.players) {
      p.achieve('all_beacons');
      if (time < SWIFT) p.achieve('swift_voyage');
    }
  game.audio.play('victory');
  game.clock.after(2.5, () =>
    game.hud.screen({
      title: 'Voyage complete',
      subtitle: 'Every beacon in the sky is burning.',
      tone: 'victory',
      stats: [
        ['Time', clockText(time)],
        ['Best', clockText(Math.min(time, best ?? Infinity))],
      ],
      buttons: [{ label: 'Sail again', primary: true, onClick: () => game.restart() }],
    }),
  );
}

function course(game: GameContext, p: Player, island: number): Course {
  const speed = Math.round(s.speed);
  const seconds = Math.floor(game.clock.now - startedAt);
  if (p === helm || p.riding === ship) {
    const canLand =
      island >= 0 &&
      Math.abs(s.y - deckHeight(island)) <= liftHeight &&
      vec.distance2D(ship.position, ISLES[island].at) <= ISLES[island].radius + liftReach;
    return { where: 'aboard', island, speed, seconds, lift: canLand ? 'land' : null };
  }
  if (p.position.y >= HOME.at.y && vec.distance2D(p.position, HOME.at) < HOME.radius + 12) {
    if (vec.distance2D(ship.position, MOORING) < 6 && Math.abs(s.y - MOORING.y) < 3)
      return { where: 'pier', island, speed, seconds, lift: null };
    return { where: 'pier', island, speed, seconds, lift: 'return' };
  }
  for (let i = 0; i < ISLES.length; i++) {
    const isle = ISLES[i];
    if (vec.distance2D(p.position, isle.at) < isle.radius + 1 && p.position.y >= isle.at.y + 0.75) {
      return { where: 'ashore', island: i, speed, seconds, lift: 'return' };
    }
  }
  return { where: 'falling', island, speed, seconds, lift: null };
}

/** The lift travels only between our deck and a real island. An active
 * pilot can stop here. A passenger taking the lift leaves the helm alone. */
function travel(game: GameContext, p: Player, c: Course) {
  if (!c.lift || done) return;
  if (c.lift === 'land') {
    const { at, radius } = ISLES[c.island];
    if (p === helm) {
      leaveHelm(game);
      s.speed = s.turn = s.climb = 0;
      // Leave room for the whole bow to swing. A low approach can put the
      // front of the hull under an overhang. Sail back out before turning.
      const dx = s.x - at.x,
        dz = s.z - at.z,
        distance = Math.hypot(dx, dz);
      const clearance = radius + 22;
      if (distance < clearance) {
        berth =
          distance < 0.1
            ? { x: at.x + clearance, z: at.z }
            : { x: at.x + (dx * clearance) / distance, z: at.z + (dz * clearance) / distance };
      }
    }
    const side = s.x >= at.x ? 1 : -1;
    p.teleport({ x: at.x + 0.5 + side * 4, y: at.y + 1.25, z: at.z + 0.5 }, (side * Math.PI) / 2, 0);
  } else aboard(p);
  p.fx.flash('#fff3ac', 0.25, 0.24);
  game.fx.burst(p.position, {
    color: '#7effe3',
    count: 27,
    spread: 1.3,
    speed: 1.6,
    up: 2,
    size: 0.08,
    glow: 0.95,
    gravity: 1,
    life: 0.69,
  });
  game.audio.play('lift', { at: p.position });
}

function readout(game: GameContext, p: Player, c: Course) {
  const last = shown.get(p.id);
  if (
    last &&
    last.where === c.where &&
    last.island === c.island &&
    last.speed === c.speed &&
    last.seconds === c.seconds &&
    last.lift === c.lift
  )
    return;
  shown.set(p.id, c);
  game.clients.send(p, COURSE, c);
}

export default defineServer(shared, {
  // Nothing to use but the bare fist.
  items: [melee()],
  setup(game) {
    shipModel = game.props.model(airship(), { skin: 'skyship/hull' });
    // Show the ship at its mooring before Play. The first voyage reuses this hull.
    moored = game.props.spawn(shipModel, { solid: true });
    moored.position.set(MOORING.x, MOORING.y, MOORING.z);
    screwModel = game.props.model(propeller(), { skin: 'skyship/rotor', pivot: { x: 0.5, y: 0.5, z: 0.5 } });
    wheelModel = game.props.model(helmWheel(), { skin: 'skyship/wheel', scale: 0.32, pivot: { x: 0.5, y: 0.5, z: 0.5 } });
    fitDeck(game, moored);
    // (Its voices, the beacon's bell and the hull's thud, are each screen's, `client/sounds.ts`: played here by name.)
    game.events.on('playerJoin', ({ player }) => {
      // Late to the voyage: straight aboard, wherever the ship is.
      if (moored) return;
      broadcast(game, player);
      if (vec.distance2D(ship.position, MOORING) > 3) aboard(player);
    });
    game.events.on('playerLeave', ({ player }) => {
      shown.delete(player.id);
      if (player === helm) leaveHelm(game);
    });
    game.commands.register('warp', {
      usage: '<1-5>',
      help: 'Move the airship alongside a beacon island',
      cheat: true,
      run: ([n]) => {
        const isle = ISLES[Number(n) - 1];
        if (!isle) throw new Error('Which island? 1 to 5');
        warped = true;
        berth = undefined;
        // Everyone aboard goes with it (a solid prop put somewhere far takes its riders along).
        s = {
          ...s,
          x: isle.at.x + isle.radius + 9,
          y: isle.at.y + 1,
          z: isle.at.z,
          yaw: 0,
          speed: 0,
          turn: 0,
          climb: 0,
          roll: 0,
          pitch: 0,
        };
        pose(s, ship.position, ship.quaternion);
        return `Alongside ${isle.name}`;
      },
    });
  },

  start(game) {
    done = false;
    warped = false;
    helm = null;
    berth = undefined;
    lit = ISLES.map(() => false);
    shown.clear();
    s = { x: MOORING.x, y: MOORING.y, z: MOORING.z, yaw: 0, speed: 0, turn: 0, climb: 0, roll: 0, pitch: 0, t: 0, spin: 0 };
    thudAt = -Infinity;
    ship = moored ?? game.props.spawn(shipModel, { solid: true });
    if (!moored) fitDeck(game, ship);
    moored = undefined;
    pose(s, ship.position, ship.quaternion);
    for (const p of game.players) {
      p.freeze(false);
      p.camera.orbit(null);
    }
    ISLES.forEach((isle) => {
      const lamp = beaconLamp(isle);
      game.world.setBlock(lamp.x, lamp.y, lamp.z, 'black_concrete');
    });
    game.hud.crosshair(false);
    broadcast(game);
    radar(game);
    wind?.stop();
    wind = game.audio.loop('wind', { volume: 0.05 });
    startedAt = game.clock.now;
  },

  update(game, dt) {
    sail(game, dt);
    const target = destination(s.x, s.z, lit);
    for (const p of game.players) {
      if (!done && p.input.pressed('KeyF')) {
        travel(game, p, course(game, p, target));
      } else if (!done && p.input.pressed('KeyE')) {
        if (p === helm) leaveHelm(game);
        else if (!helm && (p.riding === ship || vec.distance(p.eye, ship.toWorld(WHEEL)) < 2.6)) takeHelm(game, p);
      }
      if (p.position.y < VOID_Y) {
        if (p === helm) leaveHelm(game);
        aboard(p);
        p.hud.toast('Man overboard! Hauled back aboard.');
        p.achieve('overboard');
      }
      if (!done)
        ISLES.forEach((isle, i) => {
          if (lit[i]) return;
          const pad = beaconPad(isle);
          if (vec.distance2D(p.position, pad) < 1.7 && Math.abs(p.position.y - pad.y) < 1.2) light(game, i, p);
        });
      if (!done) readout(game, p, course(game, p, target));
    }
  },
});
