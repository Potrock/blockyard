import type { GloveStyle } from './look';
import { Tailor } from './tailoring';

/**
 * The right hand seen from the player's eyes. The wrist is the origin, fingers extend
 * down -Y and curl into +Z. The thumb opposes the index on the -X side. Distances
 * share the body rig's design units so the cuff overlaps the base through a wrist bend.
 */
export function palm(gloves: GloveStyle) {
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
  if (leather) {
    // Reinforced back, bound edges and a coloured pull tab on the wrist.
    t.box('gloveDark', 0, -1.98, -1.31, 3.94, 2.5, 0.42, 0.2, 0.035, -0.1);
    t.box(main, 0, -1.98, -1.47, 3.62, 2.22, 0.35, 0.15, 0.035, -0.1);
    for (const x of [-1, 0, 1]) {
      t.box('gloveDark', x, -2.1, -1.64, 0.54, 1.36, 0.18, 0.08, x * 0.1, -0.1);
      t.box(gloves === 'padded' ? 'plate' : edge, x, -2.1, -1.73, 0.36, 1.15, 0.16, 0.07, x * 0.1, -0.1);
    }
    t.box('trim', 0.1, -1.28, -1.79, 0.86, 0.18, 0.09);
    for (const x of [-1.55, 1.55]) for (let i = 0; i < 4; i++) t.box('trim', x, -1.36 - 0.43 * i, -1.68 + 0.042 * i, 0.09, 0.21, 0.07);
  } else if (wrapped) {
    for (let i = 0; i < 3; i++) t.box(i === 1 ? edge : main, 0, -0.95 - 0.85 * i, -1.23, 4.05, 0.77, 0.62, 0.28, 0.1 - 0.1 * i, -0.1);
  }

  for (let i = 0; i < 4; i++) {
    const x = [-1.82, -0.58, 0.66, 1.8][i];
    const y = [-3.66, -3.81, -3.63, -3.24][i];
    const z = [-0.08, -0.15, -0.04, 0.19][i];
    const w = [1.18, 1.2, 1.1, 1][i];
    const length = [1, 1.04, 0.94, 0.79][i];
    const spread = [-0.16, -0.035, 0.088, 0.21][i];
    // Three bevelled links. Each fingertip follows a tighter arc than its base.
    t.moving('digit', [x, y, z], 1.25 + 0.056 * i, () => {
      let a = x,
        b = y,
        c = z;
      for (let j = 0; j < 3; j++) {
        const l = [1.55, 1.14, 0.91][j] * length;
        const curl = [0.1, 0.62, 1.08][j] + i * 0.138;
        const dx = Math.sin(spread) * l;
        const dy = -Math.cos(spread) * Math.cos(curl) * l;
        const dz = Math.cos(spread) * Math.sin(curl) * l;
        const size = w * (1 - j * 0.083);
        const colour = j === 0 ? finger : tip;
        const thickness = size * (j === 0 ? 1.27 : 1.06);
        const band = j === 0 ? joint : tips ? 'skinShade' : shade;
        t.box(band, a, b, c, size * 0.94, 0.62, thickness * 0.97, 0.25, spread, -curl);
        t.box(colour, a + dx * 0.5, b + dy * 0.5, c + dz * 0.5, size, l + 0.21, thickness, 0.26, spread, -curl);
        if (!j && leather) {
          t.box(gloves === 'padded' ? 'plate' : edge, a, b - 0.27, c - 0.71, size * 0.79, 0.73, 0.26, 0.11, spread, -curl);
        }
        a += dx;
        b += dy;
        c += dz;
      }
    });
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
