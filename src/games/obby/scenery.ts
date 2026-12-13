import { Blueprint, Landmarks, type BalloonColor, type Canopy, type Vec3 } from '@platform';

export const isles: (Vec3 & { r: number; top: Canopy | 'mill' })[] = [
  { x: 18, y: 71, z: -15, r: 5, top: 'spring' },
  { x: 37, y: 80, z: -14, r: 7, top: 'mill' },
  { x: 22, y: 64, z: 12, r: 6, top: 'spring' },
  { x: 58, y: 72, z: 7, r: 7, top: 'spring' },
  { x: 29, y: 83, z: 45, r: 6, top: 'blossom' },
  { x: 61, y: 87, z: 51, r: 6, top: 'spring' },
  { x: 99, y: 92, z: 18, r: 6, top: 'mill' },
  { x: 71, y: 80, z: 72, r: 4, top: 'maple' },
  { x: 107, y: 86, z: 87, r: 7, top: 'pine' },
  { x: 143, y: 85, z: 76, r: 6, top: 'blossom' },
  { x: 143, y: 101, z: 123, r: 5, top: 'maple' },
  { x: 200, y: 117, z: 136, r: 7, top: 'mill' },
];

export const flights: (Vec3 & { color: BalloonColor })[] = [
  { x: 26, y: 78, z: 12, color: 'coral' },
  { x: 70, y: 104, z: -9, color: 'honey' },
  { x: 54, y: 87, z: -49, color: 'lagoon' },
  { x: 11, y: 87, z: 27, color: 'honey' },
  { x: 51, y: 89, z: 64, color: 'lagoon' },
  { x: 83, y: 108, z: 17, color: 'orchid' },
  { x: 100, y: 91, z: 52, color: 'honey' },
  { x: 117, y: 105, z: 123, color: 'coral' },
  { x: 169, y: 106, z: 87, color: 'lagoon' },
  { x: 167, y: 122, z: 145, color: 'orchid' },
  { x: 206, y: 127, z: 102, color: 'coral' },
];

// Keep the original full-block footprint below the new mill, including the sails.
function millHull(at: Vec3) {
  const b = Blueprint.centered(0, 0, 8, 0, 16);
  for (let y = 0; y < 14; y++) {
    const r = y <= 2 ? 3 : y <= 8 ? 2 : 13 - y;
    for (let x = -r; x <= r; x++)
      for (let z = -r; z <= r; z++) {
        if (Math.abs(x) + Math.abs(z) > r * 1.6) continue;
        b.set(x, y, z, 'mooring');
      }
  }
  for (const s of [-1, 1]) b.set(0, 6, s * 2, 'mooring_light');
  b.fill({ x: -6, y: 8, z: 0 }, { x: -2, y: 8, z: 0 }, 'mooring');
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      for (let i = 1; i <= 6; i++) {
        b.set(-5, 8 + i * u, i * v, 'mooring');
        const dy = u === v ? 0 : u,
          dz = u === v ? v : 0;
        b.set(-5, 8 + i * u - dy, i * v - dz, 'mooring');
        if (i > 1)
          for (let j = 1; j <= 2; j++) {
            b.set(-5, 8 + i * u + dy * j, i * v + dz * j, 'mooring');
          }
      }
    }
  return b.moved(at);
}

const cliff: Record<string, string> = {
  grass_block: 'sky_grass',
  dirt: 'sky_strata',
  stone: 'sky_shale',
  andesite: 'sky_strata',
  gray_concrete: 'sky_slate',
  deepslate: 'sky_slate',
  dandelion: 'sprigs',
  short_grass: 'sprigs',
  lime_concrete: 'sky_strata',
  oak_leaves: 'sky_shale',
};

function hull(bp: Blueprint) {
  bp.forEach((x, y, z, block) => {
    bp.set(x, y, z, block === 'glowstone' ? 'mooring_light' : 'mooring');
  });
  return bp;
}

export function regatta() {
  const scenery: Blueprint[] = [];
  for (const { x, y, z, r, top } of isles) {
    const island = Landmarks.island({ x, y, z }, r);
    island.forEach((i, j, k, id) => {
      if (typeof id === 'string' && cliff[id]) island.set(i, j, k, cliff[id]);
    });
    const ground = { x, y: y + 1, z };
    scenery.push(island, top === 'mill' ? millHull(ground) : hull(Landmarks.tree(ground, top, z % 2 === 0)));
  }
  for (const { x, y, z, color } of flights) scenery.push(hull(Landmarks.balloon({ x, y, z }, color)));
  return scenery;
}
