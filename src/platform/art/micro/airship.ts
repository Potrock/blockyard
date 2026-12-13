import { MicroModel } from './model';
import { steel, navy, teal, gold, brass, cream, wood, timber, bark } from './palette';

const silk = {
  sunrise: [0xee522a, 0xff8129, 0xffb440, 0xb62b23],
  lagoon: [0x056882, 0x0d96a8, 0x59d3c3, 0x104263],
  indigo: [0x393b93, 0x555ec7, 0x9499f7, 0x322759],
};

export interface AirshipOptions {
  fabric?: keyof typeof silk;
  /** Omit the fine seams, deck fixtures and extra rigging for distant views. */
  detail?: boolean;
}

const gilt = 0xffcc5c,
  enamel = 0x147891,
  midnight = 0x112a40;
const boards = [0xd29254, 0xd99c57, 0xcb884c, 0xe6aa63, 0xda9653];
const bow = -17,
  stern = 13;
const half = (z: number) => (z < -10 ? Math.round(5 * Math.sqrt((z - bow) / 7)) : z > 9 ? Math.round(5 - (z - 9) * 0.5) : 5);

function light(m: MicroModel, x: number, y: number, z: number, s = 1) {
  m.box(x, y, z, 0.75 * s, 0.125 * s, 0.75 * s, midnight);
  m.box(x, y + 0.125 * s, z, 0.625 * s, 0.125 * s, 0.625 * s, gold);
  m.box(x, y + 0.25 * s, z, 0.5 * s, 0.625 * s, 0.5 * s, 0xffb535, 0.56);
  m.box(x, y + 0.375 * s, z, 0.56 * s, 0.375 * s, 0.56 * s, 0xfff4a9, 0.86);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) m.box(x + 0.25 * a * s, y + 0.25 * s, z + 0.25 * b * s, 0.125 * s, 0.625 * s, 0.125 * s, steel);
  m.box(x, y + 0.875 * s, z, 0.75 * s, 0.125 * s, 0.75 * s, brass);
  m.box(x, y + s, z, 0.625 * s, 0.125 * s, 0.625 * s, navy);
  m.box(x, y + 1.125 * s, z, 0.25 * s, 0.125 * s, 0.25 * s, gold);
}

function hull(m: MicroModel, fine: boolean) {
  for (let z = bow; z <= stern; z++) {
    const w = half(z),
      length = 2 * w + 1;
    const section = (bottom: number, h: number, width: number, color: number) => {
      if (width > 0) m.box(0.5, bottom, z + 0.5, width, h, 1, color);
    };
    // The planked spine steps down to a steel keel. Keep the long hull
    // stripes unbroken between ribs, even around the curve of the bow.
    section(-1, 1, length, navy);
    section(-0.875, 0.25, length + 0.125, brass);
    section(-0.75, 0.125, length + 0.25, gilt);
    section(-0.25, 0.25, length + 0.125, wood);
    section(-2, 1, length - 2, steel);
    section(-1.75, 0.5, length - 1.75, teal);
    section(-3, 1, length - 4, navy);
    section(-2.875, 0.375, length - 3.75, enamel);
    section(-2.375, 0.125, length - 3.625, gold);
    section(-4, 1, length - 6, timber);
    section(-3.75, 0.375, length - 5.75, wood);
    if (z >= -14 && z <= 11) section(-5, 1, 1, midnight);
    for (const side of [-1, 1]) {
      const outer = 0.5 + (w + 0.5) * side;
      const rail = outer - 0.5 * side;
      if (w >= 2 && z % 4 === 0) {
        const x = outer - side;
        m.box(x, -1.875, z + 0.5, 0.25, 0.75, 0.75, brass);
        m.box(x + 0.125 * side, -1.75, z + 0.5, 0.25, 0.5, 0.5, 0xffdc78, 0.66);
        if (fine) m.box(x + 0.25 * side, -1.625, z + 0.5, 0.125, 0.25, 0.625, 0xfff9d4, 0.87);
      }
      if (w >= 3 && Math.abs(z) % 4 === 2 && fine) {
        m.box(outer, -0.875, z + 0.5, 0.25, 0.75, 0.375, brass);
        m.box(outer + 0.125 * side, -0.625, z + 0.5, 0.125, 0.25, 0.125, gilt);
      }
      if (z >= 8 || Math.abs(z) <= 1) continue;
      m.box(rail, 0, z + 0.5, 0.875, 0.25, 1, navy);
      m.box(rail, 0.25, z + 0.5, 0.5, 0.625, 1, teal);
      m.box(rail, 0.75, z + 0.5, 0.625, 0.125, 1, brass);
      m.box(rail, 0.875, z + 0.5, 0.875, 0.125, 1, gilt);
      if (z % 3 === 0 || z < -10) {
        m.box(rail, 0, z + 0.5, 0.875, 1, 0.375, steel);
        m.box(rail, 0.875, z + 0.5, 1, 0.125, 0.5, wood);
      }
      if (fine && z >= -10) {
        m.box(rail, 0.375, z + 0.5, 0.625, 0.25, 0.75, enamel);
        m.box(rail, 0.375, z + 0.5, 0.75, 0.125, 0.125, gold);
      }
    }
  }
  // The cell centres of the collision hull lie on half metres. Lay long
  // planks on that same deck, stagger their ends and inset a cream walkway.
  for (let z = bow; z <= stern; z++) {
    const w = half(z);
    const width = 2 * w + 1;
    m.box(0.5, -0.25, z + 0.5, width, 0.25, 1, timber);
    for (let x = -w; x <= w; x++) {
      const seam = fine && (z + 2 * x + 40) % 5 === 0;
      const i = Math.abs(17 * x + Math.floor((z + 2 * x) / 5) * 7);
      const c = Math.abs(x) <= 1 ? [0xf6c47d, 0xebb870, 0xf7cf89][i % 3] : boards[i % boards.length];
      m.box(x + 0.5, -0.125, z + 0.5 + (seam ? 0.0625 : 0), fine ? 0.875 : 1, 0.125, seam ? 0.875 : 1, c);
      if (seam) m.box(x + 0.5, -0.125, z + 0.25, 0.125, 0.125, 0.125, brass);
    }
    if (w > 1) for (const s of [-1, 1]) m.box(0.5 + s * 1.5, -0.125, z + 0.5, 0.125, 0.125, 1, gold);
  }
  for (const side of [-1, 1]) {
    for (const z of [-7.5, 6.5, -1.5, 2.5]) {
      const x = 0.5 + 5 * side;
      m.box(x, 0, z, 1, 1, 1, steel);
      for (const y of [0.25, 0.75]) m.box(x, y, z, 1.125, 0.125, 1.125, brass);
      light(m, x, 1, z);
    }
    // Handholds at the two open gangways. The full three metres stay clear.
    for (let i = 0; i < 2; i++) {
      const x = 0.5 + side * (4.25 - 0.75 * i);
      for (const d of [-1, 1]) m.box(x, -0.125, 0.5 + d * (0.25 + i * 0.125), 0.375, 0.125, 0.5, teal);
    }
  }
  light(m, 0.5, 1, -16.5, 1.25);
  // Compass rose flush with the deck.
  m.box(0.5, -0.125, 0.5, 2.5, 0.125, 2.5, navy);
  for (const d of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const w = 1.5 - i * 0.375;
      m.box(0.5, -0.125, 0.5 + d * i * 0.375, w, 0.125, 0.375, d < 0 ? gilt : cream);
      m.box(0.5 + d * i * 0.375, -0.125, 0.5, 0.375, 0.125, w, cream);
    }
  }
  m.box(0.5, -0.125, 0.5, 0.75, 0.125, 0.75, brass);
  m.box(0.5, -0.125, 0.5, 0.375, 0.125, 0.375, 0x40d4c4);
}

function cabin(m: MicroModel, fine: boolean) {
  // The front door opens into a mapped cabin. Windows are real apertures.
  for (let z = 8; z <= stern; z++) {
    const w = half(z);
    for (let x = -w; x <= w; x++) {
      const front = z === 8,
        back = z === stern;
      const edge = Math.abs(x) === w;
      const X = x + 0.5,
        Z = z + 0.5;
      m.box(X, 3, Z, 1, 1, 1, front || edge || back ? navy : timber);
      m.box(X, 3.75, Z, 1, 0.25, 1, boards[Math.abs(x + z) % 5]);
      if (!front && !back && !edge) continue;
      const door = front && !x;
      const window = !door && (front ? Math.abs(x) === 3 : z % 2 === 1);
      if (!door) {
        m.box(X, 0, Z, 1, 1, 1, teal);
        m.box(X, 0.75, Z, 1.125, 0.25, 1.125, gold);
        if (!window) m.box(X, 1, Z, 1, 1, 1, timber);
        if (window && fine) {
          m.box(X, 1.5, Z, 1.125, 0.125, 1.125, brass);
          m.box(X, 1, Z, edge ? 1.125 : 0.125, 1, edge ? 0.125 : 1.125, wood);
        }
      }
      m.box(X, 2, Z, 1, 1, 1, cream);
      m.box(X, 2, Z, 1.125, 0.125, 1.125, timber);
      m.box(X, 2.875, Z, 1.25, 0.25, 1.25, brass);
      m.box(X, 3.125, Z, 1.125, 0.375, 1.125, 0xce4022);
      m.box(X, 3.5, Z, 1.25, 0.125, 1.25, 0xf46c28);
      m.box(X, 3.625, Z, 1.25, 0.125, 1.25, gilt);
      if (!front) {
        m.box(X, 4, Z, 1, 0.25, 1, steel);
        m.box(X, 4.25, Z, 0.5, 0.625, 1, teal);
        m.box(X, 4.875, Z, 0.875, 0.125, 1, gold);
      }
    }
  }
  // Roof deck, stern, canted handrails and a binnacle under the turning wheel.
  for (const s of [-1, 1]) {
    for (const x of [0.625, 1.75, 3.875, 4.875]) {
      m.box(0.5 + s * x, 0, 8, 0.25, 2.875, 0.25, steel);
      m.box(0.5 + s * x, 1, 8, 0.125, 1, 0.375, brass);
    }
    light(m, 0.5 + s * 1.5, 1.25, 7.75, 0.75);
    m.box(0.5 + 3 * s, 4, 13.5, 1, 1, 1, steel);
    light(m, 0.5 + 3 * s, 5, 13.5);
    m.box(0.5 + s, 4, 11.375, 0.875, 0.625, 0.875, navy);
    m.box(0.5 + s, 4.625, 11.375, 1, 0.125, 1, gold);
    m.box(0.5 + s, 4.75, 11.375, 0.625, 0.125, 0.625, 0x133346);
    m.box(0.5 + s, 4.875, 11.375, 0.375, 0.125, 0.375, s > 0 ? 0xff6636 : 0x69ecd1, 0.45);
    if (fine) {
      for (let i = -2; i <= 2; i++) m.box(0.5 + s + i * 0.125, 4.75, 11.75, 0.125, 0.125, 0.125, i === 0 ? gilt : steel);
    }
  }
  m.box(0.5, 2.125, 8, 1.25, 0.75, 0.25, navy);
  m.box(0.5, 2.25, 7.875, 0.5, 0.5, 0.25, gold);
  // A narrow column behind the rim. Only the spindle reaches the hub.
  m.box(0.5, 4, 11, 0.625, 0.25, 0.625, navy);
  m.box(0.5, 4.25, 11, 0.5, 0.125, 0.5, brass);
  m.box(0.5, 4.375, 11, 0.25, 0.625, 0.25, steel);
  m.box(0.5, 4.625, 11, 0.375, 0.125, 0.375, gold);
  m.box(0.5, 4.875, 11.25, 0.125, 0.125, 0.5, brass);
  // Three metre-high steps under the real stair colliders.
  for (let step = 1; step <= 3; step++) {
    const x = -0.5 - step;
    m.box(x, 0, 7.5, 1, step, 1, bark);
    for (let h = 0; h < step; h++) {
      m.box(x, h + 0.125, 7.5, 1, 0.75, 1.125, teal);
      m.box(x, h + 0.375, 7.5, 1, 0.25, 1.25, navy);
    }
    m.box(x, step - 0.25, 7.5, 1, 0.25, 1.125, wood);
    m.box(x, step - 0.25, 7.5, 1, 0.125, 1.25, gilt);
  }
  if (!fine) return;
  m.box(0.5, 2.75, 10.5, 0.875, 0.375, 0.875, 0xffe688, 0.9);
  m.box(-1.5, 0, 11.5, 1, 1, 1, timber);
  for (let j = 0; j < 6; j++) m.box(-1.875 + j * 0.15, 0.125, 11, 0.125, 0.75 - (j % 3) * 0.125, 0.125, [0x9d3b27, cream, teal][j % 3]);
  m.box(2.5, 0, 11.5, 1, 1, 1, bark);
  m.box(2.5, 0.75, 11.5, 1, 0.25, 1, wood);
  m.box(2.5, 1, 11.5, 0.875, 0.125, 0.75, cream);
  m.box(2.375, 1, 11.5, 0.5, 0.125, 0.5, 0x489e98);
}

function rig(m: MicroModel, fine: boolean) {
  for (const z of [-8.5, 4.5]) {
    for (const side of [-1, 1]) {
      const x = 0.5 + 4 * side;
      // The spar takes up the full footprint of its collision post at the base.
      m.box(x, 0, z, 0.75, 13, 0.75, bark);
      m.box(x, 0, z, 0.5, 12, 0.875, wood);
      m.box(x, 0, z, 0.875, 12, 0.5, timber);
      for (const y of [0, 3.75, 7.75, 10.5]) {
        m.box(x, y, z, 1, 0.75, 1, navy);
        m.box(x, y + 0.125, z, 1.125, 0.125, 1.125, gold);
        m.box(x, y + 0.5, z, 1.125, 0.125, 1.125, brass);
      }
      if (fine) {
        for (let i = 0; i < 3; i++) m.box(x, 0.875 + i * 0.25, z, 0.9375, 0.125, 1.125, 0xeaad57);
        for (const t of [-1, 1]) {
          m.box(x + side * 0.375, 1.875, z + t * 0.25, 0.125, 1.5, 0.125, gold);
          m.box(x, 3, z + t * 0.5, 0.375, 0.5, 0.25, gilt);
          m.box(x, 3.125, z + t * 0.625, 0.25, 0.25, 0.125, 0xffec91, 0.55);
          // Rope stays outboard of the walkable gangways.
          m.line(x, 7.875, z, x + side * 0.75, 12.75, z + 4 * t, 0.125, timber);
          m.line(x + side * 0.25, 4.25, z, x + side * 1.75, 12.75, z + 1.5 * t, 0.125, brass);
        }
      }
      for (let i = 0; i < 6; i++) {
        m.box(x - side * (0.5 + i * 0.5), 8.5 + i * 0.5, z, 0.75, 1.5, 0.625, midnight);
        m.box(x - side * (0.5 + i * 0.5), 8.5 + i * 0.5, z, 0.5, 0.375, 0.75, brass);
      }
    }
    m.box(0.5, 10.875, z, 9.5, 0.625, 1, navy);
    m.box(0.5, 10.625, z, 8, 0.25, 0.75, timber);
    for (let i = -1; i <= 1; i++) {
      m.box(0.5 + 2 * i, 9.75, z, 0.125, 1.5, 0.125, brass);
      light(m, 0.5 + 2 * i, 8.75, z);
    }
  }
  // A string of signal pennants over each gangway.
  for (const side of [-1, 1]) {
    const x = 0.5 + side * 4;
    let previous = 7.625;
    for (let i = 0; i < 13; i++) {
      const y = 7.625 - 1.375 * Math.sin(((i + 1) * Math.PI) / 13);
      const z = -8 + i;
      m.line(x, previous, z - 0.5, x, y, z + 0.5, 0.125, bark);
      previous = y;
      if (!fine && i % 2) continue;
      const c = [0xf95425, gilt, cream, enamel][i % 4];
      for (let j = 0; j < 3; j++) m.box(x, y - 0.25 - j * 0.25, z, 0.125, 0.25, 0.75 - 0.25 * j, c);
    }
  }
}

function envelope(m: MicroModel, fabric: keyof typeof silk, fine: boolean) {
  const [hull, sun, sunlit, shade] = silk[fabric];
  const radius = (y: number, z: number) => {
    const r = 1 - ((z + 2) / 15) ** 2 - ((y - 16) / 5) ** 2;
    return Math.round(Math.sqrt(Math.max(0, r)) * 26) / 4;
  };
  // Stepped, stitched gores. The side medallion follows the inflated
  // surface rather than sitting on a flat plaque in front of the fabric.
  const step = fine ? 0.5 : 0.75;
  for (let i = 0; i < 30 / step; i++) {
    const z = -17 + (i + 0.5) * step,
      dz = Math.abs(z + 2);
    const n = fine ? 20 : 12,
      h = 10 / n;
    for (let j = 0; j < n; j++) {
      const y = 11 + (j + 0.5) * h,
        dy = y - 16;
      let r = radius(y, z);
      if (!r) continue;
      const band = Math.abs(dz - 10.25) < 0.5 || Math.abs(dz - 6.75) < 0.5;
      let color = dy > 2 ? sunlit : dy >= 0 ? sun : dy >= -2.5 ? hull : shade;
      if (dy < -3.5) color = teal;
      if (dy < -4.25) color = navy;
      if (dz >= 13) color = navy;
      else if (dz >= 12 || band || (dy < -3 && dy >= -3.5)) color = gold;
      else if (dz > 7 && dz < 10) color = dy >= 0 ? cream : 0xffdfad;
      const rib = band || Math.abs(dz - 12.25) < 0.26;
      if (rib) r += 0.125;
      // Winged compass in the livery of the forward gangway.
      if (dz <= 6 && Math.abs(dy) < 3.25) {
        const d = Math.hypot(dz, dy);
        if (d <= 3) {
          color = gold;
          r += 0.125;
        }
        if (d <= 2.625) color = navy;
        if (d <= 2.5 && (Math.min(dz, Math.abs(dy)) <= 0.3 || dz + Math.abs(dy) < 1.6)) color = cream;
        if (d < 0.85) color = gold;
        if (dz > 2.75 && dy < 1.5 && dy >= -1.5 && dz < 4.9 + dy && j % 2 === 0) color = cream;
      }
      m.box(0.5, y - h / 2, z, 2 * r, h, step, color);
      if (fine && ((i % 6 === 2 && Math.abs(dy) < 3.75 && dz > 4.5) || (i % 9 === 2 && dy >= 3.75))) {
        for (const side of [-1, 1])
          m.box(0.5 + r * side, y - h / 2, z, 0.25, h, 0.125, color === cream ? 0xf2c990 : color === navy ? steel : shade);
      }
    }
  }
  // Fin edges, stabilizers, nose badge and the sling underneath.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const z = 8 + i,
        h = 0.75 + Math.min(i, 5) * 0.375;
      m.box(0.5, 18, z, 0.875, h + 1.5, 1, i >= 5 ? gold : navy);
      m.box(0.5, 19.5 + h, z, 1, 0.25, 1, gilt);
      m.box(0.5 + side * (4 + i * 0.25), 15.75, z, 5 - i * 0.25, 0.5, 1, i >= 5 ? cream : teal);
      m.box(0.5 + side * (6.375 + i * 0.125), 15.625, z, 0.25, 0.75, 1, gold);
    }
    m.box(0.5 + side * 0.5, 20.25, 12, 0.25, 0.5, 2, cream);
  }
  m.box(0.5, 15, -17, 2, 2, 0.5, brass);
  m.box(0.5, 15.25, -17.25, 1.5, 1.5, 0.25, gold);
  m.box(0.5, 15.625, -17.5, 0.75, 0.75, 0.25, cream, 0.62);
  m.box(0.5, 10.5, -2, 2, 1, 15, navy);
  m.box(0.5, 10.375, -2, 1.5, 0.25, 15, brass);
  for (let z = -7; z <= 3; z += 2) {
    m.box(0.5, 10.25, z, 1, 0.25, 1, midnight);
    m.box(0.5, 10.125, z, 0.5, 0.25, 0.5, 0xffe284, 0.72);
  }
}

/** A walkable airship skin. The deck is at y=0, its centre line x=.5,
 * the bow z=-17. The roof deck is at y=4. All coordinates are in metres. */
export function airship({ fabric = 'sunrise', detail = true }: AirshipOptions = {}) {
  const m = new MicroModel(8);
  hull(m, detail);
  cabin(m, detail);
  rig(m, detail);
  envelope(m, fabric, detail);
  return m;
}

/** An eight-spoke hardwood helm. Rotate around the local Z axis. */
export function airshipWheel() {
  const m = new MicroModel(32);
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4,
      x = Math.cos(a),
      y = Math.sin(a);
    m.line(0, -0.05, 0, x * 0.75, y * 0.75 - 0.05, 0, 0.096, wood);
    for (const r of [0.3, 0.62]) m.box(r * x, r * y - 0.078, 0, 0.156, 0.156, 0.156, brass);
    m.box(0.76 * x, 0.76 * y - 0.078, 0, 0.156, 0.156, 0.156, i === 2 ? 0xff6232 : timber);
  }
  for (let i = 0; i < 48; i++) {
    const t = (Math.PI * i) / 24,
      x = 0.5 * Math.cos(t),
      y = 0.5 * Math.sin(t);
    m.box(x, y - 0.063, 0, 0.125, 0.125, 0.125, bark);
    m.box(x, y - 0.04, 0, 0.08, 0.08, 0.156, i % 6 === 0 ? gold : wood);
  }
  m.box(0, -0.156, 0, 0.312, 0.312, 0.219, steel);
  m.box(0, -0.125, 0, 0.25, 0.25, 0.281, gold);
  m.box(0, -0.063, 0, 0.126, 0.126, 0.343, 0x17b3b2, 0.45);
  return m;
}

/** Four swept blades with brass tips. Spin through local +Z at the stern. */
export function airshipRotor() {
  const m = new MicroModel(12);
  for (let j = 0; j < 4; j++) {
    const a = (Math.PI * j) / 2,
      x = Math.cos(a),
      y = Math.sin(a);
    for (let i = 0; i < 13; i++) {
      const r = 0.5 + i * 0.25,
        offset = 0.25 - (i * i) / 220;
      const w = i === 12 ? 0.375 : i < 3 ? 0.5 : 0.875;
      const cx = x * r - y * offset,
        cy = y * r + x * offset;
      const h = j % 2 ? 0.35 : w;
      m.box(cx, cy - h / 2, 0, j % 2 ? w : 0.35, h, 0.25, i >= 11 ? gilt : i >= 9 ? navy : wood);
      if (i < 9) m.box(cx, cy - 0.125, 0, 0.25, 0.25, 0.35, i < 3 ? brass : 0xf1b063);
    }
  }
  m.box(0, -0.625, 0, 1.25, 1.25, 0.5, navy);
  m.box(0, -0.5, 0, 1, 1, 0.75, brass);
  m.box(0, -0.25, 0, 0.5, 0.5, 1, cream, 0.52);
  return m;
}
