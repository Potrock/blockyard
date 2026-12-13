import * as THREE from 'three';
import { emotes } from './emotes';
import type { CharacterJoint } from './build';

type Turns = Partial<Record<CharacterJoint, [pitch: number, yaw?: number, roll?: number]>>;
type Key = [seconds: number, joints: Turns];
type Fingers = [time: number, amount: number, index: number, others: number];
// Influence and extensions travel together through fades, replays and layers.
// Returning to zero hands control back to the idle or running pose.
const open: Fingers[] = [
  [0, 0, 0, 0],
  [0.28, 1, 1, 1],
  [1.09, 1, 1, 1],
  [1.35, 0, 0, 0],
];
const reach: Fingers[] = [
  [0, 0, 0, 0],
  [0.14, 1, 1, 1],
  [0.27, 1, 0.87, 0.74],
  [0.4, 1, 0.03, 0],
  [0.54, 1, 0.03, 0],
  [0.68, 0, 0, 0],
];
const shapes: Record<string, { R: Fingers[]; both?: boolean }> = {
  lineup: {
    both: true,
    R: [
      [0, 0, 0, 0],
      [0.27, 0.9, 0.14, 0.08],
      [1.12, 1, 0, 0],
      [1.96, 0.73, 0.51, 0.43],
      [2.56, 1, 0, 0],
      [2.91, 1, 0, 0],
      [3.38, 0, 0, 0],
    ],
  },
  wave: { R: open },
  point: {
    R: [
      [0, 0, 0, 0],
      [0.21, 1, 1, 0.04],
      [0.89, 1, 1, 0.04],
      [1.13, 0, 0, 0],
    ],
  },
  collect: { R: reach },
  push: {
    both: true,
    R: [
      [0, 0, 0, 0],
      [0.18, 1, 1, 1],
      [0.39, 1, 1, 1],
      [0.62, 0, 0, 0],
    ],
  },
  tip_hat: {
    R: [
      [0, 0, 0, 0],
      [0.31, 1, 0.94, 0.45],
      [0.83, 1, 0.94, 0.45],
      [1.2, 0, 0, 0],
    ],
  },
  victory: {
    both: true,
    R: [
      [0, 0, 0, 0],
      [0.17, 1, 0.07, 0.04],
      [0.41, 1, 1, 1],
      [0.67, 1, 0.07, 0.04],
      [0.92, 1, 1, 1],
      [1.27, 1, 1, 1],
      [1.55, 0, 0, 0],
    ],
  },
};

/** Smile, jaw opening, lip rounding. Key a small phrase to the head motion
 * instead of opening and closing the mouth on a constant timer. */
type Expression = [seconds: number, mood: number, jaw: number, round: number];
const faces: Record<string, Expression[]> = {
  lineup: [
    [0, 0, 0, 0],
    [0.44, 0.74, 0.04, 0],
    [1.16, 1, 0.43, 0.04],
    [1.72, 0.03, 0.17, 0.32],
    [1.94, -0.39, 0, 0],
    [2.7, 1, 0.86, 0.13],
    [3.38, 0, 0, 0],
  ],
  wave: [
    [0, 0, 0, 0],
    [0.23, 0.88, 0.19, 0],
    [0.67, 1, 0.3, 0],
    [1.06, 0.76, 0.08, 0],
    [1.35, 0, 0, 0],
  ],
  victory: [
    [0, 0, 0, 0],
    [0.17, 0.4, 0.14, 0.27],
    [0.4, 1, 1, 0.14],
    [0.68, 0.54, 0.4, 0.31],
    [0.93, 1, 0.82, 0.04],
    [1.23, 1, 0.28, 0],
    [1.55, 0, 0, 0],
  ],
  nod: [
    [0, 0, 0, 0],
    [0.23, 0.79, 0.2, 0],
    [0.51, 0.63, 0, 0],
    [0.76, 0, 0, 0],
  ],
  tip_hat: [
    [0, 0, 0, 0],
    [0.36, 0.73, 0.23, 0],
    [0.69, 0.55, 0, 0],
    [1.2, 0, 0, 0],
  ],
  point: [
    [0, 0, 0, 0],
    [0.32, 0.07, 0.21, 0.34],
    [0.66, 0.32, 0.05, 0.24],
    [1.13, 0, 0, 0],
  ],
  standoff: [
    [0, 0, 0, 0],
    [0.2, -0.65, 0, 0.1],
    [0.93, -0.95, 0, 0.07],
    [1.6, 0, 0, 0],
  ],
  speak: [
    [0, 0, 0, 0],
    [0.11, 0.34, 0.78, 0.12],
    [0.24, 0.46, 0.21, 0.56],
    [0.33, 0.46, 0.86, 0.32],
    [0.48, 0.41, 0, 0],
    [0.62, 0.17, 0.58, 0.93],
    [0.74, 0.23, 0.41, 0.62],
    [0.86, 0.47, 0.07, 0.17],
    [0.94, 0.65, 0.88, 0.13],
    [1.1, 0.61, 0.14, 0.23],
    [1.25, 0.49, 0.7, 0.22],
    [1.42, 0.47, 0, 0],
    [1.68, 0, 0, 0],
  ],
};

/** Clips in rig space, layered over the locomotion kit by player.animate. */
function clip(name: string, keys: Key[]) {
  const names = new Set(keys.flatMap(([, turns]) => Object.keys(turns) as CharacterJoint[]));
  const tracks: THREE.KeyframeTrack[] = Array.from(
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
  const fingers = shapes[name];
  if (fingers) {
    for (const side of fingers.both ? ['R', 'L'] : ['R']) {
      const cues = fingers.R;
      tracks.push(
        new THREE.VectorKeyframeTrack(
          'fingers' + side + '.position',
          cues.map((c) => c[0]),
          cues.flatMap((c) => c.slice(1)),
        ),
      );
    }
  }
  const face = faces[name];
  if (face)
    tracks.push(
      new THREE.VectorKeyframeTrack(
        'faceCue.position',
        face.map((c) => c[0]),
        face.flatMap((c) => c.slice(1)),
      ),
    );
  return new THREE.AnimationClip(name, -1, tracks);
}

// Palm faces the visitor through the sweep. Share the arc between shoulder,
// elbow and wrist so the elbow leads a change of direction.
function wave(angle: number): Turns {
  const shoulder = new THREE.Euler(-1.28 + angle * 0.11, 0, -1.04 + angle * 0.18, 'YXZ');
  const elbow = new THREE.Euler(-1.41 - angle * 0.19, 0, 0, 'YXZ');
  const lower = new THREE.Quaternion().setFromEuler(shoulder).multiply(new THREE.Quaternion().setFromEuler(elbow));
  const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, Math.PI / 2, angle, 'ZXY'));
  const wrist = new THREE.Euler().setFromQuaternion(lower.invert().multiply(target), 'YXZ');
  return {
    upperArmR: [shoulder.x, 0, shoulder.z],
    lowerArmR: [elbow.x],
    handR: [wrist.x, wrist.y, wrist.z],
    head: [-0.03, 0.08, 0.065 - angle * 0.06],
    chest: [-0.045, 0.06, angle * 0.03],
  };
}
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
  clip('speak', [
    [0, {}],
    [0.19, { head: [-0.056, 0.015, 0.06] }],
    [0.44, { head: [0.066, 0.08, 0.05] }],
    [0.76, { head: [0.022, 0.07, -0.012] }],
    [1.08, { head: [-0.05, -0.046, -0.042] }],
    [1.32, { head: [0.05, 0.008, -0.023] }],
    [1.68, {}],
  ]),
  clip('collect', [
    [0, {}],
    [0.15, { spine: [0.21], chest: [0.17, -0.27], head: [0.27], upperArmR: [-0.94, 0.2, -0.15], lowerArmR: [-0.35] }],
    [0.28, { spine: [0.16], chest: [0.12, -0.24], head: [0.19], upperArmR: [-1.03, 0.22, -0.13], lowerArmR: [-0.71] }],
    [0.46, { chest: [-0.08, 0.12], upperArmR: [-0.32, 0.13, -0.23], lowerArmR: [-1.62], handR: [0.02, 0.26] }],
    [0.68, {}],
  ]),
  clip('push', [
    [0, {}],
    [0.14, { chest: [0.18], upperArmL: [-0.55, 0, 0.23], upperArmR: [-0.55, 0, -0.23], lowerArmL: [-1.27], lowerArmR: [-1.27] }],
    [
      0.32,
      { chest: [0.34], head: [-0.16], upperArmL: [-1.59, 0, 0.1], upperArmR: [-1.59, 0, -0.1], lowerArmL: [-0.23], lowerArmR: [-0.23] },
    ],
    [0.62, {}],
  ]),
  clip('point', [
    [0, {}],
    [0.25, { chest: [-0.02, -0.17], upperArmR: [-1.63, 0.2, -0.08], lowerArmR: [-0.16], head: [-0.08, 0.19] }],
    [0.85, { chest: [0, -0.14], upperArmR: [-1.56, 0.19, -0.06], lowerArmR: [-0.18], head: [0.08, 0.17] }],
    [1.13, {}],
  ]),
  clip('wave', [
    [0, {}],
    [0.27, wave(0.06)],
    [0.44, wave(-0.29)],
    [0.67, wave(0.36)],
    [0.88, wave(-0.23)],
    [1.06, wave(0.1)],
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
  // Four held beats for the wardrobe cards. Also plays end to end on a live actor.
  clip('lineup', [
    [0, {}],
    [
      0.44,
      {
        chest: [-0.055, -0.06, 0.05],
        head: [-0.08, -0.36, -0.07],
        upperArmR: [0.25, 0.72, -0.78],
        lowerArmR: [-1.51],
        handR: [0.09, -0.18, -0.13],
        upperArmL: [-0.21, -0.19, 0.24],
        lowerArmL: [-0.49],
        upperLegR: [0.16, -0.3, -0.14],
        upperLegL: [-0.15, 0.27, 0.14],
      },
    ],
    [0.75, { ...wait, chest: [0.13], head: [0.06], upperArmL: [0.25, 0, 0.42], lowerArmL: [-1.31] }],
    [
      1.16,
      {
        chest: [-0.045, 0.06, -0.085],
        head: [-0.055, 0.2, 0.17],
        upperArmL: [-1.02, -0.34, 0.83],
        lowerArmL: [-1.61],
        handL: [0.19, -0.24],
        upperArmR: [0.29, 0, -0.32],
        lowerArmR: [-0.71],
        upperLegR: [-0.11, -0.28, -0.13],
        upperLegL: [0.14, 0.14, 0.1],
      },
    ],
    [1.54, { ...wait, upperArmL: [-0.56, -0.21, 0.74], lowerArmL: [-0.76] }],
    [
      1.94,
      {
        chest: [0.24, -0.14, -0.05],
        head: [-0.17, -0.21, -0.05],
        upperArmR: [-0.82, 0.42, -0.36],
        lowerArmR: [-0.84],
        handR: [0.17],
        upperArmL: [0.37, -0.07, 0.32],
        lowerArmL: [-0.74],
        upperLegL: [-0.34, 0.13, 0.17],
        lowerLegL: [0.33],
        upperLegR: [0.15, -0.21, -0.14],
      },
    ],
    [2.27, { ...wait, chest: [0.16, -0.17], upperArmR: [-0.56, 0, -0.59], lowerArmR: [-0.53] }],
    [
      2.7,
      {
        chest: [-0.09, 0.16, -0.12],
        head: [-0.14, 0.22, 0.07],
        upperArmR: [-2.35, -0.05, -0.91],
        lowerArmR: [-0.62],
        handR: [0.1, 0.17],
        upperArmL: [0.11, -0.48, 0.55],
        lowerArmL: [-1.23],
        upperLegR: [-0.23, -0.12, -0.15],
        upperLegL: [0.15, 0.2, 0.17],
      },
    ],
    [3.38, {}],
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

// With an item, leave the carrying arm and chest on the game's pose. Mirror
// the free arm through the sagittal plane and keep the face and head motion.
// Mirroring a quaternion across X negates its Y and Z components.
function freeHand(clip: THREE.AnimationClip) {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const original of clip.tracks) {
    if (original.name === 'faceCue.position' || original.name === 'head.quaternion') {
      tracks.push(original);
      continue;
    }
    if (!original.name.includes('R.')) continue;
    const t = original.clone();
    t.name = t.name.replace('R.', 'L.');
    if (t instanceof THREE.QuaternionKeyframeTrack) {
      for (let j = 0; j < t.values.length; j += 4) {
        t.values[j + 1] *= -1;
        t.values[j + 2] *= -1;
      }
    }
    tracks.push(t);
  }
  return new THREE.AnimationClip(clip.name + '_left', clip.duration, tracks);
}

export const bodyGestures = [
  ...gestures,
  ...gestures.filter((c) => emotes.some((e) => e.clip === c.name && e.clip !== 'nod')).map(freeHand),
];
