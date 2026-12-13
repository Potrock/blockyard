import { Landmarks } from '../../src/platform';
import { arenaPaint, mixHex } from '@platform/art';
import { assetModel, cuts } from '../../src/platform/api/scene';
import { course } from '../../src/games/obby/course';
import { regatta } from '../../src/games/obby/scenery';
import { garden } from '../../src/games/heart-hunt/garden';
import { buildArena as courtArena } from '../../src/games/blockjam/arena';
import { BLOCKS as courtTiles } from '../../src/games/blockjam/blocks';
import { buildArena as iceArena } from '../../src/games/blockice/arena';
import { BLOCKS as iceTiles } from '../../src/games/blockice/blocks';
import { check } from './_harness';

/** Art revisions must keep authored scene bounds and the course's playable space. */
export default function art() {
  for (const [i, cut] of cuts.entries()) {
    const r = 2 + (i % 3),
      h = 3 + Math.floor(i / 3) * 2;
    const original: Record<string, number[]> = {
      Lamp: [2*r,2*h+6,2*r],
      Beacon: [2*r,2*h+3,2*r],
      Crate: [2*r,h,2*r],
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
      Bench: [2 * r + 4, h + 2, 4],
      Sofa: [2 * r + 4, h + 2, 4],
      Chair: [2 * r, h + 2, 4],
      Table: [2 * r + 4, h - 1, 4],
      Bookshelf: [2 * r, Math.ceil((h + 2) / 3) * 3, 3],
      Stand: [2 * r + 2, h + 4, 2 * r],
      Sign: [2 * r + 2, h + 4, 3],
      Planter: [2 * r + 2, h + 3, 2 * r + 2],
      Arch: [2 * r + 8, h + 9, 4],
      Gate: [2 * r + 8, h + 8, 4],
      Wall: [2 * r + 8, h + 1, 4],
      Fence: [2 * r + 8, h + 1, 4],
      Podium: [2 * r + 6, h + 1, 2 * r + 2],
      Bridge: [2 * r + 6, h + 1, 2 * r + 2],
      Platform: [2 * r + 6, h - 1, 2 * r + 2],
      Ball: [2 * r, h * 2, 2 * r],
      Rover: [2 * (r + 1), 5, 2 * h + 1],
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
  // Count the original arena separately from the gallery behind the
  // sideline camera. Its side walls start before the old floor ends (z=16).
  for (const [name, arena, tiles, solids, barriers, start, gallery] of [
    ['jam', courtArena(), courtTiles, 24678, 482, 14, 1272],
    ['ice', iceArena(), iceTiles, 28168, 1220, 15, 1422],
  ] as const) {
    const { cells, palette, origin, size } = arena.toData();
    const barrier = palette.indexOf(name + '_barrier');
    check(barrier >= 0 && cells.filter((v) => v === barrier).length === barriers, name + ' enclosure');
    let original = 0, seats = 0, extension = 0;
    cells.forEach((cell, i) => {
      if (cell < 0) return;
      const row = Math.floor(i / size.x);
      const z = origin.z + row % size.z;
      const y = origin.y + Math.floor(row / size.z);
      if (z >= start && y >= 64) {
        const x = origin.x + i % size.x;
        check(z >= 29 || Math.abs(x) > 16, name + ' clear sideline camera');
        seats++;
      } else if (z > 16) extension++;
      else original++;
    });
    check(original === solids, name + ' original footprint');
    check(extension === 15 * 2 * size.x && seats === gallery, name + ' gallery floor and walls');
    const crowd = new Set<string>();
    for (const id of palette) {
      const block = tiles[id];
      check(block && block.solid !== false && !block.boxes && !block.shape, name + ' arena cube ' + id);
      const faces = block.texture;
      if (!faces || typeof faces === 'string' || !('side' in faces)) continue;
      for (const face of [faces.side, faces.top]) {
        if (!face || typeof face === 'string' || !('paint' in face)) continue;
        const pixels = Array.from({ length: 256 }, (_, i) => face.paint(i % 16, i >> 4));
        check(pixels.every((c) => c && /^#[a-f\d]{6}$/i.test(c)), name + ' opaque paint on ' + id);
        if (block.label === 'Fans' && face === faces.side) crowd.add(pixels.join(''));
      }
    }
    check(crowd.size === 20, name + ' distinct spectator pairs on two tiers');
    for (const kind of ['door', 'lintel', 'flag', 'steps', 'rail']) check(palette.includes(name + '_' + kind), name + ' ' + kind);
  }
  const paint = arenaPaint(['#d16242', '#9e2c35'], ['#206099', '#16305b']);
  const stands = paint.stands('bay', 'Port 42');
  for (let row = 0; row < 14; row++) {
    for (let x = -17; x < 18; x++) {
      const id = stands.seat(x, row, -row, false, true);
      check(!!stands.blocks[id] && id === stands.seat(x, row, -row, false, true), 'repeatable seat selection');
    }
  }
  check(stands.seat(-3, 3, -1, false, true) === 'bay_p' && stands.seat(3, 3, -1, false, true) === 'bay_2', 'custom marquee');
  check(mixHex('#000000', '#ffffff', 0.5) === '#808080', 'palette blend');
  console.log('270 asset sizes preserved · landmark placement · route clearance · arena layouts and paint');
}
