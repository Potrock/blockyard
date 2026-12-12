import { Blueprint, Landmarks } from '@platform';

// Read from the entrance (+Z). The back and rim are darker than the faceted front.
const jewel = ['.rr...rr.', 'rppr.rppr', 'rpwwppppr', 'rpwpppprd', '.rpppprd.', '..rpprd..', '...rrd...', '....d....'];
const facets: Record<string, string> = { w: 'pearl', p: 'rose', r: 'ruby', d: 'garnet' };

export function garden() {
  const b = Blueprint.centered(0, 0, 18, 68, 83);
  // Clear native plants across the court. Paths fan out from its four sides.
  b.columns(0, 0, 18, (x, z, d) => {
    const i = Math.abs(x * 19 + z * 51 + 17 * x * z);
    const u = Math.abs(x),
      v = Math.abs(z);
    const lane = Math.min(u, v);
    if (d > 16 || (d > 14 && d > 16 - (i % 5) * 0.4)) return;
    b.fill({ x, y: 70, z }, { x, y: 83, z }, 'air');
    const courtyard = d < 5 || lane <= 1 || (d < 12 && d > 9);
    const trim = lane === 2 || (d >= 5 && d < 6);
    const path = i % 13 === 1 ? 'petal_path' : 'garden_path';
    b.set(x, 69, z, courtyard ? path : trim ? 'birch_planks' : 'meadow');
    if (courtyard || trim) return;
    if (u + v === 11 || (v === 3 && u < 8)) b.set(x, 70, z, 'hedge');
    else if (i % 7 < 3) b.set(x, 70, z, ['short_grass', 'poppy', 'dandelion'][i % 7]);
  });
  b.columns(0, -5, 4, (x, z, d) => {
    b.set(x, 70, z, d > 3 ? 'white_concrete' : 'cyan_concrete');
    if (d < 2.7) b.set(x, 71, z, d < 1.5 ? 'glowstone' : 'birch_planks');
  });
  jewel.forEach((line, row) => {
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '.') continue;
      const x = i - 4,
        y = 80 - row;
      b.set(x, y, -6, 'garnet')
        .set(x, y, -5, c === 'd' ? 'garnet' : 'ruby')
        .set(x, y, -4, facets[c]);
      if (c === 'w' || (c === 'p' && row > 1)) b.set(x, y, -3, facets[c]);
    }
  });
  // Amber lanterns and petal pink caps lead into the garden.
  for (const s of [-1, 1])
    for (const z of [-9, 3, 12]) {
      const x = s * (z === 3 ? 5 : 4);
      b.set(x, 70, z, 'stone_bricks').set(x, 71, z, 'spruce_log').set(x, 72, z, 'spruce_log');
      b.set(x, 73, z, 'glowstone').set(x, 74, z, 'garnet');
      for (const dx of [-1, 1]) b.set(x + dx, 74, z, 'ruby');
      b.set(x, 75, z, 'rose');
    }
  return [
    b,
    Landmarks.tree({ x: -10, y: 70, z: -5 }, 'blossom'),
    Landmarks.tree({ x: 10, y: 70, z: -5 }, 'blossom', true),
    Landmarks.tree({ x: -10, y: 70, z: 7 }, 'spring', true),
    Landmarks.tree({ x: 10, y: 70, z: 7 }, 'spring'),
    Landmarks.tree({ x: -5, y: 70, z: -12 }, 'spring'),
    Landmarks.tree({ x: 5, y: 70, z: -12 }, 'spring', true),
  ];
}
