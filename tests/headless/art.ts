import { Landmarks } from '../../src/platform';
import { assetModel, cuts } from '../../src/platform/api/scene';
import { course } from '../../src/games/obby/course';
import { regatta } from '../../src/games/obby/scenery';
import { garden } from '../../src/games/heart-hunt/garden';
import { check } from './_harness';

/** Art revisions must keep authored scene bounds and the course's playable space. */
export default function art() {
  for (const [i, cut] of cuts.entries()) {
    const r = 2 + (i % 3),
      h = 3 + Math.floor(i / 3) * 2;
    const original: Record<string, number[]> = {
      Pine: [2 * r, h - 2 + 2 * r, 2 * r],
      Oak: [2 * r + 1, h + 5, 2 * r],
      Mushroom: [2 * r, h + 4, 2 * r],
      Crystal: [2 * r, h + r + 1, 2 * r],
      Cottage: [2 * r + 4, h + r + 7, 2 * r + 4],
      Stall: [2 * r + 4, h + r + 7, 2 * r + 4],
      Well: [2 * r + 4, h + r + 7, 2 * r + 4],
      Tower: [2 * r + 2, h + 15, 2 * r + 2],
      Fountain: [2 * r + 2, h + 6, 2 * r + 2],
      Robot: [2 * r, h + 8, Math.max(5, 2 * r)],
    };
    for (const [family, expected] of Object.entries(original)) {
      const key = `${family} ${cut} Orchard`;
      const asset = assetModel(key);
      const bounds = [asset.w, asset.h, asset.d].map((v) => v * asset.unit);
      check(
        bounds.every((v, n) => v === expected[n] / 4),
        `${key} bounds ${bounds} after detailing`,
      );
      check(asset.pieces.length <= 192, `${key} has ${asset.pieces.length} pieces`);
    }
  }

  const at = { x: -8, y: 71, z: 11 };
  const tree = Landmarks.tree(at, 'maple', true);
  check(tree.get(-8, 71, 11) === 'spruce_log', 'tree rooted above ground at the requested position');
  const balloon = Landmarks.balloon(at, 'honey');
  check(balloon.get(-8, 71, 11) === 'spruce_planks' && balloon.get(-8, 76, 11) === 'glowstone', 'basket and lantern anchors');
  check(Landmarks.island(at, 100).size.x === 21, 'island radius bounded');
  for (const bp of regatta()) {
    for (const p of course.waypoints) {
      const { origin: o, size: s } = bp;
      const dx = Math.max(0, o.x - p.x, p.x - o.x - s.x);
      const dz = Math.max(0, o.z - p.z, p.z - o.z - s.z);
      check(Math.hypot(dx, dz) > 3, `scenery next to stage ${p.stage + 1} at ${p.x}, ${p.z}`);
    }
  }
  const court = garden();
  for (let z = 2; z <= 14; z++)
    for (const y of [70, 71]) {
      check(
        court.every((bp) => !bp.get(0, y, z) || bp.get(0, y, z) === 'air'),
        'clear entrance from spawn to the heart',
      );
    }
  console.log('90 asset sizes preserved · landmark placement · route clearance');
}
