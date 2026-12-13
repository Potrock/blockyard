import { ok } from 'node:assert/strict';
import { Group } from 'three';
import { Models } from '@platform';
import type { Client } from '@platform/client';
import { Quat, Vec3 } from '@platform/client/math';
import { buildCharacter } from '../../src/platform/character/build';
import { characterRig } from '../../src/platform/character/pose';
import { ShownFigure } from '../../src/platform/client/figures';
import { HumanoidRig } from '../../src/platform/client/humanoid';
import { gatherBall } from '../../src/games/blockjam/client/gather';
import { HEAD, posesKit } from '../../src/games/blockjam/client/poses';
import { MSG, type BallMsg } from '../../src/games/blockjam/protocol';
import { advance, launch } from '../../src/games/blockjam/ball';
import { JamView, type Baller } from '../../src/games/blockjam/client/state';
import { BALL_RADIUS, FLOOR, rim, RIM_RADIUS } from '../../src/games/blockjam/court';
import { dunkPath, dunkTarget, DUNK_STYLES, HANG, JAM_STATE } from '../../src/games/blockjam/moves';
import { still } from './_figures';

export default function basketballPoses() {
  checkRelease();
  for (const build of ['slim', 'broad', 'heavy'] as const) for (const curvy of [false, true]) checkPlayer({ build, curvy });
}

function checkPlayer(look: { build: 'slim' | 'broad' | 'heavy'; curvy: boolean }) {
  const body = characterRig(buildCharacter(look)).root;
  const root = new Group().add(body);
  const rig = new HumanoidRig(body);
  const state = still();
  const player = 'guard';
  const fig = new ShownFigure(1, player, 'player', Models.character(look), { root, hand: null, rig }, state);
  const client = { time: 0, figures: { all: [fig] } } as unknown as Client;
  const b: Baller = { air: 1, t: 0, dur: 1, style: 0, stun: 0, fire: false, team: 0 };
  const view = { holder: player, ballers: new Map([[player, b]]), moments: [] } as unknown as JamView;
  const poses = posesKit(view);
  const j = rig.joints;
  const joints = Object.keys(j) as (keyof typeof j)[];
  const ball = new Vec3(),
    hand = new Vec3(),
    wrist = new Vec3(),
    elbow = new Vec3(),
    along = new Vec3();
  const q = new Quat(),
    last = { L: new Quat(), R: new Quat() };
  const local = new Vec3(),
    sample = new Vec3();
  // Use the actual scaled and tilted head frame, including during a flip.
  const clearance = (p: Vec3) => {
    const a = j.head.worldToLocal(local.copy(p));
    return HEAD * Math.hypot(Math.max(0, Math.abs(a.x) - 6 / 26), Math.max(0, -a.y, a.y - 12 / 26), Math.max(0, Math.abs(a.z) - 5.4 / 26));
  };
  const pose = () => {
    for (const k of joints) {
      j[k].position.copy(rig.rest[k].position);
      j[k].quaternion.copy(rig.rest[k].quaternion);
    }
    poses.frame!(client, 1 / 60);
  };
  const east = look.curvy ? 1 : -1;
  const basket = rim(east);
  for (let style = -1; style <= DUNK_STYLES; style++) {
    // Jump shot, every regular dunk, then the alley-oop catch.
    b.air = style < 0 ? 1 : 3;
    b.style = style;
    view.holder = player;
    const fx = basket.x - 3.4 * east;
    const fz = ((style % 3) - 1) * 2.1;
    const target = dunkTarget(east, fx, fz);
    const path = { ...JAM_STATE, fx, fy: FLOOR, fz, tx: target.x, ty: target.y, tz: target.z, lift: 1.1 };
    root.rotation.y = Math.atan2(basket.x - fx, basket.z - fz) + 0.31;
    for (let i = 0; i <= 100; i++) {
      const u = i / 100;
      b.t = style < 0 ? u * 0.3 : u;
      root.position.copy(dunkPath(path, style < 0 ? 0 : u));
      pose();
      gatherBall(fig.rig!, b, ball);
      ok(clearance(ball) > BALL_RADIUS, 'the ball clears the face');
      for (const side of ['L', 'R'] as const) {
        j[`grip${side}`].getWorldPosition(hand);
        j[`hand${side}`].getWorldPosition(wrist);
        j[`lowerArm${side}`].getWorldPosition(elbow);
        ok(clearance(hand) > 0.078, 'the palm clears the face');
        for (let k = 0; k <= 4; k++) ok(clearance(sample.lerpVectors(elbow, wrist, k / 4)) > 0.075, 'forearm clears the chin');
        if (side === 'L' && (style === 0 || style === 3)) continue;
        ok(Math.abs(hand.distanceTo(ball) - BALL_RADIUS - 0.048) < 0.01, 'palm cups the surface of the ball');
        along.set(0, -1, 0).applyQuaternion(j[`hand${side}`].getWorldQuaternion(q));
        ok(along.angleTo(wrist.sub(elbow)) < Math.PI * 0.36, 'fingers do not turn back toward the elbow');
        j[`lowerArm${side}`].getWorldQuaternion(q);
        if (i) ok(last[side].angleTo(q) < 0.25, 'no abrupt elbow turns');
        last[side].copy(q);
      }
    }
    if (style < 0) continue;
    ok(Math.hypot(ball.x - basket.x, ball.z - basket.z) + BALL_RADIUS < RIM_RADIUS - 0.03, 'ball fits through the rim');
    ok(Math.abs(ball.y - basket.y - BALL_RADIUS) < 0.04, 'release with the ball just above the rim');
    ok(j.gripR.getWorldPosition(hand).y > basket.y + 0.065, 'shooting hand stays out of the net');
    view.holder = null;
    b.air = 4;
    for (let i = 0; i <= 12; i++) {
      b.t = (HANG * i) / 12;
      pose();
      for (const side of ['L', 'R'] as const) {
        j[`grip${side}`].getWorldPosition(hand);
        const radial = Math.hypot(hand.x - basket.x, hand.z - basket.z);
        ok(Math.hypot(hand.y - basket.y, radial - RIM_RADIUS) < 0.01, 'hands stay on the rim through the hang');
      }
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        sample.set(Math.cos(a) * RIM_RADIUS, 0, Math.sin(a) * RIM_RADIUS).add(basket);
        ok(clearance(sample) > 0.03, 'room between rim and forehead');
      }
    }
  }
}

function checkRelease() {
  let send: (msg: BallMsg) => void = () => {
    throw Error('missing ball listener');
  };
  const client = {
    time: 0,
    me: { id: 'me' },
    on: (event: string, fn: typeof send) => {
      if (event === MSG.ball) send = fn;
    },
  };
  const view = new JamView(client as unknown as Client);
  const out = new Vec3();
  const start = new Vec3(0.59, FLOOR + 2.51, 0.02);
  const f: [number, number, number, number, number, number] = [0.3, FLOOR + 3.3, 0, 7, 5.8, 0];
  const model = launch(...f);
  send({ h: 'me' });
  view.focus = start.clone();
  send({ k: 'shot', f, by: 'me' });
  view.focus.x = 7;
  ok(view.drawFlight(out) && out.distanceTo(start) < 1e-6, 'shot leaves the palm at the last rendered point');
  const previous = new Vec3().copy(out);
  for (let i = 1; i <= 15; i++) {
    client.time = i / 60;
    view.frame(client as unknown as Client, 1 / 60);
    advance(model, client.time);
    ok(view.drawFlight(out) && previous.distanceTo(out) < 0.31 && out.y > previous.y, 'no jump at release');
    ok(view.flight?.y === model.y && view.flight.x === model.x, 'release does not affect physics');
    if (client.time > 0.15) ok(out.distanceTo(model) < 1e-6, 'display converges to flight');
    previous.copy(out);
  }
  send({ h: 'me' });
  ok(!view.drawFlight(out), 'possession ends the flight');
  view.focus = start;
  send({ k: 'shot', f, by: 'bot' });
  ok(view.drawFlight(out) && out.x === f[0], 'no stale transition after a missed change of possession');
}
