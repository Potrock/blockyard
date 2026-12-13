import type { PalmPose } from '../api/client/view';
import type { GloveStyle } from './look';
import { gloveBack, Tailor } from './tailoring';

/**
 * The first-person hand (reflected over X for the left). The wrist is the origin, fingers extend
 * down -Y and curl into +Z. The thumb opposes the index on the -X side. Distances
 * share the body rig's design units so the cuff overlaps the base through a wrist bend.
 */
export function palm(gloves: GloveStyle, pose?: PalmPose) {
  const t = new Tailor(false);
  t.part = 'handR';
  const wrapped = gloves === 'wraps';
  const covered = gloves !== 'bare';
  const tips = !covered || wrapped || gloves === 'fingerless';
  const leather = covered && !wrapped;
  const main = covered ? 'glove' : 'skin';
  const shade = covered ? 'gloveShade' : 'skinShade';
  const edge = covered ? 'gloveEdge' : 'skinLight';
  const joint = leather ? 'gloveDark' : 'skinShade';
  const finger = leather ? main : 'skin';
  const tip = tips ? 'skin' : main;

  // The heel is narrower and deeper than the metacarpals. The little finger
  // sits slightly closer to the wrist and its side of the palm rolls in.
  t.shape(
    [shade, main, main, shade],
    [
      [-3.96, 4.28, 1.86, 0.46, -0.16, 0.06],
      [-3.45, 4.72, 2.46, 0.54, -0.04, 0.03],
      [-1.84, 4.56, 2.93, 0.62],
      [-0.32, 3.56, 3.18, 0.62],
      [0.85, 3.24, 3.09, 0.48],
    ],
  );
  gloveBack(t, gloves);
  if (!covered) {
    // Low ridges on the back of the bare hand break up the silhouette
    // when the fingers roll out of sight, especially during a sprint.
    for (let i = 0; i < 4; i++) {
      const x = [-1.66, -.54, .56, 1.61][i];
      const y = [-3.13, -3.27, -3.12, -2.86][i];
      const z = [-.99, -1.1, -1.05, -.97][i];
      t.box('skin', x, y, z, .93, 1.13, .66, .31, .055 * x, -.14);
      t.box('skinLight', x, y - .12, z - .32, .5, .33, .08, .036, .055 * x, -.14);
    }
  }

  if (pose === 'support' || pose === 'tray') {
    // Under a wide base, spread the thumb outside the palm and flatten
    // the contact patches at +1.46. Small props keep their cupped grip.
    const flat = pose === 'tray';
    t.shape([tip, tip, finger, main, main, shade], [
      [-4.65, 1.1, 1.06, .32, flat ? -3.49 : -3.04, flat ? .93 : 1.93],
      [-4.37, 1.39, 1.45, .4, flat ? -3.52 : -3.16, flat ? .735 : 1.77],
      [-3.31, 1.55, 1.53, .42, flat ? -3.24 : -3.07, flat ? .68 : 1.31],
      [-2.29, 1.86, 1.77, .47, -2.54, flat ? .52 : .82],
      [-1.28, 2.24, 2.14, .5, -1.88, flat ? .39 : .43],
      [-.28, 1.78, 1.92, .47, -1.19, .22],
    ]);
    for (let i = 0; i < 4; i++) {
      const x = [-1.76, -.56, .62, 1.72][i], w = [1.19, 1.18, 1.14, 1][i];
      const reach = [6.92, 7.22, 6.78, 5.98][i];
      const lift = [2.32, 2.04, 1.97, 2.1][i];
      t.shape([tip, tip, finger, main, main], [
        [-reach, w * .71, .91, .24, x * 1.17, flat ? 1.005 : lift],
        [.35 - reach, w * .96, 1.31, .28, x * 1.17, flat ? .805 : lift - .23],
        [-reach * .78, w, 1.31, .33, x * 1.1, flat ? .76 : 1.04],
        [-3.72, w, 1.76, .4, x, flat ? .52 : .33],
        [-2.97, w, 1.6, .39, x * .95, flat ? .55 : .08],
      ]);
    }
    return t;
  }

  if (pose) {
    // Side-on, local -X is up and -Y points away from the player. The heel
    // and the four fingers take the weight on the outside of the object.
    // Only the thumb crosses the near face. Its outline is one continuous
    // sweep from the web to the pad, including on bare hands.
    const block = pose === 'block';
    const end = block ? -2.88 : -1.21;
    t.shape(
      [main, main, finger, tip, tip],
      [
        [-.51, 1.93, 2.11, .54, -1.34, 1.21],
        [.62, 2.31, 2.42, .52, -1.82, 1.28],
        [1.48, 2.04, 2.17, .48, -2.09, 1.39],
        [2.24, 1.8, 1.87, .46, block ? -2.46 : -1.88, 1.5],
        [block ? 3.09 : 3.62, 1.62, 1.69, .43, end, 1.58],
        [block ? 3.39 : 3.96, 1.23, 1.29, .34, end - (block ? .06 : -.04), 1.76],
      ],
      ([x, y, z]) => [x, -z, y],
    );
    if (tips) t.box('skinLight', end + (block ? .12 : -.18), -.681, block ? 2.72 : 3.22, .88, .15, .77, .14, 0, .077);
    if (leather) t.box(edge, -2.15, -.47, 1.67, 1.19, .33, .47, .13, .07, .08);
    for (let i = 0; i < 4; i++) {
      const x = [-1.73, -.56, .59, 1.68][i];
      const w = [1.17, 1.16, 1.11, 1][i];
      if (block) {
        // Flat against the sides, with the pads turned slightly inward.
        const reach = [6.9, 7.27, 6.78, 5.93][i];
        t.shape([tip, tip, finger, main], [
          [-reach, w * .74, .77, .23, x, 1.06],
          [ .24 - reach, w * .93, 1.16, .29, x, .9],
          [-4.94, w, 1.44, .32, x, .47],
          [-3.64, w, 1.82, .4, x, .05],
          [-2.82, w, 1.57, .33, x * .9, .08],
        ]);
      } else {
        // Close round a narrow vertical stem. The knuckles and tips stay
        // on the far side of the shaft, opposite the thumb.
        const roll = (i - 1.5) * .085;
        const size = [1.05, 1.09, 1, .85][i];
        t.box(finger, x, -3.84, .56, w, 2.52, 1.76, .4, .012 * x, -.55);
        t.box(finger, x, -4.59, 2.13, w * .98, 2.62, 1.55, .35, 0, -1.52);
        t.shape([finger, finger, tip, tip, tip], [
          [-4.86, w * .86, 1.3, .32, x, 3.09],
          [-3.86, w, 1.69, .37, x, 3.67 - roll],
          [-2.94, w, 1.5, .32, x, 3.9 - roll],
          [-2.31, w * .98, 1.67, .34, x, 3.52 - roll],
          [-2.38 + .91 * size, w * .98, 1.67, .36, x * .98, 2.73],
          [-2.42 + 1.22 * size, w * .74, 1.12, .29, x * .97, 2.59],
        ]);
      }
    }
    return t;
  }

  for (let i = 0; i < 4; i++) {
    const x = [-1.82, -0.58, 0.66, 1.8][i];
    const y = [-3.66, -3.81, -3.63, -3.24][i];
    const z = [-0.08, -0.15, -0.04, 0.19][i];
    const w = [1.18, 1.2, 1.1, 1][i];
    const length = [1, 1.04, 0.94, 0.79][i];
    const spread = [-0.123, -0.028, 0.066, 0.169][i];
    // Each successive link folds around its own local hinge, then follows
    // all the previous ones. Keep the seams overlapped even in a loose fist.
    function link(j: 0 | 1 | 2, a: number, b: number, c: number) {
      const l = [1.65, 1.13, 0.95][j] * length;
      const curl = [0.07, 0.43, 0.82][j] + i * 0.104;
      const dx = Math.sin(spread) * l;
      const dy = -Math.cos(spread) * Math.cos(curl) * l;
      const dz = Math.cos(spread) * Math.sin(curl) * l;
      const size = w * (1 - j * 0.069);
      const colour = j === 0 ? finger : tip;
      const thickness = size * (j === 0 ? 1.23 : 1.08);
      const band = j === 0 ? joint : tips ? 'skinShade' : shade;
      t.box(band, a, b, c, size * 0.96, 0.65, thickness, 0.26, spread, -curl);
      t.box(colour, a + dx * .5, b + dy * .5, c + dz * .5, size, l + .22, thickness, .27, spread, -curl);
      if (!j && leather) {
        t.box(gloves === 'padded' ? 'plate' : edge, a, b - 0.39, c - 0.71, size * .8, .81, .26, .12, spread, -curl);
      }
      if (j < 2) {
        const next = (j + 1) as 1 | 2;
        t.moving('digit', [a + dx, b + dy, c + dz], 0, () => link(next, a + dx, b + dy, c + dz), { bend: next });
      } else if (tips) {
        const nail = thickness * .5;
        t.box('skinLight', a + dx * .55, b + dy * .55 - Math.sin(curl) * nail,
          c + dz * .55 - Math.cos(curl) * nail, size * .62, l * .64, .1, .045, spread, -curl);
      }
    }
    t.moving('digit', [x, y, z], 1.04 + 0.045 * i, () => link(0, x, y, z));
  }
  // Offset the thumb base from the finger row, leaving a visible web and tip.
  t.moving('digit', [-1.46, -0.93, 0.16], 0.54, () => {
    t.box(shade, -1.79, -1.67, 0.22, 1.91, 2.66, 2.36, 0.49, -0.52, -0.26);
    t.box(main, -2.27, -2.06, 0.29, 1.72, 2.54, 2.06, 0.46, -0.57, -0.34);
    t.box(finger, -2.89, -2.99, 0.88, 1.46, 1.31, 1.68, 0.4, -0.26, -0.48);
    if (leather) t.box(edge, -2.88, -3.12, 0.93, 1.55, 0.23, 1.74, 0.32, -0.26, -0.48);
    t.box(tip, -3.02, -3.56, 1.22, 1.35, 1.62, 1.49, 0.39, -0.05, -0.62);
    if (tips) t.box('skinLight', -3.09, -3.88, 0.73, 0.77, 0.71, 0.18, 0.08, -0.04, -0.62);
  });
  return t;
}
