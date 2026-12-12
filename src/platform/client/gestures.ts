import * as THREE from 'three';
import type { CharacterJoint } from '../character/build';

type Turns = Partial<Record<CharacterJoint, [pitch: number, yaw?: number, roll?: number]>>;
type Key = [seconds: number, joints: Turns];

/** Clips in rig space, layered over the locomotion kit by player.animate. */
function clip(name: string, keys: Key[]) {
  const names = new Set(keys.flatMap(([, turns]) => Object.keys(turns) as CharacterJoint[]));
  const tracks = Array.from(
    names,
    (joint) =>
      new THREE.QuaternionKeyframeTrack(
        joint + '.quaternion',
        keys.map(([time]) => time),
        keys.flatMap(([, turns]) => {
          const [x = 0, y = 0, z = 0] = turns[joint] ?? [];
          return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')).toArray();
        }),
      ),
  );
  return new THREE.AnimationClip(name, -1, tracks);
}

const wave: Turns = { upperArmR: [-1.16, 0, -1.03], lowerArmR: [-1.39], head: [0, 0.1, 0.07] };
const wait: Turns = {
  upperArmR: [-0.19, 0, -0.32],
  upperArmL: [0.08, 0, 0.19],
  lowerArmR: [-0.19],
  lowerArmL: [-0.12],
  chest: [0.07, -0.14],
  head: [-0.04, 0.14],
};
const up: Turns = {
  upperArmR: [-2.68, 0, -0.47],
  upperArmL: [-2.68, 0, 0.47],
  lowerArmL: [-0.36],
  lowerArmR: [-0.36],
  chest: [-0.1],
  head: [-0.12],
};
const dip: Turns = {
  upperArmR: [-1.4, 0, -0.42],
  upperArmL: [-1.4, 0, 0.42],
  lowerArmL: [-0.5],
  lowerArmR: [-0.5],
  chest: [0.11],
  head: [0.14],
};

export const gestures = [
  clip('collect',[
    [0,{}],
    [.15,{spine:[.21],chest:[.17,-.27],head:[.27],upperArmR:[-.94,.2,-.15],lowerArmR:[-.35]}],
    [.28,{spine:[.16],chest:[.12,-.24],head:[.19],upperArmR:[-1.03,.22,-.13],lowerArmR:[-.71]}],
    [.46,{chest:[-.08,.12],upperArmR:[-.32,.13,-.23],lowerArmR:[-1.62],handR:[.02,.26]}],
    [.68,{}],
  ]),
  clip('push',[
    [0,{}],
    [.14,{chest:[.18],upperArmL:[-.55,0,.23],upperArmR:[-.55,0,-.23],lowerArmL:[-1.27],lowerArmR:[-1.27]}],
    [.32,{chest:[.34],head:[-.16],upperArmL:[-1.59,0,.1],upperArmR:[-1.59,0,-.1],lowerArmL:[-.23],lowerArmR:[-.23]}],
    [.62,{}],
  ]),
  clip('point',[
    [0,{}],[.25,{chest:[-.02,-.17],upperArmR:[-1.63,.2,-.08],lowerArmR:[-.16],head:[-.08,.19]}],
    [.85,{chest:[0,-.14],upperArmR:[-1.56,.19,-.06],lowerArmR:[-.18],head:[.08,.17]}],[1.13,{}],
  ]),
  clip('wave', [
    [0, {}],
    [0.27, wave],
    [0.44, { ...wave, handR: [0, 0, -0.57] }],
    [0.67, { ...wave, handR: [0, 0, 0.56] }],
    [0.88, { ...wave, handR: [0, 0, -0.47] }],
    [1.06, wave],
    [1.35, {}],
  ]),
  clip('nod', [
    [0, {}],
    [0.18, { head: [0.33] }],
    [0.36, { head: [-0.09] }],
    [0.54, { head: [0.2] }],
    [0.76, {}],
  ]),
  clip('tip_hat', [
    [0, {}],
    [0.35, { upperArmR: [-0.995, 1.441, -2.176], lowerArmR: [-1.598], head: [0.19] }],
    [0.67, { upperArmR: [-0.948, 1.187, -1.884], lowerArmR: [-1.61], head: [0.33] }],
    [0.85, { upperArmR: [-0.995, 1.441, -2.176], lowerArmR: [-1.598], head: [0.12] }],
    [1.2, {}],
  ]),
  clip('standoff', [
    [0, wait],
    [0.79, { ...wait, handR: [0.1, 0.11, -0.24], chest: [0.045, -0.16], head: [0.01, 0.16] }],
    [1.6, wait],
  ]),
  clip('victory', [
    [0, {}],
    [0.17, dip],
    [0.42, up],
    [0.68, dip],
    [0.92, up],
    [1.21, up],
    [1.55, {}],
  ]),
];
