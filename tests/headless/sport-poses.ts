import { deepStrictEqual, ok } from 'node:assert/strict';
import { Group } from 'three';
import type { Client } from '@platform/client';
import { Models } from '@platform';
import { buildCharacter } from '../../src/platform/character/build';
import { characterRig } from '../../src/platform/character/pose';
import { ShownFigure } from '../../src/platform/client/figures';
import { HumanoidRig } from '../../src/platform/client/humanoid';
import { posesKit } from '../../src/games/blockice/client/poses';
import { stickPose, STICK } from '../../src/games/blockice/client/stick';
import type { IceView, SkaterView } from '../../src/games/blockice/client/state';
import { still } from './_figures';
import { Quat, Vec3 } from '@platform/client/math';
import { BALL_RADIUS, FLOOR } from '../../src/games/blockjam/court';
import { dribbleHeight, dribblePosition } from '../../src/games/blockjam/client/dribble';

export default function sports() {
  hockey();
  basketball();
}

function basketball() {
  const feet = new Vec3(-11.1, FLOOR, 4.25);
  const ball = new Vec3();
  const up = new Vec3(0, 1, 0);
  const low = FLOOR + BALL_RADIUS;
  for (let i = 0; i < 16; i++) {
    const yaw = (i * Math.PI) / 8;
    const rotation = new Quat().setFromAxisAngle(up, yaw);
    const inverse = rotation.clone().invert();
    const hand = new Vec3(-0.395, 1.042, 0.52).applyQuaternion(rotation).add(feet);
    const before = hand.clone();
    for (let f = 0; f <= 80; f++) {
      const phase = (Math.PI * f) / 40;
      const h = dribbleHeight(phase);
      ok(h >= 0 && h <= 1);
      dribblePosition(ball, phase, feet, rotation, hand);
      ok(ball.y >= low && ball.y < hand.y, 'ball stays between the floor and the palm');
      if (f === 40) ok(Math.abs(ball.y - low) < 1e-6, 'bounce at the wood');
      if (f === 0 || f === 80) ok(Math.abs(ball.distanceTo(hand) - BALL_RADIUS - 0.045) < 1e-6, 'palm contact');
      ok(ball.sub(feet).applyQuaternion(inverse).x < -0.3, 'ball stays beside the right knee through a turn');
    }
    deepStrictEqual(hand, before);
    ok(dribblePosition(ball, 0, feet, rotation, null).y > low, 'first dribble while the avatar loads');
  }
}

function hockey() {
  const point = new Vec3();
  const shaft = new Vec3();
  const stick = new Group();
  for (const build of ['slim', 'broad', 'heavy'] as const)
    for (const curvy of [false, true]) {
      const look = { build, curvy, hat: 'hockey', top: 'sweater', gloves: 'padded', outerwear: 'jersey' } as const;
      const body = characterRig(buildCharacter(look)).root;
      const root = new Group();
      root.add(body);
      root.position.set(-7, 64, 3);
      const rig = new HumanoidRig(body);
      const state = still();
      const player = 'skater';
      const fig = new ShownFigure(1, player, 'player', Models.character(look), { root, hand: null, rig }, state);
      const client = { time: 0, figures: { all: [fig] } };
      const s: SkaterView = { goalie: false, stun: 0, wind: 0, shot: 0, stop: false, fire: false, save: 0, saveT: 0, team: 0 };
      const pose = posesKit({ holder: player, skaters: new Map([[player, s]]), moments: [] } as unknown as IceView);
      const j = rig.joints;
      for (const mode of ['coast', 'skate', 'wind', 'shoot', 'stop'])
        for (let i = 0; i < 130; i++) {
          client.time += 1 / 60;
          root.rotation.y = i / 20;
          state.speed = mode === 'skate' ? 7 : mode === 'stop' ? 3 : 0;
          s.stop = mode === 'stop';
          s.wind = mode === 'wind' ? i / 129 : 0;
          s.shot = mode === 'shoot' ? (0.45 * i) / 129 : 0;
          pose.frame!(client as unknown as Client, 1 / 60);
          stickPose(stick, fig, s, true, client.time);
          shaft.set(0, 1, 0).applyQuaternion(stick.quaternion);
          ok(state.fingersL === 0 && state.fingersR === 0);
          for (const side of ['L', 'R'] as const) {
            const p = j[`grip${side}`].getWorldPosition(point).sub(stick.position);
            const along = -p.dot(shaft);
            ok(
              along > 0.055 && along < STICK && p.addScaledVector(shaft, along).length() < 0.012,
              build + ' ' + mode + ' glove ' + side + ' closes on the shaft',
            );
            const name = `lowerArm${side}` as const;
            deepStrictEqual(j[name].position, rig.rest[name].position);
          }
          // Check the whole shaft in the local frame of the enlarged arcade head.
          for (let distance = 0; distance < STICK; distance += 0.038) {
            const p = j.head.worldToLocal(point.copy(stick.position).addScaledVector(shaft, -distance));
            ok(
              Math.max(Math.abs(p.x) - 0.248, Math.abs(p.z) - 0.245, -p.y, p.y - 0.52) > 0.012,
              build + ' ' + mode + ' stick clears the head',
            );
          }
        }
      state.fingersR = undefined;
      s.wind = s.shot = 0;
      stickPose(stick, fig, s, false, client.time);
      ok(state.fingersR === undefined, 'a skater without the puck can swing the free arm');
    }
}
