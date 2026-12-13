import { MicroModel } from './model';
import { steel, navy, teal, brass, red, cream, wood, timber, bark } from './palette';

const silks = {
  harbor: [teal, red, 0x0d6179, 0xd9441b],
  ember: [0xb64128, 0xffb430, 0x9c3622, 0xe8952f],
  lagoon: [0x137e83, 0xef8e2e, 0x146f79, 0xce6624],
  indigo: [0x3d4d85, 0xe85b35, 0x32426f, 0xcd4937],
};

/** From the base of the wicker basket to the crown. Omit the fine stitching for distant views. */
export function balloon(silk: keyof typeof silks = 'harbor', detailed = true) {
  const m = new MicroModel();
  const [body, stripe, seam, hem] = silks[silk];
  // Stitched canvas gores are stepped solids. Every seam follows the hull.
  const radii = [5, 6, 7, 8, 10, 11, 12, 13, 14, 14, 15, 15, 15, 15, 15, 15, 14, 14, 13, 12, 11, 10, 9, 7, 5, 3];
  // At a distance the small stitches disappear first. Keep the colour boundaries and
  // the same outline, with half as many rings and wider steps around the circumference.
  for (let t = 0; t < radii.length;) {
    const r = radii[t],
      y = 2.25 + t * 0.1875;
    const c = t === 0 ? navy : t < 7 ? body : t < 9 ? stripe : t === 9 ? 0xfbb644 : t > 23 ? body : cream;
    const layers = !detailed && t + 1 < radii.length && ![0, 6, 8, 9, 23].includes(t) ? 2 : 1;
    const R = r * 0.15625;
    const slices = detailed ? r : Math.ceil(r / 2);
    // Overlap the ribs inside the fabric to keep the seams flush.
    for (let i = 0; i < slices; i++) {
      const w = (Math.round(Math.sqrt(slices * slices - (i + 0.48) ** 2)) * R) / slices;
      m.box(0, y, 0, 2 * w, layers * 0.1875, ((i + 1) * 2 * R) / slices, c);
    }
    t += layers;
    if (!detailed) continue;
    for (let j = 0; j < 12; j++) {
      const theta = (j * Math.PI) / 6;
      const x = Math.sin(theta) * R,
        z = Math.cos(theta) * R;
      const rib = c === cream ? 0xe6d0a4 : c === body ? seam : c === stripe ? hem : navy;
      m.box(x, y, z, 0.094, 0.1875, 0.094, rib);
      if (t % 5 === 4) m.box(x, y + 0.065, z, 0.115, 0.06, 0.12, c);
    }
  }
  m.box(0, 7.125, 0, 0.688, 0.125, 0.688, steel);
  m.box(0, 0, 0, 1.59, 0.1875, 1.46, 0x8e4d27);
  for (let i = 0; i < 5; i++) {
    m.box(0, 0.1875 + i * 0.156, 0, 1.53, 0.148, 1.375, i % 2 ? 0xc67d3c : 0xe19c50);
    if (detailed)
      for (const s of [-1, 1])
        for (let j = -3; j <= 3; j++) {
          m.box(0.175 * j, 0.1875 + i * 0.156, s * 0.694, 0.12, 0.14, 0.063, (i + j) % 2 ? 0xd7944b : 0xf1b261);
        }
  }
  m.box(0, 0.94, 0, 1.656, 0.094, 1.5, timber);
  m.box(0, 1.03, 0, 1.6875, 0.078, 1.5625, wood);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      m.box(s * 0.74, 0, t * 0.68, 0.125, 1.125, 0.125, bark);
      m.box(s * 0.74, 0.77, t * 0.68, 0.156, 0.125, 0.15, brass);
      m.line(s * 0.6875, 1.06, t * 0.61, s * 1.42, 3.87, t * 1.35, detailed ? 0.0625 : 0.15625, 0x614129);
      m.box(s * 0.5, 1, t * 0.409, 0.0625, 1.31, 0.063, steel);
    }
  m.box(0, 1.29, 0, 0.56, 0.094, 0.56, steel);
  m.box(0, 1.4, 0, 0.32, 0.72, 0.32, 0xffa121, 0.32);
  m.box(0, 1.44, 0, 0.44, 0.38, 0.44, 0xffea64, 0.32);
  m.box(0, 2.11, 0, 1.17, 0.16, 1.16, navy);
  for (const s of [-1, 1]) for (let t = 0; t < 3; t++) m.box(0.51 * s, 1.54 + t * 0.216, 0, 0.076, 0.055, 0.9, brass);

  return m;
}
