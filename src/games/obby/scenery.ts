import { Blueprint, Landmarks, type Canopy, type Vec3 } from '@platform';

// A whitewashed mill. Its canvas sails face the start, with an open gap behind the spars.
function mill(at: Vec3) {
  const b = Blueprint.centered(0, 0, 8, 0, 16);
  for (let y = 0; y < 14; y++) {
    const r = y <= 2 ? 3 : y <= 8 ? 2 : 13 - y;
    for (let x = -r; x <= r; x++)
      for (let z = -r; z <= r; z++) {
        if (Math.abs(x) + Math.abs(z) > r * 1.6) continue;
        const wall = y === 0 || y === 3 || y === 8 ? 'spruce_planks' : 'white_concrete';
        b.set(x, y, z, y < 9 ? wall : y % 2 ? 'red_concrete' : 'orange_concrete');
      }
  }
  b.set(-3, 1, 0, 'spruce_log').set(-3, 2, 0, 'spruce_log');
  for (const s of [-1, 1]) b.set(0, 6, s * 2, 'glowstone').set(-2, 5, s, 'cyan_concrete');
  b.fill({ x: -6, y: 8, z: 0 }, { x: -2, y: 8, z: 0 }, 'spruce_log');
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      for (let i = 1; i <= 6; i++) {
        b.set(-5, 8 + i * u, i * v, 'spruce_planks');
        const dy = u === v ? 0 : u,
          dz = u === v ? v : 0;
        b.set(-5, 8 + i * u - dy, i * v - dz, 'spruce_planks');
        if (i > 1)
          for (let j = 1; j <= 2; j++) {
            b.set(-5, 8 + i * u + dy * j, i * v + dz * j, i === 6 ? 'cyan_concrete' : 'white_wool');
          }
      }
    }
  return b.set(-6, 8, 0, 'yellow_concrete').moved(at);
}

export function regatta() {
  const scenery: Blueprint[] = [];
  function isle(x: number, y: number, z: number, r: number, top: Canopy | 'mill') {
    scenery.push(Landmarks.island({ x, y, z }, r));
    const ground = { x, y: y + 1, z };
    scenery.push(top === 'mill' ? mill(ground) : Landmarks.tree(ground, top, z % 2 === 0));
  }

  isle(18, 71, -15, 5, 'spring');
  isle(37, 80, -14, 7, 'mill');
  isle(22, 64, 12, 6, 'maple');
  isle(58, 72, 7, 7, 'spring');
  isle(29, 83, 45, 6, 'blossom');
  isle(61, 87, 51, 6, 'spring');
  isle(99, 92, 18, 6, 'mill');
  isle(71, 80, 72, 4, 'maple');
  isle(107, 86, 87, 7, 'pine');
  isle(143, 85, 76, 6, 'blossom');
  isle(143, 101, 123, 5, 'maple');
  isle(200, 117, 136, 7, 'mill');
  return [
    ...scenery,
    Landmarks.balloon({ x: 26, y: 78, z: 12 }, 'coral'),
    Landmarks.balloon({ x: 70, y: 104, z: -9 }, 'honey'),
    Landmarks.balloon({ x: 54, y: 87, z: -49 }, 'lagoon'),
    Landmarks.balloon({ x: 11, y: 87, z: 27 }, 'honey'),
    Landmarks.balloon({ x: 51, y: 89, z: 64 }, 'lagoon'),
    Landmarks.balloon({ x: 83, y: 108, z: 17 }, 'orchid'),
    Landmarks.balloon({ x: 100, y: 91, z: 52 }, 'honey'),
    Landmarks.balloon({ x: 117, y: 105, z: 123 }, 'coral'),
    Landmarks.balloon({ x: 169, y: 106, z: 87 }, 'lagoon'),
    Landmarks.balloon({ x: 167, y: 122, z: 145 }, 'orchid'),
    Landmarks.balloon({ x: 206, y: 127, z: 102 }, 'coral'),
  ];
}
