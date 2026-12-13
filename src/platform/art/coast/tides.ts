import { Blueprint, type Vec3 } from '@platform';
import { coastDistance, nearestIsland, sea, type SeaChart } from './chart';

export interface SeaMark extends Vec3 {
  /** A stable bit number for the chart. Maximum sixteen salvage sites. */
  stop: number;
  kind: 'salvage' | 'eddy';
}

/** Put a shortcut to supplies off each channel and a current on the opposite
 * side. Nothing dangerous in the first sailing lesson or on the beaches. */
export function seaMarks(plan: SeaChart) {
  const out: SeaMark[] = [];
  for (let j = 1; j < plan.islands.length; j++) {
    const dest = plan.islands[j], start = j === 1 ? plan.islands[0].launch : plan.islands[j - 1];
    const x = dest.x - start.x, z = dest.z - start.z;
    const length = Math.hypot(x, z);
    const side = Math.sin(dest.phase) > 0 ? 1 : -1;
    const place = (kind: SeaMark['kind'], offset: number, fractions: number[]) => {
      for (const t of fractions) {
        const u = start.x + x * t - offset * side * z / length;
        const v = start.z + z * t + offset * side * x / length;
        const px = Math.round(u) + 0.5, pz = Math.round(v) + 0.5;
        if (coastDistance(nearestIsland(plan, px, pz), px, pz) < 13) continue;
        if (out.some(a => (a.x - px) ** 2 + (a.z - pz) ** 2 < 15 ** 2)) continue;
        out.push({ x: px, y: sea, z: pz, stop: j, kind });
        break;
      }
    };
    place('salvage', 8.5, j === 1 ? [0.21, 0.28, 0.36] : [0.5, 0.43, 0.59]);
    if (j > 1 && plan.currents) place('eddy', -8.5, [0.53, 0.41, 0.62]);
  }
  return out;
}

/** Strength at the keel. The same field drives prediction, surf and fatigue. */
export function currentAt(marks: SeaMark[], x: number, z: number) {
  for (const m of marks) {
    if (m.kind !== 'eddy') continue;
    const d = (x - m.x) ** 2 + (z - m.z) ** 2;
    if (d < 8 * 8) return 1 - d / 64;
  }
  return 0;
}

/** A cork raft with a sun-marked supply crate and a forked streamer. */
export function supplyRaft() {
  const b = new Blueprint({ x: -8, y: -2, z: -6 }, { x: 17, y: 23, z: 13 });
  for (let x = -6; x <= 6; x += 3) {
    b.fill({ x: x - 1, y: -1, z: -6 }, { x: x + 1, y: 0, z: 6 }, 'cedar');
    for (let z = -5; z <= 5; z++) b.set(x, 1, z, Math.abs(z) === 4 ? 'caulk' : 'jetty');
  }
  for (let y = 2; y < 10; ++y) for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    const rim = y === 2 || y === 9 || Math.abs(x) === 4 && Math.abs(z) === 4;
    const gem = Math.abs(x) + Math.abs(z) + Math.abs(y - 6) < 7;
    b.set(x, y, z, rim ? 'brass' : gem ? 'sol' : 'red_canvas');
  }
  b.fill({ x: 5, y: 1, z: 2 }, { x: 5, y: 20, z: 2 }, 'caulk');
  for (let y = 13; y <= 18; y++) b.fill({ x: 4, y, z: 2 },
    { x: -1 - Math.abs(y - 16), y, z: 2 }, y === 16 || y === 15 ? 'sailcloth' : 'mango');
  b.set(5, 20, 2, 'sol');
  return { blueprint: b, pivot: { x: 0.5, y: 0, z: 0.5 }, scale: 0.127 };
}

/** A single thin spiral of foam. The gaps reveal the actual moving water. */
export function whirlpool() {
  const b = new Blueprint({ x: -25, y: 0, z: -25 }, { x: 51, y: 1, z: 51 });
  b.columns(0, 0, 24, (x, z, r) => {
    const f = Math.cos(Math.atan2(z, x) * 3 + r * 0.61);
    if (r > 4 && f < 0.13 + r * 0.032) return;
    b.set(x, 0, z, r < 3.6 ? 'deep_gem' : f > 0.97 ? 'spray' : f > 0.89 ? 'seafoam' : 'sea_glass');
  });
  return { blueprint: b, pivot: { x: 0.5, y: 0.79, z: 0.5 }, scale: 0.31 };
}
