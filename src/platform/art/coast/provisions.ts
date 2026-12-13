import { Blueprint } from '@platform';

const pivot = { x: 0.5, y: 0, z: 0.5 };

/** A small coffer with iron corner plates and a hinged lid. Front faces south. */
export function treasureChest(open = false) {
  const b = Blueprint.centered(0, 0, 8, 0, 14);
  for (let x = -6; x <= 6; ++x) for (let z = -4; z <= 4; ++z) {
    const band = Math.abs(x) === 5;
    for (let y = 0; y < 6; ++y) {
      const trim = y === 0 || y === 5;
      const rim = Math.abs(x) === 6 || Math.abs(z) === 4;
      const wood = x % 2 === 0 ? 'jetty' : 'cedar';
      b.set(x, y, z, rim ? trim ? 'inkwell' : band ? 'brass' : wood : 'caulk');
    }
    if (open) {
      if (Math.abs(z) < 3 && Math.abs(x) < 5 && (x + z) % 3 !== 0)
        b.set(x, 5, z, z % 2 ? 'brass' : 'mango');
      const y = z + 10;
      b.set(x, y, -4, Math.abs(z) === 4 || Math.abs(x) === 6 ? 'brass' : 'cedar');
      b.set(x, y, -5, band ? 'brass' : 'cedar');
    } else {
      const h = Math.abs(z) <= 1 ? 9 : Math.abs(z) <= 3 ? 8 : 7;
      for (let y = 6; y <= h; ++y) b.set(x, y, z, y === 6 || band ? 'brass' : 'sun_tile');
    }
  }
  b.fill({ x: -1, y: 3, z: 5 }, { x: 1, y: 5, z: 5 }, 'brass');
  if (!open) b.set(0, 5, 6, 'sol').set(0, 4, 6, 'inkwell');
  return { blueprint: b, pivot, scale: 0.137 };
}

/** A tide clock. A separate crystal fits in the prongs. */
export function signalBowl(lit = false) {
  const b = Blueprint.centered(0, 0, 8, 0, 19);
  for (let y = 0; y <= 11; y++) {
    const radius = [6.8, 6.1, 5, 4.4, 4.2, 3.5, 3.5, 4.1, 5.1, 6.1, 6.4, 6.1][y];
    const metal = y === 1 || y === 3 || y === 7 || y === 10;
    b.columns(0, 0, 7, (x, z, d) => {
      if (d > radius) return;
      const vein = x * z === 0;
      const material = metal ? 'brass' : y === 0 || y === 11 ? 'inkwell' : 'deep_gem';
      b.set(x, y, z, lit && (vein || y > 9 && d < 5) ? 'lagoon_gem' : material);
    });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const d = k > 2 ? 5 : 4;
      b.set(sx * d, k + 12, sz * d, k % 3 ? 'brass' : 'deep_gem');
      b.set(sx * (d - 1), k + 12, sz * d, k === 5 && lit ? 'sol' : 'brass');
    }
  }
  if (lit) {
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
      const d = Math.hypot(x, z);
      if (d > 4.15) continue;
      b.set(x, 12, z, d < 2.4 ? 'sol' : 'lagoon_gem');
      if (d > 2.6 && (x + z) % 2 === 0) b.set(x, 13, z, 'spray');
    }
  }
  return { blueprint: b, pivot, scale: 0.151 };
}

export function sunstone() {
  const b = Blueprint.centered(0, 0, 5, -6, 6);
  for (let y = -6; y <= 6; ++y) {
    b.columns(0, 0, 5, (x, z) => {
      const d = Math.abs(x) + Math.abs(z) + Math.abs(y) * 0.71;
      if (d > 4.55) return;
      b.set(x, y, z, y === 0 ? 'brass' : x === 0 || z === 0 ? 'sol' : x * z < 0 ? 'mango' : 'sunset_crystal');
    });
  }
  return { blueprint: b, pivot: { ...pivot, y: 0.5 }, scale: 0.132 };
}

/** A little wicker basket of breadfruit. */
export function fruitBasket() {
  const b = Blueprint.centered(0, 0, 7, 0, 12);
  for (let y = 0; y <= 5; ++y) {
    b.columns(0, 0, 6, (x, z, d) => {
      if (d > 4.1 + Math.floor(y / 3)) return;
      b.set(x, y, z, y === 5 ? 'jetty' : (x + z + y) % 3 ? 'palm_bark' : 'cedar');
    });
  }
  for (let i = 0; i < 7; ++i) {
    const j = i * Math.PI / 3;
    const x = i === 6 ? 0 : Math.round(3 * Math.cos(j));
    const z = i === 6 ? 0 : Math.round(3 * Math.sin(j));
    const y = i === 6 ? 8 : 6;
    b.fill({ x: x - 1, y, z: z - 1 }, { x: x + 1, y: y + 1, z: z + 1 }, i % 3 === 0 ? 'mango' : 'hibiscus');
    b.set(x, y + 2, z, 'frond').set(x + 1, y + 2, z, 'bud');
  }
  return { blueprint: b, pivot, scale: 0.105 };
}

export function driftwood() {
  const b = Blueprint.centered(0, 0, 7, 0, 9);
  for (const [y, z, len] of [[2, 2, 7], [2, -3, 6], [6, 0, 6]]) {
    for (let x = -len; x <= len; ++x) for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) {
      if (Math.abs(u) + Math.abs(v) > 3) continue;
      const end = Math.abs(x) === len && Math.abs(u) < 2 && Math.abs(v) < 2;
      b.set(x, y + u, z + v, end ? 'jetty' : Math.abs(x) === 4 ? 'sailcloth' : 'palm_bark');
    }
  }
  return { blueprint: b, pivot, scale: 0.124 };
}

/** Four woven vanes around the local +Z axis. */
export function windmillRotor() {
  const b = new Blueprint({ x: -41, y: -41, z: -3 }, { x: 83, y: 83, z: 8 });
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    for (let j = 0; j <= 38; j++) {
      const size = j < 6 ? 1 : 8;
      for (let k = -1; k <= size; ++k) {
        const wood = k <= 0 || k === size || j % 8 === 6;
        const x = dx * j - dy * k, y = dy * j + dx * k;
        b.set(x, y, 0, wood ? 'cedar' : j > 30 ? 'blue_canvas' : 'sailcloth');
        if (k === 0) b.set(x, y, 1, j > 35 ? 'brass' : 'jetty');
      }
    }
  }
  b.fill({ x: -2, y: -2, z: -3 }, { x: 2, y: 2, z: 2 }, 'brass').set(0, 0, 3, 'sol');
  return { blueprint: b, pivot: { ...pivot, y: 0.5 }, scale: 0.14 };
}

export function gull() {
  const b = Blueprint.centered(0, 0, 9, -2, 4);
  b.fill({ x: 0, y: 0, z: -3 }, { x: 0, y: 0, z: 2 }, 'sailcloth')
    .set(0, 1, 2, 'sailcloth').set(0, 1, 3, 'mango');
  for (const s of [-1, 1]) {
    for (let j = 1; j < 9; j++) {
      const y = j < 3 ? 0 : j < 6 ? 1 : j === 6 ? 0 : -1;
      b.set(s * j, y, j < 6 ? 0 : -1, j > 6 ? 'inkwell' : 'sailcloth');
      if (j < 6) b.set(s * j, y, -1, 'spray');
    }
    b.set(s, 0, -3, 'sailcloth');
  }
  return { blueprint: b, pivot, scale: 0.084 };
}

/** A red cork with a pale stripe. Pivot at the water line. */
export function fishingFloat() {
  const b = Blueprint.centered(0, 0, 4, -4, 9);
  b.columns(0, 0, 4, (x, z, r) => {
    for (let y = -3; y <= 5; ++y) {
      if (r ** 2 + (y - 1) ** 2 * 0.69 < 12) b.set(x, y, z, y < 2 ? 'sailcloth' : 'red_canvas');
    }
  });
  b.fill({ x: 0, y: 6, z: 0 }, { x: 0, y: 9, z: 0 }, 'caulk').set(0, 9, 0, 'sol');
  return { blueprint: b, pivot, scale: 0.051 };
}

export function reefFish(ocean = false) {
  const b = new Blueprint({ x: -9, y: -5, z: -4 }, { x: 19, y: 11, z: 9 });
  const scales = ocean ? 'blue_canvas' : 'hibiscus';
  const fin = ocean ? 'lagoon_gem' : 'mango';
  for (let x = -8; x <= 7; ++x) {
    const tail = Math.max(0, -x - 4);
    for (let y = -4; y <= 4; ++y) for (let z = -2; z <= 2; ++z) {
      if ((x - 1) ** 2 / 39 + y * y / 14 + z * z / 5.7 <= 1) {
        b.set(x, y, z, y < -1 || x === 3 || x === -2 ? 'sailcloth' : scales);
      } else if (tail > 0 && !z && Math.abs(y) <= tail) b.set(x, y, z, fin);
    }
    if (x < 1 && x >= -3) b.set(x, x < -1 ? 3 : 4, 0, fin);
  }
  for (const s of [-1, 1]) {
    b.set(5, 1, s * 2, 'inkwell').set(5, 2, s * 2, 'spray');
    b.set(0, 0, s * 3, fin).set(-1, -1, s * 3, fin).set(-1, 0, s * 3, fin);
  }
  return { blueprint: b, pivot, scale: ocean ? 0.092 : 0.075 };
}
