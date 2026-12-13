import type { CharacterJoint } from './build';
import type { CharacterLook, GloveStyle } from './look';

type P = [number, number, number];
type Course = [y: number, width: number, depth: number, bevel?: number, x?: number, z?: number];
type Joint = Exclude<CharacterJoint, 'gripL' | 'gripR'>;

/** Secondary joints ride on the named skeleton. Their offsets are in the parent's frame. */
export interface DetailJoint {
  kind: 'heel' | 'digit' | 'fingerJoint' | 'eyelids' | 'fringe' | 'brow' | 'mouth' | 'corner' | 'smile' | 'gaze';
  parent: Joint;
  offset: P;
  turn: number;
  /** Additional bends in the hand, ending at the middle or tip segment. */
  bend?: 1 | 2;
  /** Index to little finger (0..3), or thumb (4), on a full character. */
  finger?: number;
  /** Number of shared quads across the start of this joint. */
  seam?: number;
  first: number;
  end: number;
}

export interface Patch {
  part: Joint;
  colour: string;
  points: P[];
}

/**
 * Faceted pieces in the same 1/26 m units as the body. Broad panels, bevels and recessed bands
 * catch light even when the character is tiny. Everything shares the body's one material.
 */
export class Tailor {
  patches: Patch[] = [];
  joints: DetailJoint[] = [];
  part: Joint = 'head';

  constructor(readonly far: boolean) {}

  moving(kind: DetailJoint['kind'], offset: P, turn: number, make: () => void, digit?: Pick<DetailJoint, 'finger' | 'bend'>) {
    const first = this.patches.length;
    make();
    if (this.far) return; // Both meshes share the near skeleton. Bind distant cloth to its parent.
    this.joints.push({ kind, parent: this.part, offset, turn, ...digit, first, end: this.patches.length });
  }

  /** Courses run from the bottom to the top. The outline is clockwise looking down. */
  shape(colour: string | string[], courses: Course[], warp?: (p: P) => P, underside?: string,
    atBand?: (i: number, quads: number) => void) {
    const sections = courses.map(([y, width, depth, r = 0, x = 0, z = 0]) => {
      const a = width / 2;
      const b = depth / 2;
      const ring =
        r && !this.far
          ? [
              [-a + r, -b],
              [a - r, -b],
              [a, -b + r],
              [a, b - r],
              [a - r, b],
              [-a + r, b],
              [-a, b - r],
              [-a, -b + r],
            ]
          : [
              [-a, -b],
              [a, -b],
              [a, b],
              [-a, b],
            ];
      return ring.map(([i, k]) => {
        const p: P = [x + i, y, z + k];
        return warp ? warp(p) : p;
      });
    });
    const tone = (i: number) => (typeof colour === 'string' ? colour : colour[i]);
    const add = (colour: string, points: P[]) => this.patches.push({ part: this.part, colour, points });
    add(underside ?? tone(0), sections[0]);
    for (let i = 1; i < sections.length; i++) {
      const lo = sections[i - 1],
        hi = sections[i];
      atBand?.(i, lo.length);
      for (let j = 0; j < lo.length; j++) {
        const k = (j + 1) % lo.length;
        add(tone(i - 1), [lo[j], hi[j], hi[k], lo[k]]);
      }
    }
    add(tone(sections.length - 2), sections.at(-1)!.slice().reverse());
  }

  box(colour: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, roll = 0, tilt = 0) {
    const a = Math.cos(roll),
      b = Math.sin(roll),
      c = Math.cos(tilt),
      s = Math.sin(tilt);
    this.shape(
      colour,
      [
        [-h / 2, w, d, r],
        [h / 2, w, d, r],
      ],
      ([u, v, k]) => {
        const t = u * b + v * a;
        return [x + u * a - v * b, y + t * c - k * s, z + t * s + k * c];
      },
    );
  }

  /** Woven pattern on a flat piece of fabric. */
  diamond(colour: string, x: number, y: number, z: number, radius: number, back = false) {
    const points: P[] = [
      [x, y - radius, z],
      [x + radius, y, z],
      [x, y + radius, z],
      [x - radius, y, z],
    ];
    this.patches.push({ part: this.part, colour, points: back ? points.reverse() : points });
  }

  /** A painted stitch needs just its outward face, even on close-up cuffs. */
  stitch(x: number, y: number, z: number, width: number, height: number, lateral = false) {
    const a = width / 2, b = height / 2;
    const at = (u: number, v: number): P => lateral ? [x, y + v, z - u] : [x + u, y + v, z];
    const points = [at(-a, -b), at(a, -b), at(a, b), at(-a, b)];
    if ((lateral ? x : z) < 0) points.reverse();
    this.patches.push({ part: this.part, colour: 'trim', points });
  }
}

const sides = [-1, 1] as const;
type Look = Required<CharacterLook>;

/**
 * The same stitched panel on the open and curled hand. On the open palm the back
 * faces -Z. In a fist the four knuckles line up vertically along the outer edge.
 */
export function gloveBack(t: Tailor, gloves: GloveStyle, side = 0) {
  if (gloves === 'bare') return;
  const start = t.patches.length;
  const main = 'glove';
  const edge = 'gloveEdge';
  if (gloves !== 'wraps') {
    // Reinforced back, bound edges and a coloured pull tab on the wrist.
    t.box('gloveDark', 0, -1.98, -1.31, 3.94, 2.5, 0.42, 0.2, 0.035, -0.1);
    t.box(main, 0, -1.98, -1.47, 3.62, 2.22, 0.35, 0.15, 0.035, -0.1);
    for (const x of [-1, 0, 1]) {
      t.box('gloveDark', x, -2.1, -1.64, 0.54, 1.36, 0.18, 0.08, x * 0.1, -0.1);
      t.box(gloves === 'padded' ? 'plate' : edge, x, -2.1, -1.73, 0.36, 1.15, 0.16, 0.07, x * 0.1, -0.1);
    }
    t.box('trim', 0.1, -1.28, -1.79, 0.86, 0.18, 0.09);
    for (const x of [-1.55, 1.55]) for (let i = 0; i < 4; i++) t.stitch(x, -1.36 - 0.43 * i, -1.715 + 0.042 * i, 0.09, 0.21);
  } else {
    for (let i = 0; i < 3; i++) t.box(i === 1 ? edge : main, 0, -0.95 - 0.85 * i, -1.23, 4.05, 0.77, 0.62, 0.28, 0.1 - 0.1 * i, -0.1);
  }
  if (!side) return;
  for (let i = start; i < t.patches.length; i++) {
    const panel = t.patches[i];
    panel.points = panel.points.map(([x, y, z]) => [side * (0.62 - z), -2.4 + side * 0.94 * x, -2.25 - 0.95 * y]);
  }
}

// Knuckle to fingertip. Each row gives x, z, bend, width, depth and bevel
// in the wrist frame. All eight fingers follow the curve at different sizes.
const FINGER_CURVE = [
  [1.56, 0.84, 0.02, 0.89, 1.23, 0.25],
  [1.45, 1.52, 0.59, 0.99, 1.43, 0.27],
  [0.87, 1.91, 1.31, 0.99, 1.45, 0.29],
  [0.02, 1.94, 1.62, 0.93, 1.36, 0.27],
  [-0.13, 1.92, 1.72, 0.87, 1.21, 0.23],
  [-0.9, 1.69, 2.11, 0.96, 1.4, 0.28],
  [-1.46, 1.12, 2.63, 0.91, 1.25, 0.27],
  [-1.54, 0.87, 2.91, 0.84, 1.13, 0.23],
  [-1.59, 0.22, 3.19, 0.88, 1.19, 0.26],
  [-1.47, -0.36, 3.41, 0.7, 0.96, 0.21],
].map(([x, z, a, w, d, r]) => ({ x, z, cos: Math.cos(a), sin: Math.sin(a), w, d, r }));
const FINGER_SECTIONS: Course[] = FINGER_CURVE.map(({ w, d, r }, i) => [i, w, d, r]);

/** A tapered palm, four independently curled fingers, opposed thumb and cuff. */
function hand(t: Tailor, look: Look, sign: number, longSleeve: boolean) {
  const side = sign > 0 ? 'L' : 'R';
  const covered = look.gloves !== 'bare';
  const bareTips = !covered || look.gloves === 'fingerless' || look.gloves === 'wraps';
  const palm = covered ? 'glove' : 'skin';
  const seam = covered ? 'gloveDark' : 'skinShade';
  const edge = covered ? 'gloveEdge' : 'skinLight';
  t.part = ('lowerArm' + side) as Joint;
  // A narrower wrist, a fuller elbow and a bevel to catch the sky. The
  // distant mesh keeps its voxel sleeve. Both use the same joint at the elbow.
  if (!t.far) {
    const sleeve = longSleeve ? 'top' : 'skin';
    const seam = longSleeve ? 'topShade' : 'skinShade';
    t.shape(
      [seam, sleeve, sleeve, sleeve, sleeve],
      [
        [-6.89, 3.11, 3.02, 0.51],
        [-6.27, 3.41, 3.26, 0.62],
        [-4.33, 3.66, 3.62, 0.67],
        [-1.61, 4.08, 4.19, 0.8],
        [0.22, 4.01, 4.05, 0.77],
        [1.11, 3.39, 3.44, 0.67],
      ],
    );
    if (look.top === 'track') t.box('accent', sign * 1.98, -2.22, 0.01, 0.31, 4.44, 1.68, 0.12);
    if (look.top === 'apron') {
      t.box('topShade', 0, -0.49, 0, 4.32, 1.46, 4.38, 0.58);
      t.box('top', 0, -0.53, 0, 4.45, 0.82, 4.51, 0.6);
    }
  }
  if (covered) {
    t.shape(
      [seam, palm, edge],
      [
        [-7.05, 4.1, 4.1, 0.39],
        [-6.59, 4.47, 4.47, 0.34],
        [-4.48, 4.74, 4.74, 0.36],
        [-4.14, 4.55, 4.55, 0.35],
      ],
    );
    if (!t.far) {
      if (look.gloves === 'wraps') {
        for (let i = 0; i < 3; i++)
          t.box(i === 1 ? 'gloveEdge' : 'gloveShade', 0, -6.22 + i * 0.67, 0, 4.7, 0.44, 4.72, 0.4, sign * (i - 1) * 0.11);
      } else {
        t.box(seam, 0, -5.94, 0, 4.8, 1.08, 4.8, 0.45);
        t.box('brass', 0.38 * sign, -5.94, 2.46, 1.16, 1.16, 0.23, 0.075, Math.PI / 4);
        t.diamond('accent', 0.38 * sign, -5.94, 2.59, 0.5);
        // The closure and stitched return are visible when the wrist turns away.
        t.box('brass', sign * 2.42, -5.94, 0.35, 0.18, 0.5, 0.5);
        t.box('brass', -sign * 2.42, -5.94, -0.5, 0.18, 0.5, 0.5);
        t.box('brass', -sign * 0.48, -5.86, -2.47, 1.34, 1.34, 0.2, 0.09, Math.PI / 4);
        t.box('accent', -sign * 0.48, -5.86, -2.61, 0.82, 0.82, 0.14, 0.07, Math.PI / 4);
        if (longSleeve) {
          t.box('topShade', 0, -3.75, 0, 4.47, 0.48, 4.45, 0.39);
          t.box('top', 0, -3.31, 0, 4.39, 0.44, 4.38, 0.33);
          t.box('topShade', 0, -1.36, 0, 4.32, 0.62, 4.38, 0.39, sign * 0.055);
        }
        for (const edge of [-2.39, 2.39])
          for (let i = -2; i <= 2; i++) {
            t.stitch(i * 0.75, -4.84, edge, 0.37, 0.11);
            t.stitch(edge, -4.84, i * 0.75, 0.37, 0.11, true);
          }
      }
    }
  } else if (longSleeve) {
    t.box('topShade', 0, -5.95, 0, 4.28, 1.4, 4.28, 0.22);
    if (!t.far) {
      t.box('top', 0, -5.85, 0, 4.36, 0.81, 4.36, 0.22);
      t.box('button', sign * 2.22, -5.82, 0.61, 0.19, 0.49, 0.49);
    }
  }

  t.part = ('hand' + side) as Joint;
  if (t.far) {
    t.box(palm, 0, -2.17, 0.25, 4.38, 5.13, 4.34);
    t.box(bareTips ? 'skin' : edge, -sign * 2, -1.96, 0.71, 1.58, 2.68, 2.48);
    return;
  }
  // The gripping palm lines up with a vertical handle. This extra joint rolls
  // it into line with the forearm when the fingers reach out. Leave the actual
  // hand and item attachment frames alone.
  const heel: DetailJoint = { kind: 'heel', parent: t.part, offset: [0, 0, 0], turn: sign, first: t.patches.length, end: 0 };
  t.joints.push(heel);
  t.shape(
    [seam, palm, seam, palm],
    [
      [-4.78, 2.79, 3.18, 0.5, sign * 0.51, 0.02],
      [-4.16, 3.14, 3.6, 0.54, sign * 0.45, 0.04],
      [-1.13, 3.9, 3.98, 0.61, sign * 0.19, 0],
      [-0.64, 3.83, 3.88, 0.52],
      [0.82, 3.63, 3.62, 0.46],
    ],
  );
  const leather = covered && look.gloves !== 'wraps';
  const knuckle = leather ? palm : 'skin';
  const end = bareTips ? 'skin' : palm;
  const joint = bareTips ? 'skinShade' : 'gloveShade';
  const pad = look.gloves === 'padded' ? 'plate' : edge;
  for (let i = 0; i < 4; i++) {
    const y = -1.29 - i * 1.01;
    const depth = [0.95, 1, 0.97, 0.86][i];
    const width = [1, 1.03, 0.98, 0.89][i];
    const digit: DetailJoint = {
      kind: 'digit',
      parent: t.part,
      offset: [sign * 1.58, y, 1.46 * depth],
      turn: sign * (0.39 - i * 0.055),
      finger: i,
      first: t.patches.length,
      end: 0,
    };
    t.joints.push(digit);
    const bends: DetailJoint[] = [];
    // Sweep a bevelled section around the closed grip, from the knuckle to
    // the fingertip. A recessed joint separates the two exposed links.
    t.shape(
      [leather ? seam : joint, knuckle, knuckle, joint, end, end, joint, end, joint],
      FINGER_SECTIONS,
      ([u, j, v]) => {
        const { x, z, cos, sin } = FINGER_CURVE[j];
        return [sign * (x + v * cos) * width, y + sign * u * width, (z + v * sin) * depth];
      },
      undefined,
      (j, seam) => {
        if (j !== 3 && j !== 6) return;
        const k = FINGER_CURVE[j];
        bends.push({
          ...digit,
          kind: 'fingerJoint',
          bend: j === 3 ? 1 : 2,
          offset: [sign * k.x * width, y, k.z * depth],
          first: t.patches.length,
          seam,
        });
      },
    );
    for (const b of bends) b.end = t.patches.length;
    if (leather) t.box(pad, sign * 2.05 * width, y, 1.47 * depth, 0.62, 0.69, 0.87, 0.21);
    digit.end = t.patches.length;
    t.joints.push(...bends);
  }
  // Oppose the thumb over the index finger with a broad web and a short tip.
  t.moving(
    'digit',
    [-sign * 1.32, -0.5, -0.6],
    -sign * 0.66,
    () => {
      t.shape(
        [end, end, leather ? edge : knuckle, knuckle, palm, palm],
        [
          [-3.2, 0.86, 0.91, 0.24, -sign * 1.75, 2.04],
          [-2.94, 1.34, 1.29, 0.35, -sign * 1.91, 1.94],
          [-2.32, 1.56, 1.66, 0.38, -sign * 2.12, 1.64],
          [-2.12, 1.65, 1.81, 0.38, -sign * 2.13, 1.46],
          [-1.48, 1.96, 2.29, 0.46, -sign * 2.01, 0.91],
          [-0.43, 2.28, 2.3, 0.52, -sign * 1.52, -0.02],
          [0.38, 1.72, 1.96, 0.45, -sign * 1.06, -0.24],
        ],
      );
      if (bareTips) t.box('skinLight', -sign * 1.98, -2.61, 2.54, 0.77, 0.64, 0.14, 0.07, sign * 0.18, -0.12);
    },
    { finger: 4 },
  );
  gloveBack(t, look.gloves, sign);
  heel.end = t.patches.length;
}

// The face plane sits at z=6 in head space. Shallow layers keep the eyes readable from the side.
function expression(t: Tailor, look: Look) {
  if (look.face === 'skull') return;
  t.part = 'head';
  const lips = look.face === 'lipstick';
  const mouth = lips ? 'lips' : 'mouth';
  const smile = look.facialHair === 'none' || look.facialHair === 'stubble';
  t.moving('mouth', [0, 1.78, 6.04], lips ? 0.75 : 1, () => {
    t.box(mouth, 0, 1.78, 6.04, 2.26, lips ? 0.66 : 0.42, 0.13);
  });
  if (smile) {
    for (const s of sides)
      t.moving('corner', [s * 1.07, 1.79, 6.04], s, () => {
        t.box(mouth, s * 1.36, 1.96, 6.04, 0.84, 0.43, 0.14, 0, s * 0.47);
      });
    if (!t.far)
      t.moving('smile', [0, 1.89, 6.14], 0, () => {
        t.box('eyeShine', 0, 1.89, 6.14, 1.92, 0.27, 0.045);
      });
  }
  if (!t.far) {
    t.shape(
      ['skinShade', 'skin', 'skinLight'],
      [
        [3.22, 1.44, 0.72, 0.2, 0, 6.02],
        [3.53, 1.85, 1.06, 0.23, 0, 6.12],
        [4.11, 1.43, 0.82, 0.21, 0, 6.1],
        [4.28, 1.25, 0.58, 0.16, 0, 6],
      ],
    );
  }
  if (look.face === 'shades' || look.face === 'glow') return;
  const framed = look.face === 'specs';
  const lashes = look.face === 'lashes' || lips;
  for (const s of sides) {
    if (!framed)
      t.moving('brow', [s * 3.05, 7.98, 6.15], s, () => {
        t.box('brow', s * 3.02, 7.98, 6.15, 2.92, lashes ? 0.49 : 0.68, 0.41, 0.1, s * 0.045);
        if (!t.far) t.box('brow', s * 4.44, 7.85, 6.13, 0.67, 0.53, 0.37, 0.07, -s * 0.46);
      });
    if (t.far) continue;
    const x = s * (framed ? 2.96 : 2.76);
    if (!framed) {
      t.box('white', s * 3.02, 5.87, 6, 2.71, 2.38, 0.12);
      t.box('lash', s * 3.03, 7.05, 6.08, lashes ? 3.28 : 2.8, lashes ? 0.43 : 0.28, 0.15);
      t.box('skinShade', s * 3.1, 4.63, 6.01, 2.18, 0.14, 0.06);
    }
    if (look.face !== 'freckles' && !lips) t.box('cheek', s * 4.08, 3.8, 6.01, 1.65, 0.48, 0.08);
    t.moving('gaze', [x, 5.94, 6.1], s, () => {
      t.box('eye', x, 5.94, 6.1, 1.65, framed ? 1.96 : 2.32, 0.11);
      t.box('lash', x, 6.16, 6.17, 1.23, 1.49, 0.07);
      t.box('irisLight', x, framed ? 5.12 : 4.98, 6.16, 1.29, 0.32, 0.06);
      t.box('eyeShine', x - 0.31, 6.49, 6.23, 0.57, 0.54, 0.09);
      t.box('eyeShine', x + 0.42, 5.62, 6.23, 0.21, 0.21, 0.09);
    });
  }
  if (t.far) return;
  t.moving('eyelids', [0, 7.08, 0], 0, () => {
    for (const s of sides) {
      t.box('skin', s * 3, 5.87, 6.33, 2.83, 2.49, 0.08);
      t.box('lash', s * 3, 4.71, 6.39, 2.76, 0.26, 0.06);
    }
  });
}

/** Printed in the chest plane. Use flat facets to keep the badge on the body's single draw. */
function patch(t: Tailor, look: Look) {
  const mark = look.emblem === 'auto' ? (look.top === 'tee' ? 'cube' : 'none') : look.emblem;
  const visible = look.outerwear === 'none' || (look.outerwear === 'jersey' && (look.top !== 'tank' || !look.jerseyNumber));
  if (mark === 'none' || !visible || look.ragged) return;
  t.part = 'chest';
  const z = look.curvy ? 5.07 : 4.07;
  // The left edge of each band is paired with the right edge above it.
  function stripe(colour: string, y: number, x0: number, x1: number, y2: number, x2: number, x3: number) {
    t.patches.push({
      part: t.part,
      colour,
      points: [
        [x0, y, z],
        [x1, y, z],
        [x3, y2, z],
        [x2, y2, z],
      ],
    });
  }
  if (mark === 'heart') {
    stripe('threadShade', 1.18, -0.36, 0.36, 2.95, -1.94, 1.94);
    stripe('thread', 2.95, -1.94, 1.94, 3.92, -1.94, 1.94);
    stripe('thread', 3.92, -1.94, 0, 4.55, -1.51, -0.48);
    stripe('thread', 3.92, 0, 1.94, 4.55, 0.48, 1.51);
    t.diamond('ivory', -1.1, 3.68, z + 0.05, 0.34);
    return;
  }
  if (mark === 'wings') {
    for (const s of sides)
      for (let i = 0; i < 3; i++) {
        const b = s * (2.66 + i * 0.76);
        const y = 2.16 + i * 0.87;
        const a = s * 1.09;
        const x = b - s * 0.49;
        stripe(i === 2 ? 'thread' : 'stitch', y, Math.min(a, x), Math.max(a, x), y + 0.58, Math.min(a, b), Math.max(a, b));
      }
    t.diamond('thread', 0, 3.31, z + 0.04, 1.5);
    t.diamond('hem', 0, 3.31, z + 0.08, 0.72);
    return;
  }
  if (mark === 'compass') {
    t.diamond('topDark', 0, 2.8, z, 2);
    t.diamond('ivory', 0, 2.8, z + 0.04, 1.64);
    t.box('gloveDark', 0, 2.8, z + 0.1, 0.47, 2.4, 0.08, 0, -0.53);
    t.diamond('trim', 0, 2.8, z + 0.19, 0.44);
    return;
  }
  const r = 2.3;
  const points: P[] = [
    [0, 6, z],
    [r, 4.74, z],
    [r, 2.24, z],
    [0, 1, z],
    [-r, 2.24, z],
    [-r, 4.74, z],
  ];
  const middle: P = [0, 3.54, z];
  if (look.curvy) for (const p of [...points, middle]) p[1] = 3 + (p[1] - 3.54) * 0.7;
  for (const [i, colour] of ['threadShade', 'topDark', 'threadLight'].entries()) {
    const k = 2 * i;
    t.patches.push({ part: t.part, colour, points: [middle, points[(k + 3) % 6], points[(k + 2) % 6], points[k + 1]] });
  }
}

function hat(t: Tailor, look: Look) {
  t.part = 'head';
  if (look.hat === 'brim') {
    const lift = ([x, y, z]: P): P => [x, y + 0.09 * Math.abs(x) + 0.25 * Math.max(0, Math.abs(x) - 8) - 0.032 * z - 0.028 * x, z];
    t.shape(
      ['feltDark', 'trim', 'felt'],
      [
        [9.65, 22, 19, 4],
        [10, 22.7, 19.6, 4],
        [10.34, 22.7, 19.6, 4],
        [10.69, 22, 19, 4],
      ],
      lift,
      'feltDark',
    );
    t.shape(
      ['felt', 'feltEdge', 'felt'],
      [
        [10.1, 14.7, 14.7, 2.7],
        [12.5, 14.7, 14.7, 2.7],
        [16.35, 13.5, 13.5, 2.4],
        [17.21, 12.27, 12, 2],
      ],
    );
    t.shape(
      ['gloveDark', 'glove', 'gloveEdge'],
      [
        [10.9, 15, 15, 2.6],
        [11.29, 15.12, 15.12, 2.5],
        [12.88, 15.12, 15.12, 2.5],
        [13.12, 14.93, 14.93, 2.6],
      ],
    );
    if (!t.far) {
      t.box('brass', 2.9, 12, 7.62, 2.3, 2.3, 0.39, 0.15, Math.PI / 4);
      t.diamond('accentShade', 2.9, 12, 7.84, 1.12);
      t.diamond('accent', 2.9, 12, 7.86, 0.74);
      for (let i = -3; i <= 0; i++) t.box('trim', i * 1.42, 12.06, 7.58, 0.59, 0.24, 0.12);
    }
    t.box('gloveEdge', 7.26, 14.3, 2, 1.18, 6.72, 1.36, 0.26, -0.38, -0.28);
    t.box('trim', 8.41, 17.21, 1.17, 1.2, 2.06, 1.4, 0.26, -0.38, -0.28);
  } else if (look.hat === 'pilot') {
    // Open face, with inset ear cups. A player's expression and hairline remain visible.
    t.shape(
      ['feltDark', 'plate', 'felt'],
      [
        [8.6, 14.64, 14.34, 2.7],
        [9.3, 15.4, 15.2, 2.7],
        [13, 15.2, 14.7, 3],
        [15.34, 11.87, 11.8, 2.3],
      ],
    );
    t.box('felt', 0, 9.36, 6.72, 12.98, 1.18, 4.21, 0.52);
    t.box('accent', 0, 12.39, 7.56, 2.05, 5.65, 0.33, 0.11, 0, -0.08);
    for (const s of sides) {
      t.box('feltDark', s * 6.81, 7.67, -0.75, 2.41, 6.36, 6.46, 0.78);
      t.box('plate', s * 7.69, 7.62, -0.75, 1.54, 4.77, 5.19, 0.63);
      t.box('accent', s * 8.46, 7.62, -0.75, 0.32, 2.95, 3.17, 0.12);
      if (!t.far) t.box('trim', s * 8.65, 7.62, -0.75, 0.11, 0.57, 1.9);
    }
  } else if (look.hat === 'hockey') {
    // Flared brow above the eyes, then a fitted shell. Side guards stop short of the face.
    t.shape(
      ['feltDark', 'feltEdge', 'felt', 'feltEdge'],
      [
        [8.24, 15.55, 15.52, 2.45, 0, -0.13],
        [8.91, 16.24, 16.1, 2.51, 0, -0.12],
        [9.2, 16.18, 15.91, 2.58, 0, -0.21],
        [12.85, 15.92, 15.72, 2.75, 0, -0.39],
        [14.31, 13.22, 12.72, 2.95, 0, -0.51],
      ],
    );
    t.box('feltDark', 0, 6.75, -6.99, 12.3, 3.91, 2.51, 0.97);
    t.box('decal', 0, 10.64, 7.73, 3.12, 1.71, 0.41, 0.16, 0, -0.08);
    for (const s of sides) {
      t.box('felt', s * 7.3, 6.95, -1.78, 2.05, 5.19, 7.41, 0.77);
      t.box('decal', s * 8, 10.92, -0.66, 0.24, 0.97, 9.01, 0.09);
      if (t.far) continue;
      t.box('feltDark', s * 8.38, 6.47, -0.55, 0.27, 2.86, 2.79, 0.1);
      t.box('feltEdge', s * 8.55, 6.53, -0.58, 0.19, 1.89, 1.84, 0.09);
      t.box('feltDark', s * 8.67, 6.55, -0.58, 0.13, 0.86, 0.89);
      t.box('feltEdge', s * 3.17, 14.32, -0.9, 1.43, 0.41, 10.73, 0.19);
      for (const z of [-3.72, 1.12]) t.box('feltDark', s * 1.55, 14.33, z, 0.77, 0.18, 3.12);
      t.box('feltDark', s * 3.82, 11.79, 7.56, 2.72, 0.66, 0.37, 0.12, 0.03 * s, -0.09);
    }
    if (!t.far) {
      t.diamond('felt', 0, 10.64, 7.98, 0.7);
      t.box('decal', 0, 6.66, -8.25, 9.34, 0.7, 0.21);
    }
  } else if (look.hat === 'beanie') {
    t.shape(
      ['felt', 'feltDark', 'felt'],
      [
        [8.35, 15.11, 14.96, 2.45],
        [10.4, 15, 14.82, 2.61],
        [10.92, 14.31, 14.4, 2.61],
        [14.55, 12.95, 12.61, 2.67, 0.46],
      ],
    );
    t.box('trim', -3, 9.46, 7.56, 2.35, 1.55, 0.21);
    t.diamond('felt', -3, 9.46, 7.69, 0.64);
  }
}

// Three bits per row, top first. Merge adjoining pixels into one piece of ink.
const numerals = [
  [7, 5, 5, 5, 7],
  [2, 6, 2, 2, 7],
  [7, 1, 7, 4, 7],
  [7, 1, 7, 1, 7],
  [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7],
  [7, 4, 7, 5, 7],
  [7, 1, 2, 2, 2],
  [7, 5, 7, 5, 7],
  [7, 5, 7, 1, 7],
];

function jerseyPrint(t: Tailor, number: string, z: number) {
  if (!/^\d{1,2}$/.test(number)) return;
  const unit = z < 0 ? 1.12 : 0.86;
  const dx = Math.sign(z) * unit;
  const left = (1 - 4 * number.length) / 2;
  for (let i = 0; i < number.length; i++) {
    const rows = numerals[Number(number[i])];
    for (let row = 0; row < rows.length; row++) {
      const y = (z < 0 ? 3.74 : 3.06) + (1.5 - row) * unit;
      for (let col = 0; col < 3; col++) {
        if (!(rows[row] & (4 >> col))) continue;
        const x0 = (left + 4 * i + col) * dx;
        while (col < 2 && rows[row] & (2 >> col)) col++;
        const x1 = (left + 4 * i + col + 1) * dx;
        t.patches.push({
          part: 'chest',
          colour: 'thread',
          points: [
            [x0, y, z],
            [x1, y, z],
            [x1, y + unit, z],
            [x0, y + unit, z],
          ],
        });
      }
    }
  }
}

function jersey(t: Tailor, look: Look, sh: number) {
  const tank = look.top === 'tank';
  const width = look.build === 'heavy' ? 5.49 : 4.49;
  for (const s of sides) {
    t.part = 'chest';
    t.box('accent', s * 1.68, 6.57, 4.22, 3.94, 0.78, 0.53, 0.16, s * 0.46);
    if (tank) {
      t.box('accent', s * (sh - 2.6), 5.39, 4.11, 0.64, 4.94, 0.36, 0.09, s * 0.12);
      t.box('topShade', s * (sh - 2.08), 1.51, 4.03, 1.12, 3.07, 0.34, 0.09);
    }
    t.part = s > 0 ? 'upperArmL' : 'upperArmR';
    if (tank) {
      if (s < 0) t.box('accent', 0, -3.72, 0, width, 1.6, width, 0.46);
    } else {
      t.shape(
        ['top', 'trim', 'accent', 'top', 'trim'],
        [
          [-5.63, width, width, 0.49],
          [-4.4, width + 0.41, width + 0.41, 0.61],
          [-3.8, width + 0.57, width + 0.57, 0.67],
          [-2.45, width + 0.74, width + 0.74, 0.76],
          [1.14, width + 0.98, width + 1, 0.87],
          [2.21, width - 0.16, width + 0.26, 0.86],
        ],
      );
    }
  }
  if (!t.far) {
    jerseyPrint(t, look.jerseyNumber, -4.12);
    if (tank) jerseyPrint(t, look.jerseyNumber, look.curvy ? 5.12 : 4.12);
  }
}

function accessories(t: Tailor, look: Look, sh: number, depth: number) {
  if (look.top === 'jacket' && look.outerwear === 'none' && !t.far) {
    t.part = 'chest';
    // Returned edges on the cuffs, pockets and buttons along the open jacket.
    const z = look.curvy ? 5.1 : 4.1;
    for (const s of sides) {
      t.box('topDark', s * 4.42, 2.38, z, 2.29, 0.52, 0.26, 0.07, 0.26 * s);
      t.box('trim', s * 4.42, 2.5, z + 0.15, 2.29, 0.17, 0.09, 0, 0.26 * s);
      t.box('brass', s * 4.05, 4.7, z, 0.53, 0.53, 0.19, 0.05);
      t.part = s > 0 ? 'upperArmL' : 'upperArmR';
      t.box('topShade', 0, 1.13, 0, 4.34, 0.85, 4.38, 0.38);
      t.box('trim', 0, 1.38, 0, 4.41, 0.28, 4.43, 0.34);
      t.part = 'chest';
    }
  }
  t.part = 'chest';
  if (look.outerwear === 'poncho') {
    const z = depth + 0.64;
    const w = sh * 2 + 2;
    // A diagonal hem and a narrow gap at each arm. The patterned strip follows the hem.
    t.shape(
      ['outerShade', 'trim', 'hem', 'outerShade', 'top', 'outerEdge'],
      [
        [-3.42, w, 2 * z, 1.33],
        [-2.91, w, 2 * z, 1.33],
        [-2.39, w, 2 * z, 1.33],
        [0.7, w, 2 * z, 1.33],
        [1.19, w, 2 * z, 1.33],
        [6.56, w + 3.3, 2 * z + 0.54, 1.64],
        [8.52, w - 1, 2 * z - 0.49, 1.71],
      ],
      ([x, y, d]) => [x, y - 0.125 * x * Math.max(0, 1 - Math.max(0, y - 1.19) / 7.33), d],
      'hem',
    );
    if (!t.far) {
      for (const s of sides)
        for (let i = -2; i <= 2; i++) {
          const x = (i * (w - 3)) / 5,
            y = -0.84 - 0.125 * x;
          t.diamond('ivory', x, y, s * (z + 0.04), 1.06, s < 0);
          t.diamond('accent', x, y, s * (z + 0.08), 0.7, s < 0);
          t.diamond('trim', x, y, s * (z + 0.12), 0.32, s < 0);
          t.box('trim', x, 1.85 - 0.12 * x, s * (z + 0.098), 1.87, 0.23, 0.17, 0, -0.12);
        }
      t.moving('fringe', [0, -3, 0], 0.082, () => {
        for (const s of sides)
          for (let i = -5; i <= 5; i++) {
            const x = (i * (w - 3)) / 11;
            t.box(i % 2 ? 'trim' : 'ivory', x, -3.72 - 0.125 * x, s * (z - 0.34), 0.51, 1.3 + 0.19 * (i % 3), 0.41);
          }
      });
      t.box('outerShade', 0.43, 5.05, z + 0.64, w - 2.8, 2.92, 1.1, 0.37, 0.14);
      t.box('top', 0.43, 5.66, z + 1, w - 3.11, 2.61, 0.86, 0.31, 0.14);
    }
    t.part = 'hips';
    t.box('gloveDark', 0, 1.27, 0, sh * 1.75 + 2, 2.28, 9.52, 0.75);
    t.box('brass', 0, 1.27, 4.97, 3.71, 2.17, 0.68, 0.3);
    t.diamond('accentShade', 0, 1.27, 5.34, 0.92);
    t.diamond('accent', 0, 1.27, 5.39, 0.57);
  } else if (look.outerwear === 'vest' || look.outerwear === 'plated') {
    const plate = look.outerwear === 'plated';
    for (const s of sides) {
      const x = (sh * 0.5 + 0.48) * s;
      t.part = 'chest';
      t.box('outerShade', x, 3.58, depth - 0.25, sh - 0.5, 8.71, 2.16, 0.47);
      t.box(plate ? 'plate' : 'top', x, 4.16, depth + 0.63, sh - 0.91, 6.95, 1.71, 0.39);
      t.box('accent', x, 5.31, depth + 1.53, sh - 1.41, 0.89, 0.29);
      t.box('topShade', x, 0.92, depth + 1.3, sh - 1.67, 2.58, 1.34, 0.43);
      if (!t.far) {
        t.box(plate ? 'plate' : 'top', x, 1.47, depth + 1.88, sh - 1.54, 0.9, 0.5, 0.14);
        t.box('brass', x, 1.1, depth + 2.09, 0.47, 0.46, 0.22);
        t.box('trim', x - 1, 4.33, depth + 1.51, 1.36, 0.24, 0.27);
      }
      t.part = s > 0 ? 'upperArmL' : 'upperArmR';
      t.shape(
        ['outerShade', plate ? 'plate' : 'top', 'accent'],
        [
          [-2.93, 5.25, 5.76, 0.75],
          [-2.42, 5.66, 6.25, 0.74],
          [0.98, 5.64, 6.26, 0.74],
          [1.79, 4.87, 5.54, 0.61],
        ],
      );
      if (!t.far) t.box('trim', s * 2.86, -0.86, 0, 0.34, 0.58, 3.23);
    }
    t.part = 'chest';
    t.box('outerShade', 0, 3.63, -4.18, sh * 1.7, 8.65, 1.58, 0.61);
    t.box('accent', 0, 4, -5, sh * 1.28, 1.28, 0.36);
  } else if (look.outerwear === 'jersey') {
    jersey(t, look, sh);
  } else if (look.outerwear === 'varsity') {
    t.box('accent', -3.38, 4.83, depth + 0.41, 3.47, 3.91, 1, 0.38);
    t.diamond('trim', -3.38, 4.86, depth + 0.94, 1.32);
    for (const s of sides) {
      t.part = s > 0 ? 'upperArmL' : 'upperArmR';
      for (const y of [-3, -4.5]) t.box('accent', 0, y, 0, 4.49, 0.76, 4.46, 0.35);
    }
  }
  t.part = 'chest';
  if (look.neckwear === 'bowtie') {
    for (const s of sides) t.box('accent', s * 1.36, 6.98, depth + 0.95, 2.41, 1.82, 1.1, 0.25, -s * 0.13);
    t.box('accentShade', 0, 7, depth + 1.3, 1.15, 1.3, 1.25, 0.23);
  } else if (look.neckwear !== 'none') {
    const z = depth + 1.5;
    t.shape(
      ['accentShade', 'accent', 'accentEdge'],
      [
        [6.38, 8, 8, 1.29, 0, 1.2],
        [7.71, 11.15, z * 2, 2.34, 0, 0.51],
        [9.14, 10.91, z * 2 - 0.37, 2.27],
        [9.71, 9.45, z * 2 - 1.56, 2.3],
      ],
    );
    if (look.neckwear === 'bandana') {
      t.box('accentShade', 0, 6.27, z + 0.93, 4.46, 4.48, 1.08, 0.22, 0.79);
      t.box('accent', 0, 6.82, z + 1.31, 4.21, 4.11, 1, 0.22, 0.79);
      t.box('accentEdge', 0.4, 7.02, z + 1.85, 4.18, 0.67, 0.41, 0.15, 0.65);
      t.box('brass', -4.08, 6.62, z + 0.32, 1.91, 1.91, 0.85, 0.17, Math.PI / 4);
      t.diamond('accent', -4.08, 6.62, z + 0.82, 0.84);
    } else {
      t.moving('fringe', [2.21, 7.52, z], 0.1, () => {
        t.box('accent', 2.21, 4.47, z + 1, 3.04, 7.92, 1.09, 0.34, 0.1);
        t.box('trim', 2.45, 1.76, z + 1.51, 3.14, 0.62, 0.4, 0.16, 0.1);
      });
    }
  }
}

/** Bands turn around the outside edge of the block leg. Keep the inside of the stride clear. */
function leg(t: Tailor, look: Look, sign: number, width: number) {
  const side = sign > 0 ? 'L' : 'R';
  const half = width / 2;
  const field = look.outerwear === 'plated' || look.outerwear === 'vest';
  if (look.bottom !== 'skirt') {
    t.part = `upperLeg${side}`;
    if (field) {
      t.box('pantsShade', sign * (half + 0.31), -5.2, -0.15, 1.1, 3.5, 3.7, 0.32);
      t.box('pants', sign * (half + 0.55), -4.2, -0.15, 1.1, 1.32, 3.94, 0.3);
      t.box('brass', sign * (half + 1.1), -4.39, -0.15, 0.16, 0.43, 0.43);
    } else if (look.bottom === 'jeans') {
      t.box('pantsShade', sign * (half - 1.1), -3.32, half, 2.42, 0.69, 0.26, 0, sign * 0.46);
      t.box('seam', sign * (half - 1.1), -3.2, half + 0.16, 2.35, 0.17, 0.11, 0, sign * 0.46);
      t.box('brass', sign * (half - 1.94), -3.62, half + 0.23, 0.35, 0.35, 0.14);
      t.box('pantsShade', 0, -3.9, -half, width - 1, 3.05, 0.54, 0.21);
      t.box('seam', 0, -2.76, -half - 0.31, width - 1, 0.22, 0.13);
    } else if (look.bottom === 'shorts' && look.outerwear === 'jersey') {
      t.box('accent', 0, -7.54, 0, width + 0.32, 0.68, width + 0.37, 0.51);
      t.box('top', sign * (half + 0.11), -4.63, 0, 0.42, 5.23, 2.41, 0.18);
      t.box('accent', sign * (half + 0.33), -4.63, 0.61, 0.15, 5.23, 0.49);
    } else if (look.bottom === 'shorts') {
      t.box('pantsShade', 0, -7.87, 0, width + 0.26, 0.8, width + 0.3, 0.67);
      t.box('seam', sign * (half - 0.9), -4.7, half, 1.98, 0.21, 0.23, 0, 0.58 * sign);
    }
    t.part = `lowerLeg${side}`;
    if (look.outerwear === 'jersey' && look.bottom === 'shorts') {
      const h = look.top === 'tank' ? -3.41 : -0.25;
      t.box('top', 0, (h - 8) / 2, 0, width + 0.19, h + 8, width + 0.21, 0.48);
      t.box('accent', 0, h - 1.05, 0, width + 0.31, 0.85, width + 0.32, 0.53);
      t.box('trim', 0, h - 2.01, 0, width + 0.31, 0.52, width + 0.32, 0.53);
    } else if (field && look.bottom !== 'shorts') {
      t.box('pantsShade', 0, -1.5, 0, width + 0.28, 1.45, width + 0.36, 0.61);
      t.box('gloveDark', 0, -1.31, half + 0.3, width - 0.9, 3.27, 1.29, 0.49);
      t.box('glove', 0, -1.26, half + 0.89, width - 1.27, 2.17, 0.6, 0.24);
      t.box('trim', 0, -1.7, half + 1.21, 1.45, 0.23, 0.17);
    } else if (look.bottom === 'jeans' || look.bottom === 'joggers') {
      t.box('pantsShade', 0, -6.82, 0, width + 0.37, 1.07, width + 0.41, 0.63);
    }
  }
  t.part = `foot${side}`;
  if (look.shoes === 'boots') {
    t.box('shoesShade', sign * 0.5, 0.88, -0.49, width + 1.32, 0.93, width + 1.3, 0.62);
    t.box('brass', sign * (half - 0.3), 0.88, half + 0.24, 1.21, 1.29, 0.28, 0.1);
    t.box('shoes', sign * (half - 0.3), 0.88, half + 0.39, 0.61, 0.57, 0.07);
    t.box('shoesShade', sign * 0.5, -1.35, half + 1.5, width + 0.31, 0.8, 1.34, 0.42);
  } else if (look.shoes === 'sneakers') {
    t.box('shoesShade', sign * 0.5, -0.48, half + 0.22, 2.72, 1.6, 0.8, 0.22, 0, -0.4);
    for (let i = 0; i < 3; i++) t.box('lace', sign * 0.5, 0.02 - i * 0.46, half + 0.48 + i * 0.2, 2.43, 0.23, 0.26, 0.07);
    t.box('accent', sign * (half + 1), -1.02, -0.43, 0.2, 0.59, width - 0.5, 0.06, 0, 0.34);
    t.box('shoesShade', sign * 0.5, -1.92, -0.5, width + 1.1, 0.25, width + 1.21, 0.55);
  }
}

export function detailsFor(look: Look, shoulder: number, depth: number, legWidth: number, longSleeve: boolean, far = false) {
  const t = new Tailor(far);
  for (const sign of sides) {
    hand(t, look, sign, longSleeve);
    if (!far) leg(t, look, sign, legWidth);
  }
  expression(t, look);
  patch(t, look);
  hat(t, look);
  accessories(t, look, shoulder, depth);
  return t;
}
