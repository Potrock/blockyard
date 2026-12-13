import { Micro, MicroModel } from '@platform/art';

const { brass, cream, gold, oak, red, steel, stone, timber, turf, white, wood } = Micro.colors;

/** Local +Z is the hanging face of the island, -Z is the first jump. */
export function wing(m: MicroModel, z: number, y = 0, ink = white) {
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 3 + i; k++)
        m.box(s * (0.209 + i * 0.09 + k * 0.17), y, z + 0.47 - i * 0.31 - k * 0.033, 0.1875, 1 / 32, 0.174, ink);
  for (let j = 0; j < 6; j++) m.box(0, y, z + 0.59 - j * 0.14, 0.14 + j * 0.045, 1 / 32, 0.1875, ink);
}

export function deck() {
  const m = new MicroModel();
  const { pick } = new Micro.Garden(m, 42).noise;
  // Quartered deck, countersunk studs, a single ivory inlay two strides ahead of spawn.
  for (let j = 0; j < 24; j++) {
    const z = -4.5 + (j + 0.5) * 0.375;
    m.box(0, -0.03125, z, 3.25, 0.0625, 0.34375, pick([0x12607a, 0x10647d, 0x105f77, 0x145d76]));
    for (const s of [-1, 1]) m.box(1.5 * s, 0.03125, z, 0.0625, 0.03125, 0.0625, 0x71979c);
  }
  wing(m, -2.94, 0.03125);
  m.box(0, 0.03125, -4.4375, 3.25, 0.03125, 0.125, red);

  // Treads on the backboard echo the course climbing out of the clouds.
  for (let j = 0; j < 7; j++) m.box(0, -1.75 + j * 0.25, 4.53, 3.3, 0.25, 0.13, j % 2 ? 0x115373 : 0x125a74);
  m.box(0, -1.83, 4.5, 3.85, 0.16, 0.38, steel);
  // Uneven stone beds extend the stepped underside up behind the tie beams.
  for (let i = -7; i <= 7; i++) {
    const h = (9 - Math.abs(i)) * 0.094 + pick([0.125, 0.375, 0.563]);
    const z = pick([3.688, 3.81, 3.94]);
    m.box(i * 0.438, -1.69 - h, z, 0.47, h + 0.156, 0.94, pick([0x85818a, 0x89868a, 0x76788b]));
    m.box(i * 0.438, -1.75 - h, z - 0.25, 0.44, 0.25, 0.75, 0x60687c);
  }
  for (let j = 0; j < 5; j++) {
    const x = -1.25 + j * 0.51;
    m.box(x, -1.45 + j * 0.236, 4.626, 0.54, 0.109, 0.0625, red);
    if (j < 4) m.box(x + 0.21, -1.36 + j * 0.236, 4.626, 0.109, 0.15, 0.0625, red);
  }
  for (const s of [-1, 1]) {
    m.box(s * 1.82, -0.21, 0, 0.41, 0.23, 9.25, timber);
    for (let j = 0; j < 6; j++) {
      const z = -3.75 + j * 1.5;
      m.box(s * 1.82, 0, z, 0.41, 0.125, 1.475, j % 2 ? oak : 0xe29b53);
      m.box(s * 1.66, 0.125, z, 0.0625, 0.03125, 1.44, 0xf7bf72);
      for (const i of [-1, 1]) m.box(1.82 * s, 0.125, z + i * 0.57, 0.09375, 0.03125, 0.09375, brass);
    }
    for (const h of [-0.46, -1.36]) {
      m.box(2.9 * s, h, 4.53, 2, 0.22, 0.32, wood);
      m.box(3.68 * s, h - 0.035, 4.55, 0.15, 0.28, 0.345, timber);
      m.box(3.68 * s, h + 0.05, 4.742, 0.094, 0.094, 0.094, brass);
    }
    m.box(s * 1.82, -1.875, 4.5, 0.41, 1.975, 0.43, wood);
    m.box(s * 1.72, -1.75, 4.718, 0.063, 1.68, 0.0625, oak);
    for (const h of [-1.655, -0.185]) {
      m.box(s * 1.82, h, 4.531, 0.5, 0.25, 0.47, steel);
      for (const k of [-1, 1]) m.box(s * 1.82 + k * 0.125, h + 0.085, 4.797, 0.09375, 0.09375, 0.09375, 0xb8aba1);
    }
  }
  return m;
}

/** A separate verge on either side so the grass blades don't subdivide the whole island. */
export function verge(side: number) {
  const m = new MicroModel();
  const plants = new Micro.Garden(m, side > 0 ? 719 : 1202);
  const { integer, sample, pick } = plants.noise;
  const rock = [0x85818a, 0x757789, 0x73768a, 0x676e81, 0x89868a];
  for (let i = 0; i < 9; i++) {
    const z = i - 4;
    m.box(2.31 * side, -0.125, z, 0.63, 0.157, 1, pick(turf));
    for (let j = 0; j < 5; j++) {
      const t = z + j * 0.1875 - 0.375;
      m.box(4.5 * side, -0.4 - integer(0, 3) / 16, t, 0.25, 0.28, 0.25, pick(stone));
      if (sample() < 0.75) m.box(4.5 * side, -0.17, t, 0.25, 0.2, 0.25, pick(turf));
      const depth = integer(6, 13) / 8;
      m.box(4.375 * side, -depth, t, 0.46, depth - 0.68, 0.25, pick(rock));
    }
    for (let n = 0; n < 9; n++)
      m.box(
        side * (2.22 + sample() * 2.08),
        0,
        z + integer(-6, 6) / 16,
        integer(3, 7) / 16,
        1 / 32,
        integer(2, 5) / 16,
        pick(turf),
      );
    if (i % 3 !== 1) plants.vine(side * 4.63, 0, z + sample() * 0.7 - 0.35, 1, integer(7, 18), side);
  }
  for (let i = 0; i < 54; i++) {
    const x = side * (2.23 + sample() * 2.09),
      z = -3.18 + sample() * 7.4;
    if (i % 4) plants.tuft(x, 0, z, 0.86 + sample() * 0.76, i % 3 === 0);
    else {
      m.box(x, 0.03125, z, 0.28, 0.125, 0.25, pick(stone));
      m.box(x + 0.03, 0.15625, z, 0.14, 0.0625, 0.156, pick(stone));
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = side * (2.125 + 0.25 * i);
    m.box(x, -0.19, 4.49, 0.25, 0.22, 0.25, pick(turf));
    m.box(x, -0.63, 4.48, 0.25, 0.42, 0.26, pick(stone));
    const depth = integer(12, 18) / 8;
    m.box(x, -depth, 4.23, 0.25, depth - 0.59, 0.625, pick(rock));
    if ([1, 7, 9].includes(i)) plants.vine(x, 0, 4.65, 0, integer(6, 16));
  }
  return m;
}

/** A stepped cloth edge, stitched ivory hoist and two bronze collars. */
export function pennant() {
  const m = new MicroModel();
  m.box(0, 1.94, 0, 0.31, 0.25, 0.31, steel);
  m.box(0, 2.16, 0, 0.156, 2.65, 0.156, timber);
  for (const h of [2.16, 2.4, 3.875, 4.56]) m.box(0, h, 0, 0.22, 0.125, 0.22, gold);
  m.box(0, 4.68, 0, 0.31, 0.25, 0.31, gold);
  m.box(0, 4.93, 0, 0.19, 0.09, 0.19, cream);
  for (let j = 0; j < 35; j++) {
    const t = j / 34,
      fold = Math.sin(t * Math.PI * 2);
    const x = (j + 1) / 8,
      y = 2.53 + t * 0.65 + fold * 0.08;
    const dye = [0xf05020, 0xfa632b, 0xf75920, 0xd53814, 0xe83b13][Math.floor(j / 7)];
    m.box(x, y, fold * 0.18, 0.125, 1.34 - t * 0.92, 0.125, j === 3 || j === 4 ? cream : dye);
  }
  return m;
}
