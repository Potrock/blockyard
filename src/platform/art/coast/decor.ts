import { Blueprint, type Vec3 } from '@platform';
import { type SeaChart } from './chart';
import { sailingBoat } from './boat';

type Placement = Vec3 & { yaw?: number };
const pivot = { x: 0.5, y: 0, z: 0.5 };
function detail(blueprint: Blueprint, scale: number, placements: Placement[]) {
  return { blueprint, pivot, scale, placements, distance: 52 };
}

/** A whole span of flags fits in a single thin strip. Attach it by the two ends. */
export function pennants(colours = ['red_canvas', 'sailcloth', 'blue_canvas', 'mango']) {
  const span = new Blueprint({ x: -42, y: -18, z: 0 }, { x: 85, y: 19, z: 1 });
  for (let x = -42; x <= 42; ++x) {
    const y = Math.round(7 * ((x / 42) ** 2 - 1));
    span.set(x, y, 0, 'cedar');
    if (y > -7) span.set(x, y - 1, 0, 'cedar');
    const f = Math.round(x / 9);
    const offset = Math.abs(x - f * 9);
    if (offset > 3) continue;
    for (let j = 1; j <= 9 - offset * 2; j++) {
      const stripe = (f % 2 === 0 && j === 2) || (f === 0 && j + offset === 5);
      span.set(x, y - j, 0, stripe ? 'brass' : colours[(f + 4) % colours.length] ?? 'red_canvas');
    }
  }
  return span;
}

function fender() {
  const loop = Blueprint.centered(0, 0, 6, -5, 5);
  for (let x = -5; x <= 5; ++x) for (let y = -5; y <= 5; ++y) {
    const r = Math.hypot(x, y);
    if (r < 2.8 || r > 5.4) continue;
    const band = Math.abs(Math.abs(x) - Math.abs(y)) < 2;
    loop.set(x, y, 0, band ? 'sailcloth' : 'red_canvas');
    if (r < 4.8) loop.set(x, y, 1, band ? 'sailcloth' : 'hibiscus');
  }
  return loop;
}

function flowerBox() {
  const b = Blueprint.centered(0, 0, 8, 0, 10);
  for (let y = 0; y <= 4; ++y) {
    const w = y < 4 ? 6 : 7;
    b.fill({ x: -w, y, z: -3 }, { x: w, y, z: 3 }, y === 0 || y === 3 ? 'caulk' : 'jetty');
  }
  for (let x = -5; x <= 5; x++) {
    const z = Math.round(1.5 * Math.cos(2.1 * x));
    const h = 7 + ((x + 6) * 3 % 4);
    b.fill({ x, y: 5, z: -2 }, { x, y: 5, z: 2 }, 'palm_shade');
    b.fill({ x, y: 6, z }, { x, y: h - 1, z }, x % 3 ? 'frond' : 'bud');
    b.set(x + 1, h - 1, z, 'frond');
    if (x % 2 === 0) {
      for (const s of [-1, 1]) b.set(x + s, h, z, 'petals').set(x, h, z + s, 'hibiscus');
      b.set(x, h, z, 'mango');
    }
  }
  return b;
}

/** Produce in shallow wooden trays, and a row of blue fish on ice. */
function goods(fish: boolean) {
  const b = Blueprint.centered(0, 0, 11, 0, 9);
  for (let x = -10; x <= 10; ++x) for (let z = -3; z <= 3; ++z) {
    b.set(x, 0, z, fish ? 'spray' : 'cedar');
    if (Math.abs(x) === 10 || Math.abs(z) === 3 || Math.abs(x) === 3)
      b.set(x, 1, z, 'jetty').set(x, 2, z, 'jetty');
  }
  for (const x of [-7, 0, 7]) {
    if (fish) {
      for (const i of [-1, 1]) {
        const v = x + i;
        for (let z = -2; z <= 2; ++z) {
          b.set(v, 1, z, 'limewash').set(v, 2, z, 'sea_glass');
          if (z < 2) b.set(v, 3, z, 'blue_canvas');
        }
        b.set(v, 3, 1, 'inkwell').set(v, 4, -3, 'deep_gem').set(v, 3, -2, 'deep_gem');
      }
    } else {
      const food = x === 0 ? 'hibiscus' : x < 0 ? 'mango' : 'bud';
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        b.fill({ x: x + i, y: 1, z: j }, { x: x + i * 2, y: 3, z: j * 2 }, food);
        b.set(x + i * 2, 4, j, 'frond');
      }
      b.fill({ x: x - 1, y: 4, z: -1 }, { x: x + 1, y: 5, z: 1 }, food).set(x, 6, 0, 'frond');
    }
  }
  return b;
}

function cask() {
  const b = Blueprint.centered(0, 0, 5, 0, 10);
  for (let y = 0; y < 11; ++y) {
    const iron = y === 1 || y === 8;
    b.columns(0, 0, 5, (x, z, d) => {
      if (d > (y < 2 || y >= 8 ? 3.7 : 4.25)) return;
      b.set(x, y, z, iron ? 'inkwell' : y === 10 || x === -2 ? 'jetty' : 'cedar');
    });
  }
  b.set(0, 5, 4, 'brass');
  return b;
}

function lengthsOfRope() {
  const b = new Blueprint({ x: -40, y: -6, z: 0 }, { x: 81, y: 7, z: 1 });
  for (let x = -40; x <= 40; ++x) {
    const y = Math.round(5.5 * ((x / 40) ** 2 - 1));
    b.set(x, y, 0, x % 3 ? 'jetty' : 'path_tile');
    if (x > -40 && b.get(x - 1, y, 0) === undefined) b.set(x - 1, y, 0, 'jetty');
  }
  return b;
}

function tufts() {
  const b = Blueprint.centered(0, 0, 7, 0, 10);
  for (let j = 0; j < 12; ++j) {
    const h = Math.round(7 + 2 * Math.sin(3.4 * j));
    for (let y = 0; y < h; ++y) {
      const r = 5.5 * (y / 8) ** 2;
      const x = Math.round(Math.sin(1.78 * j) * r), z = Math.round(Math.cos(1.78 * j) * r);
      b.set(x, y, z, y < 3 ? 'palm_shade' : y < 6 ? 'frond' : 'bud');
      if (y > 2 && y < h - 1) b.set(x, y - 1, z + 1, 'frond');
      if (y + 1 === h && j % 3 === 1) b.set(x, h, z, j % 2 ? 'petals' : 'mango');
    }
  }
  return b;
}

/** Small, non-solid details that cost one draw per nearby cluster. Drop into client.scenery. */
export function coastScenery(plan: SeaChart) {
  const port = plan.islands[0];
  const at = (x: number, z: number, y = 65, yaw = 0) => ({ x: port.x + x, y, z: port.z + z + 15, yaw });
  const plants: Placement[] = [
    at(-2.3, -5.6), at(-1.64, -5.45), at(4.5, -7.2), at(-10.7, -2.9), at(-11.4, -2.5),
    at(3.9, -10.5), at(-5.2, -12), at(7.1, -2.6), at(-12.4, -7),
  ];
  for (const i of plan.islands.slice(1)) {
    const side = i.index % 2 ? 1 : -1;
    for (const [u, v] of [[3.4, 4.8], [2.9, 5.2], [-4.7, 7.6], [-4.3, 7.3], [7.2, -1.9], [-3.6, -2.1]]) {
      plants.push({ x: i.x + side * u + 0.5, y: 65, z: i.z + v + 0.5, yaw: u + v });
    }
  }
  return [
    detail(pennants(), 0.086, [at(1, 1.35, 68.89)]),
    detail(pennants(), 0.14, [at(-0.6, -6.95, 71.6), at(6.6, -16.5, 73.4, -0.17)]),
    detail(lengthsOfRope(), 0.125, [at(-1.5, 10.5, 65.91, Math.PI / 2), at(2.5, 10.5, 65.91, Math.PI / 2)]),
    detail(fender(), 0.105, [at(-2.51, 0.94, 66.63), at(15.54, 5.9, 65.42), at(-1.82, 10.8, 65.42, -Math.PI / 2)]),
    detail(flowerBox(), 0.119, [at(-2.0, -2.75), at(3.0, -2.75), at(-4.45, -4.5), at(1.75, -18.3, 68)]),
    detail(cask(), 0.115, [at(-7.5, 1.66), at(-8.67, 1.46), at(8.1, 1.72), at(9.2, 1.59), at(14.8, 8.66), at(-14.44, 7.67)]),
    detail(goods(false), 0.13, [at(-4.5, -0.35, 66)]),
    detail(goods(true), 0.132, [at(6.5, -0.35, 66)]),
    detail(tufts(), 0.139, plants),
    { ...sailingBoat('teal'), distance: 70, placements: [at(18.7, 10.5, 63, -0.1)] },
    { ...sailingBoat(), distance: 70, placements: [at(-17.8, 11.3, 63, 0.05)] },
  ];
}
