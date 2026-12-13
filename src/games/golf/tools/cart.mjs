/**
 * The golf cart's models: two-tone enamel on a graphite frame, stitched seats and a bag rack.
 * One mesh and one draw per canopy colour. In blocks: 1.56 wide, 2.8 long, 2.38 tall,
 * its origin the middle of its underside, its front toward -z. Written to `models/cart_<colour>.glb`.
 *
 *   node src/games/golf/tools/cart.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { png, writeGlb } from './voxel.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

export const CANOPIES = {
  green: [52, 150, 72],
  blue: [44, 96, 196],
  red: [200, 52, 44],
  yellow: [232, 190, 48],
  purple: [128, 72, 180],
  orange: [230, 128, 40],
  cyan: [40, 170, 184],
  black: [40, 42, 46],
};

function cart(canopy) {
  const palette = {
    body: [251, 242, 212],
    pearl: [255, 253, 240],
    cocoa: [95, 54, 44],
    piping: [247, 197, 121],
    gold: [250, 177, 52],
    stop: [237, 53, 54],
    signal: [255, 147, 32],
    shade: canopy.map((x) => Math.round(x * .61)),
    stripe: canopy.map((x) => Math.round(x * .66 + 83)),
    trim: [50, 64, 71],
    seat: [180, 95, 46],
    tyre: [25, 30, 39],
    hub: [170, 172, 176],
    post: [210, 212, 214],
    canopy,
    bag: [38, 72, 80],
    club: [200, 204, 210],
    dash: [60, 62, 66],
    light: [255, 244, 200],
  };
  const COLOURS = Object.keys(palette);
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const texU = (name) => (COLOURS.indexOf(name) + 0.5) / COLOURS.length;
  const quad = (a, b, c, d, n, col) => {
    const base = pos.length / 3;
    for (const p of [a, b, c, d]) {
      pos.push(...p);
      nor.push(...n);
      uv.push(Math.round(texU(col) * 65535), 32768);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const tri = (a, b, c, col) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const base = pos.length / 3;
    for (const p of [a, b, c]) {
      pos.push(...p);
      nor.push(n[0] / l, n[1] / l, n[2] / l);
      uv.push(Math.round(texU(col) * 65535), 32768);
    }
    idx.push(base, base + 1, base + 2);
  };
  /** A box, its faces outward; `chamfer` bevels its top edges in. */
  const box = (x0, y0, z0, x1, y1, z1, col, chamfer = 0) => {
    const c = chamfer;
    const t = [
      [x0 + c, y1, z0 + c],
      [x1 - c, y1, z0 + c],
      [x1 - c, y1, z1 - c],
      [x0 + c, y1, z1 - c],
    ];
    const m = [
      [x0, y1 - c, z0],
      [x1, y1 - c, z0],
      [x1, y1 - c, z1],
      [x0, y1 - c, z1],
    ];
    const b = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ];
    quad(t[0], t[3], t[2], t[1], [0, 1, 0], col);
    quad(b[0], b[1], b[2], b[3], [0, -1, 0], col);
    // Sides: -z, +x, +z, -x.
    const sides = [
      [0, 1, [0, 0, -1]],
      [1, 2, [1, 0, 0]],
      [2, 3, [0, 0, 1]],
      [3, 0, [-1, 0, 0]],
    ];
    for (const [i, j, n] of sides) {
      quad(b[i], m[i], m[j], b[j], n, col);
      if (c > 0) tri(m[i], t[i], t[j], col), tri(m[i], t[j], m[j], col);
    }
  };
  /** A cylinder along x (a wheel), faces outward. */
  const wheel = (cx, cy, cz, r, w, color, sides = 12) => {
    const ring = (x) => Array.from({ length: sides }, (_, k) => [x, cy + Math.cos((k / sides) * Math.PI * 2) * r, cz + Math.sin((k / sides) * Math.PI * 2) * r]);
    const a = ring(cx - w / 2);
    const b = ring(cx + w / 2);
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      const ang = ((k + 0.5) / sides) * Math.PI * 2;
      quad(a[k], a[k1], b[k1], b[k], [0, Math.cos(ang), Math.sin(ang)], color);
      tri([cx + w / 2, cy, cz], b[k], b[k1], color);
      tri([cx - w / 2, cy, cz], a[k1], a[k], color);
    }
  };
  /** An upright cylinder (the bag), faces outward. */
  const can = (cx, y0, cz, r, h, col, sides = 10) => {
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2;
      const a1 = ((k + 1) / sides) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r];
      const p1 = [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r];
      const q0 = [p0[0], y0 + h, p0[2]];
      const q1 = [p1[0], y0 + h, p1[2]];
      const am = (a0 + a1) / 2;
      quad(p0, q0, q1, p1, [Math.cos(am), 0, Math.sin(am)], col);
      tri([cx, y0 + h, cz], q1, q0, col);
    }
  };

  // The rim is in the same tilted plane as cartVehicle.rider. Ring sections
  // have a broad, flat outside, a narrow inside and a square cross-section.
  const steeringWheel = () => {
    const point = (i, r, d) => {
      const a = i * Math.PI / 8, x = Math.cos(a) * r, v = Math.sin(a) * r;
      return [-.27 + x, 1.225 + .8 * v + .6 * d, -.41 - .6 * v + .8 * d];
    };
    const ring = (i) => [point(i,.155,.021), point(i,.197,.021), point(i,.197,-.021), point(i,.155,-.021)];
    for (let i = 0; i < 16; i++) {
      const p = ring(i), q = ring(i + 1);
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4;
        const color = i === 3 || i === 4 ? 'gold' : 'tyre';
        tri(p[j], p[k], q[k], color);
        tri(p[j], q[k], q[j], color);
      }
    }
    box(-.455, 1.208, -.428, -.085, 1.242, -.394, 'trim');
    box(-.322, 1.176, -.453, -.218, 1.27, -.373, 'hub', .014);
    box(-.298, 1.206, -.374, -.242, 1.248, -.359, 'gold');
    for (let i = 0; i < 5; i++) {
      box(-.309, .959 + i * .047, -.666 + i * .046, -.231, 1.05 + i * .047, -.576 + i * .046, 'trim');
    }
  };

  // Chassis, tread, flared fenders and inset hubcaps.
  box(-.615, .245, -1.32, .615, .409, 1.33, 'tyre');
  box(-.66, .344, -1.31, .66, .444, 1.32, 'trim');
  for (const s of [-1, 1]) {
    const x = .63 * s;
    for (const z of [-.88, .9]) {
      wheel(x, .277, z, .277, .235, 'tyre');
      wheel(x + .112 * s, .277, z, .188, .03, 'trim');
      wheel(x + .132 * s, .277, z, .143, .037, 'hub', 10);
      wheel(x + .151 * s, .277, z, .073, .018, 'shade', 8);
      box(x - .117, .533, z - .32, x + .117, .64, z + .32, 'body', .04);
      box(x - .087, .626, z - .25, x + .087, .664, z + .25, 'canopy');
    }
    box(x - .1, .307, -.56, x + .1, .41, .571, 'shade', .019);
    box(x - .09, .41, -.55, x + .09, .446, .56, 'trim');
    for (let j = 0; j < 4; j++) box(x - .072, .443, -.493 + .087 * j, x + .072, .46, -.468 + .087 * j, 'hub');
  }

  // Cream fairing, deep green inlay, pinstripe, headlamps and bumpers.
  box(-.648, .415, -1.34, .648, .684, -.655, 'shade', .03);
  box(-.675, .64, -1.35, .675, .943, -.64, 'body', .086);
  box(-.534, .933, -1.232, .534, .964, -.772, 'pearl', .028);
  box(-.69, .348, -1.407, .69, .468, -.923, 'trim', .02);
  box(-.45, .356, -1.419, .45, .394, -1.382, 'hub');
  box(-.32, .682, -1.367, .32, .827, -1.348, 'trim');
  for (const y of [.705, .771]) box(-.27, y, -1.38, .27, y + .02, -1.367, 'hub');
  box(-.074, .677, -1.393, .074, .829, -1.38, 'canopy');
  box(-.032, .717, -1.4, .032, .788, -1.393, 'gold');
  box(-.675, .437, .52, .675, .848, 1.331, 'body', .035);
  box(-.686, .438, .52, .686, .574, 1.343, 'canopy');
  box(-.694, .354, .973, .694, .461, 1.41, 'trim', .017);
  box(-.59, .827, .478, .59, .881, 1.266, 'trim', .02);
  for (const s of [-1, 1]) {
    const x = s * .486;
    box(x - .134, .674, -1.382, x + .134, .831, -1.33, 'trim', .017);
    box(x - .109, .697, -1.401, x + .109, .812, -1.366, 'light', .01);
    box(x - .043, .532, -1.352, x + .043, .585, -1.334, 'signal');
    box(x - .123, .588, 1.33, x + .123, .79, 1.377, 'trim', .018);
    box(x - .105, .605, 1.365, x + .105, .727, 1.391, 'stop');
    box(x - .105, .738, 1.369, x + .105, .77, 1.387, 'signal');
    box(x - .09, .383, 1.409, x + .09, .411, 1.42, 'hub');
  }
  // Registration plaque.
  box(-.227, .532, 1.335, .227, .757, 1.369, 'shade', .011);
  box(-.202, .55, 1.36, .202, .738, 1.377, 'light');
  for (let i = 0; i < 3; i++) box(-.14 + .096 * i, .593, 1.376, -.067 + .096 * i, .627 + .036 * i, 1.388, 'shade');

  // Two padded seats, contrast piping and grab rails.
  box(-.594, .412, -.125, .594, .682, .57, 'body', .04);
  box(-.597, .568, -.123, .597, .627, .565, 'canopy');
  for (const side of [-1, 1]) {
    const x = .284 * side, rail = .591 * side;
    box(x-.272, .653, -.152, x+.272, .811, .359, 'cocoa', .038);
    box(x-.268, .723, -.155, x+.268, .812, .355, 'seat', .038);
    box(x-.254, .707, -.157, x+.254, .728, .354, 'piping');
    box(x-.274, .775, .264, x+.274, 1.311, .426, 'cocoa', .038);
    box(x-.266, .823, .232, x+.266, 1.324, .394, 'seat', .039);
    box(x-.226, 1.221, .225, x+.226, 1.246, .234, 'piping');
    box(x-.232, 1.185, .425, x+.232, 1.219, .438, 'piping');
    for (const z of [.014, .24]) box(rail-.026, .569, z-.024, rail+.026, .95, z+.024, 'trim');
    box(rail-.037, .916, -.021, rail+.037, 1.004, .273, 'cocoa', .025);
    for (const z of [-.776, .63]) {
      box(rail-.029, .813, z-.034, rail+.029, 2.274, z+.034, 'trim');
      box(rail-.037, .83, z-.041, rail+.037, 1.069, z+.041, 'hub', .008);
      box(rail-.036, 2.102, z-.041, rail+.036, 2.249, z+.041, 'gold');
    }
    // Mirrors and amber side lamps.
    box(rail-.092, 1.6, -.819, rail+.092, 1.725, -.748, 'shade', .018);
    box(rail-.073, 1.621, -.75, rail+.073, 1.706, -.737, 'hub');
    box(rail-.058, .717, -.654, rail+.058, .785, -.619, 'signal');
  }
  box(-.554, .86, -.851, .554, 1.018, -.643, 'trim', .039);
  box(-.425, .966, -.782, -.132, 1.075, -.635, 'tyre', .025);
  box(.075, .909, -.653, .464, .982, -.636, 'hub');
  steeringWheel();

  // Short, striped sun roof above the tallest cap. Keep the open rear in view.
  box(-.732, 2.186, -.966, .732, 2.246, .884, 'shade');
  box(-.802, 2.235, -1.067, .802, 2.303, 1.007, 'body', .025);
  box(-.79, 2.294, -1.057, .79, 2.38, .997, 'canopy', .055);
  for (const side of [-1, 1]) {
    const x = side * .59;
    box(x - .055, 2.379, -.981, x + .055, 2.392, .92, 'stripe');
    box(x - .013, 2.392, -.98, x + .013, 2.397, .92, 'body');
  }

  // Leather carrier on the passenger side, plus a tied-down wicker cooler.
  box(-.574, .862, .497, .557, .909, 1.255, 'cocoa');
  box(-.522, .909, .657, .014, 1.223, 1.175, 'canopy', .028);
  box(-.537, 1.192, .644, .029, 1.298, 1.188, 'body', .04);
  box(-.304, 1.126, 1.174, -.213, 1.228, 1.208, 'gold');
  box(-.478, .954, 1.175, -.03, .99, 1.184, 'stripe');
  const bx = .306;
  can(bx, .9, .957, .204, .796, 'bag');
  for (const [base, h, c] of [[.906, .07, 'cocoa'], [1.013, .047, 'gold'], [1.53, .037, 'body'], [1.605, .09, 'cocoa']]) {
    can(bx, base, .957, .22, h, c);
  }
  can(bx, 1.692, .957, .173, .013, 'tyre');
  box(.159, 1.069, 1.088, .454, 1.339, 1.253, 'seat', .042);
  box(.184, 1.248, 1.217, .425, 1.274, 1.268, 'piping');
  box(.286, 1.206, 1.261, .327, 1.283, 1.281, 'gold');
  for (const [dx, dz, top, cover] of [[-.11, -.033, 1.911, 'hub'], [.03, -.086, 2.054, 'canopy'], [.102, .04, 1.986, 'body'], [-.051, .085, 1.838, 'hub']]) {
    const x = bx + dx, z = .957 + dz;
    box(x-.014, 1.702, z-.014, x+.014, top, z+.014, 'club');
    box(x-.06, top-.037, z-.046, x+.079, top+.092, z+.046, cover, .02);
    box(x-.05, top-.015, z+.045, x+.068, top+.014, z+.052, 'gold');
  }

  const tex = { w: COLOURS.length, h: 1, px: new Uint8Array(COLOURS.length * 4) };
  COLOURS.forEach((c, i) => tex.px.set([...palette[c], 255], i * 4));
  const mr = { w: COLOURS.length, h: 1, px: new Uint8Array(COLOURS.length * 4) };
  COLOURS.forEach((c, i) => mr.px.set([0, c === 'hub' || c === 'club' || c === 'post' ? 90 : c === 'canopy' || c === 'body' ? 150 : 235, c === 'hub' || c === 'club' ? 200 : 0, 255], i * 4));
  return writeGlb({
    generator: 'Blockyard Links src/games/golf/tools/cart.mjs',
    nodes: [{ name: 'cart', children: [1] }, { name: 'cart_body', scale: [1/4096, 1/4096, 1/4096] }],
    compress: true,
    quantized: true,
    sceneName: 'cart',
    meshName: 'cart_body',
    meshNode: 1,
    attributes: {
      POSITION: { values: pos.map((v) => Math.round(v * 4096)), componentType: 5122, type: 'VEC3', minmax: true },
      NORMAL: { values: nor.map((v) => Math.round(v * 127)), componentType: 5120, normalized: true, type: 'VEC3' },
      TEXCOORD_0: { values: uv, componentType: 5123, type: 'VEC2', normalized: true },
    },
    indices: idx,
    material: { name: 'cart', albedo: png(tex), mr: png(mr) },
  });
}

for (const [name, rgb] of Object.entries(CANOPIES)) {
  const bytes = cart(rgb);
  writeFileSync(join(HERE, `../models/cart_${name}.glb`), bytes);
  console.log(`cart_${name}.glb  ${bytes.length} bytes`);
}
