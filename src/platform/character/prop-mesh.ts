import { Color } from 'three';
import type { CosmeticModel } from '../api/types';
import { fitsProp, PROP_GRID } from './prop';
import { Palette, Voxels, bake, cellKey, quadMesh } from './voxels';

/** How far a box's edges are rounded when it doesn't say (texels): a voxel's bevel. */
const BEVEL = 0.3;

/**
 * A cosmetic's model (`CosmeticModel`: coloured boxes in texels) as a mesh's geometry and
 * textures, made of micro-voxels as the platform's characters are (`character/voxels.ts`): each
 * box filled with voxels a quarter of a texel across (its edges rounded by its `round`), later
 * boxes over earlier ones; the visible faces baked onto a small atlas, shaded a little voxel by
 * voxel and darkened in the corners, so what's worn looks made of what its wearer is. It draws
 * with the entities' shader, lit like the figure wearing it.
 */
export function propMesh(model: CosmeticModel, distant = false) {
  // At the distant avatar threshold a head covers roughly 10–20 pixels.
  // Half resolution keeps the silhouette and small badges recognizable.
  const grid = distant ? PROP_GRID / 2 : PROP_GRID;
  if (!fitsProp(model)) throw new RangeError('Use 1–256 painted boxes within ±127 texels and 262144 quarter-texel cells.');
  const vox = new Voxels();
  const palette = new Palette();
  const cells = vox.part('model');
  for (const b of model.boxes) {
    const name = `${b.color}${b.glow ? '|glow' : ''}`;
    if (!palette.colours.has(name))
      palette.add(name, new Color(b.color).getHex(), { rough: 0.8, glow: b.glow ? 1 : 0, vary: b.glow ? 0 : 0.04 });
    const lo = b.from.map((v, a) => Math.min(v, b.to[a]));
    const hi = b.from.map((v, a) => Math.max(v, b.to[a]));
    // At least a voxel thick, on the grid.
    const c0 = lo.map((v) => Math.round(v * grid));
    const c1 = hi.map((v, a) => Math.max(c0[a] + 1, Math.round(v * grid)));
    // Each axis contributes independently to the bevel. Calculate it once per
    // coordinate, keeping the inner loop down to a distance test and a write.
    const [dx, dy, dz] = c0.map((start, a) => {
      const size = c1[a] - start;
      const r = Math.min((b.round ?? BEVEL) * grid, size / 2);
      const ds = new Float64Array(size);
      if (r >= 1) for (let n = 0; n + 0.5 < r; n++) ds[n] = ds[size - 1 - n] = ((r - n - 0.5) / r) ** 2;
      return ds;
    });
    for (let k = 0; k < dz.length; k++) {
      for (let j = 0; j < dy.length; j++) {
        const limit = 1.0001 - dz[k] - dy[j];
        if (limit < 0) continue;
        const row = cellKey(c0[0], c0[1] + j, c0[2] + k);
        for (let i = 0; i < dx.length; i++) if (dx[i] <= limit) cells.set(row + i, name);
      }
    }
  }
  const A = bake(vox, palette, distant);
  const { position, normal, uv, index } = quadMesh(A.quads, 1 / grid / 16);
  return { position, normal, uv, index, atlas: A };
}
