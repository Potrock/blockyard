import { Micro, MicroModel } from '@platform/art';
import { course, type Landing } from '../course';

const { brass, cream, gold, navy, oak, red, steel, teal, timber } = Micro.colors;
const signs = [
  '111/101/101/101/111',
  '010/110/010/010/111',
  '111/001/111/100/111',
  '111/001/111/001/111',
  '101/101/111/001/001',
  '111/100/111/001/111',
  '111/100/111/101/111',
  '111/001/010/010/010',
  '111/101/111/101/111',
  '111/101/111/001/111',
];

/** Number faces the approaching runner. Flush with the rim so the block edge is unambiguous. */
export function sign(stage: number) {
  const m = new MicroModel();
  m.box(0, -0.875, 2.53, 1.44, 0.75, 0.125, steel);
  m.box(0, -0.813, 2.61, 1.313, 0.625, 0.0625, teal);
  for (const s of [-1, 1]) {
    m.box(s * 0.56, -0.72, 2.656, 0.0625, 0.44, 0.063, gold);
    m.box(s * 0.78, -0.69, 2.53, 0.125, 0.375, 0.125, brass);
  }
  const number = String(stage + 1).padStart(2, '0');
  for (let d = 0; d < 2; d++) {
    const rows = signs[Number(number[d])].split('/');
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === '1')
          m.box(((d * 4 + i - 3) * 3) / 32, -0.25 - ((j + 1) * 3) / 32, 2.656, 3 / 32, 3 / 32, 0.0625, cream, 0.1);
    });
  }
  return m;
}

function chevron(m: MicroModel, x: number, z: number, width: number, paint: number, glow = 0) {
  for (let i = -8; i <= 8; i++)
    m.box(x + (i * width) / 16, 0, z + (Math.abs(i) * width) / 42, width / 16, 1 / 32, width / 8, paint, glow);
}

/** One brass frame per resting island. The enamel arrows point down its new heading. */
export function checkpoint() {
  const m = new MicroModel();
  for (const s of [-1, 1]) {
    // Two rings and a pair of ivory strips framing the exit.
    m.box(s * 1.47, 0, 0, 0.094, 1 / 32, 3.03125, steel);
    m.box(0, 0, s * 1.47, 3.03125, 1 / 32, 0.094, steel);
    m.box(2.41 * s, 0, 0, 0.125, 1 / 32, 4.94, gold);
    m.box(0, 0, 2.41 * s, 4.94, 1 / 32, 0.125, gold);
    m.box(s * 1.31, 0, -1.94, 0.1875, 1 / 32, 0.78, cream);
    for (const t of [-1, 1]) {
      m.box(s * 1.96, 0, t * 1.96, 0.59, 1 / 32, 0.59, navy);
      m.box(s * 1.96, 1 / 32, t * 1.96, 0.375, 1 / 32, 0.375, brass);
      m.box(s * 1.96, 2 / 32, t * 1.96, 0.25, 1 / 32, 0.25, cream, 0.32);
      m.box(s * 2.42, -0.88, t * 2.42, 0.281, 0.81, 0.281, steel);
      for (const h of [-0.85, -0.26]) m.box(s * 2.42, h, t * 2.42, 0.32, 0.1, 0.32, gold);
    }
    m.box(s * 1.47, -1.375, 0, 0.25, 0.375, 3.22, teal);
    m.box(0, -1.375, s * 1.47, 3.22, 0.375, 0.25, teal);
    m.box(s * 1.5, -1.313, 0, 0.25, 0.125, 3.25, gold);
    m.box(0, -1.313, s * 1.5, 3.25, 0.125, 0.25, gold);
  }
  chevron(m, 0, -0.93, 1.94, navy);
  chevron(m, 0, -0.18, 1.94, navy);
  m.box(0, 0, -2.375, 2.44, 1 / 32, 0.188, red);
  return m;
}

/** A few fasteners on the walking plane. All brackets hang below its edge. */
function panel(m: MicroModel, x: number, y: number, z: number, pad: Landing) {
  const w = pad.width / 2,
    d = pad.depth / 2;
  const beam = pad.block === 'flight_beam';
  const hot = pad.block === 'flight_post';
  const spring = pad.block === 'flight_spring';
  const walk = pad.block === 'flight_walk';
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const a = x + s * (w - 0.15625),
        b = z + t * (d - 0.15625);
      m.box(a, y, b, 0.125, 1 / 32, 0.125, beam || hot ? steel : gold);
      if (!spring) {
        m.box(x + s * (w - 0.07), y - 0.92, z + t * (d - 0.07), 0.1875, 0.56, 0.1875, steel);
        m.box(x + s * (w - 0.07), y - 0.81, z + t * (d - 0.07), 0.25, 0.1875, 0.25, beam ? timber : navy);
        m.box(x + s * (w - 0.07), y - 0.78, z + t * (d - 0.07), 0.28, 0.094, 0.28, hot ? brass : 0x72848b);
      }
    }
  for (const s of [-1, 1]) {
    if (beam) {
      if (w > d) m.box(x, y, z + s * (d - 0.08), w * 2, 1 / 32, 0.094, timber);
      else m.box(x + s * (w - 0.08), y, z, 0.094, 1 / 32, d * 2, timber);
      for (const t of [-1, 1]) {
        if (w > d) m.box(x + s * (w - 0.375), y - 0.93, z + d * t, 0.25, 0.87, 0.094, steel);
        else m.box(x + w * t, y - 0.93, z + s * (d - 0.375), 0.094, 0.87, 0.25, steel);
      }
    } else if (hot) {
      m.box(x + w * s, y - 0.56, z, 0.125, 0.125, 0.78, brass);
      m.box(x, y - 0.56, z + d * s, 0.78, 0.125, 0.125, brass);
    } else if (walk) {
      m.box(x, y, z + s * (d - 0.19), w * 2 - 0.7, 1 / 32, 0.094, cream);
      for (let j = 0; j < 6; j++) m.box(x + j - 2.5, y, z + s * (d - 0.375), 0.38, 1 / 32, 0.12, oak);
    } else if (!spring) {
      const piping = pad.block === 'flight_step' || pad.block === 'flight_ledge' ? 0x55b6b2 : 0xff9d58;
      m.box(x, y - 0.23, z + d * s, 2 * w - 0.25, 0.063, 0.063, piping);
      m.box(x + w * s, y - 0.23, z, 0.063, 0.063, 2 * d - 0.25, piping);
    }
  }
  if (spring) {
    // Both launch stages travel toward +Z. Keep the markings inside the pad itself.
    for (let i = -1; i <= 1; i++)
      for (const s of [-1, 1])
        for (let j = -4; j <= 4; j++)
          m.box(x + i + j / 16, y, z + s * 0.156 - Math.abs(j) / 32, 0.0625, 1 / 32, 0.125, 0x9affee, 0.3);
    for (const s of [-1, 1]) {
      m.box(x, y, z + s * 0.436, 2.94, 1 / 32, 0.094, navy);
      m.box(x, y, z + s * 0.375, 2.375, 1 / 32, 1 / 32, 0x56e4dd, 0.22);
    }
  }
}

/** Brass collars and a louvred window, centred on the illuminated metre of each post. */
function signal(m: MicroModel, x: number, y: number, z: number) {
  for (const h of [-4, -3.78, -0.25, 1, 1.875]) {
    m.box(x, y + h, z, 1.188, 0.125, 1.188, steel);
    m.box(x, y + h + 0.03125, z, 1.25, 0.063, 1.25, gold);
  }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) m.box(x + s * 0.5, y - 0.125, z + t * 0.5, 0.125, 1.25, 0.125, steel);
    for (const h of [0.25, 0.688]) {
      m.box(x, y + h, z + s * 0.531, 1.063, 0.063, 0.063, brass);
      m.box(x + s * 0.531, y + h, z, 0.063, 0.063, 1.063, brass);
    }
  }
  m.box(x, y - 1.063, z, 1.063, 0.75, 1.063, red);
  m.box(x, y - 0.875, z, 1.125, 0.188, 1.125, cream);
  m.box(x, y + 2, z, 1.125, 0.094, 1.125, navy);
  m.box(x, y + 2.094, z, 0.75, 0.09375, 0.75, teal);
}

export function landings(stage: number) {
  const m = new MicroModel();
  const origin = course.stages[stage].spawn;
  for (const pad of course.landings)
    if (pad.stage === stage) panel(m, pad.x - origin.x, pad.y - origin.y, pad.z - origin.z, pad);
  course.blueprints[stage].forEach((x, y, z, block) => {
    if (block === 'flight_signal') signal(m, x + 0.5 - origin.x, y - origin.y, z + 0.5 - origin.z);
  });
  return m;
}

/** Break the glare on the lava into glowing seams. The hot liquid below is still the
 * world's own animated lava, with a surface one eighth below the top of its cell. */
export function magma() {
  const m = new MicroModel();
  const { spawn } = course.stages[3];
  const tones = [0xff9820, 0xf26912, 0xe14310, 0xbd2911, 0xa42318];
  course.blueprints[3].forEach((x, y, z, block) => {
    if (block !== 'lava') return;
    const u = x - spawn.x,
      v = z - spawn.z,
      h = y - spawn.y + 0.875;
    // Sample in stage coordinates so the currents flow across the one-metre cell seams.
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const a = u + (i + 0.5) / 4,
          b = v + (j + 0.5) / 4;
        const wave =
          Math.sin(2.65 * a + Math.sin(b * 2.8)) + Math.cos(2.5 * b + Math.sin(a * 2.6)) + 0.32 * Math.sin(4 * (a + b));
        const t = Math.abs(wave);
        if (t < 0.085) continue;
        const band = Math.min(4, Math.floor(t * 2.1));
        m.box(a, h, b, 0.25, band > 2 ? 0.0625 : 0.03125, 0.25, tones[band], 0.24 - band * 0.04);
      }
  });
  return m;
}
