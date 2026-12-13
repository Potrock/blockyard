import { MicroModel } from './model';
import { cream, white, gardenNoise } from './palette';

/** Plant multiple sprigs and creepers into one mesh at an island's edge. */
export class Garden {
  readonly noise: ReturnType<typeof gardenNoise>;
  constructor(
    readonly model: MicroModel,
    seed = 888,
  ) {
    this.noise = gardenNoise(seed);
  }
  tuft(x: number, y: number, z: number, size = 1, blossom = false) {
    const m = this.model,
      { pick, integer: ri } = this.noise;
    const set = pick([
      [0x3f842f, 0x79ad36, 0xc5d64c],
      [0x246d41, 0x439a49, 0x80c04d],
      [0x668b26, 0x98ad37, 0xe1c443],
    ]);
    for (let i = -2; i <= 2; i++) {
      let n = ri(2, 4),
        sx = x + i * size * 0.041,
        sz = z + size * ri(-3, 3) * 0.045;
      m.box(sx, y, sz, 0.065 * size, n * 0.045 * size, 0.063 * size, set[0]);
      m.box(sx + 0.036 * i * size, y + (n - 1) * 0.045 * size, sz, 0.072 * size, 0.09 * size, 0.071 * size, set[1]);
      m.box(sx + 0.056 * i * size, y + (n + 1) * 0.045 * size, sz, 0.0625 * size, 0.068 * size, 0.063 * size, set[2]);
    }
    if (blossom) {
      const h = (ri(8, 13) / 32) * size;
      m.box(x, y, z, 0.045, h, 0.045, 0x457235);
      const hue = pick([cream, white, white, 0xffb634, 0xff663d]);
      m.box(x, y + h, z, 0.219, 0.0625, 0.094, hue);
      m.box(x, y + h, z, 0.094, 0.0625, 0.19, hue);
      m.box(x, y + h + 0.062, z, 0.093, 0.063, 0.093, 0xffac21);
    }
  }

  /** Arching blades, from the cool green centre to the lime growing ends. */
  fern(x: number, y: number, z: number, size = 1) {
    const { integer, sample, pick } = this.noise;
    const tones = pick([
      [0x265b37, 0x307339, 0x4b9843, 0x8fc444],
      [0x255d42, 0x357537, 0x649c32, 0xb9d357],
      [0x1a5745, 0x216f45, 0x398a4b, 0x6eba57],
    ]);
    const phase = sample() * Math.PI;
    const m = this.model;
    for (let i = 0; i < 6; i++) {
      const angle = phase + (i * Math.PI) / 3;
      const u = Math.cos(angle) * size,
        v = Math.sin(angle) * size;
      const h = (integer(4, 7) / 16) * size;
      m.box(x + 0.125 * u, y, z + 0.125 * v, 0.216 * size, h, 0.216 * size, tones[0]);
      m.box(x + 0.25 * u, y + h - 0.125 * size, z + 0.25 * v, 0.25 * size, 0.25 * size, 0.25 * size, tones[1]);
      m.box(x + 0.375 * u, y + h + 0.0625 * size, z + 0.375 * v, 0.25 * size, 0.188 * size, 0.25 * size, tones[2]);
      m.box(x + 0.53 * u, y + h + 0.125 * size, z + 0.53 * v, 0.188 * size, 0.125 * size, 0.188 * size, tones[3]);
      m.box(x + 0.625 * u, y + h + 0.0625 * size, z + 0.625 * v, 0.125 * size, 0.125 * size, 0.125 * size, tones[2]);
    }
  }

  /** Low spreading ground cover. Offset the tops to leave a scalloped, shaded edge. */
  moss(x: number, y: number, z: number, size = 1) {
    const { pick, sample } = this.noise;
    const tones = pick([
      [0x457735, 0x63962c, 0x78ae3c, 0x9cc641],
      [0x386f36, 0x548e34, 0x74a335, 0x97b630],
    ]);
    for (let i = 0; i < 5; i++) {
      const a = x + Math.cos(i * 2.4) * i * 0.088 * size,
        b = z + Math.sin(i * 2.4) * i * 0.074 * size;
      const r = (0.56 - i * 0.052) * size,
        h = (0.156 + sample() * 0.125) * size;
      this.model.box(a, y, b, r, h, r * 0.88, tones[0]);
      this.model.box(a, y + h, b, r * 0.88, 0.125 * size, r * 0.75, tones[(i % 2) + 1]);
      this.model.box(a + 0.0625 * size, y + h + 0.125 * size, b, r * 0.56, 0.063 * size, r * 0.5, tones[(i % 2) + 2]);
    }
  }

  /** axis 0 hangs over a Z edge, 1 over an X edge. Length is in pairs of leaves. */
  vine(x: number, y: number, z: number, axis: 0 | 1, len: number, outward = 1) {
    const m = this.model,
      { pick } = this.noise;
    const hue = pick([
      [0x498e36, 0x73a939, 0xa7c944],
      [0x2c7440, 0x419744, 0x7bb638],
    ]);
    for (let j = 0; j < len; j++) {
      let lateral = Math.round(Math.sin(j * 0.66) * 2) / 32,
        t = (j % 2 ? 1 : -1) * 0.094;
      m.box(x + (axis ? 0 : lateral), y - j * 0.094, z + (axis ? lateral : 0), 0.0625, 0.16, 0.063, 0x446530);
      const a = x + (axis ? outward * 0.065 : lateral + t),
        c = z + (axis ? lateral + t : outward * 0.065);
      m.box(a, y - j * 0.094, c, 0.155, 0.125, 0.155, hue[j % 3]);
      m.box(a, y - j * 0.094 - 0.0625, c, 0.094, 0.188, 0.094, hue[(j + 1) % 3]);
    }
  }
}
