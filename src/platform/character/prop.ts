import type { CosmeticModel } from '../api/types';

/** Micro-voxels on each edge of a model texel. */
export const PROP_GRID = 4;

/** A closed hand on an extended wrist meets the sleeve at the back of
 * its knuckles. The same translation moves the grip and the mesh. */
export const HANDLE_PALM = { y: 0.068, z: 0.075 } as const;

/** Distance between the two palm contacts in metres. */
export const PALM_SPAN = { min: 0.16, max: 0.44, normal: 0.352 } as const;

/**
 * A worn asset can be seen in another creator's room. Check the work of each
 * box, including overlapping pieces, before iterating the grid. Stay inside
 * the packed cell coordinates (-512..511), with room to sample neighbours.
 */
export function fitsProp(model?: CosmeticModel): model is CosmeticModel {
  const boxes = model?.boxes;
  if (!Array.isArray(boxes) || !boxes.length || boxes.length > 256) return false;
  let budget = 262144;
  for (const b of boxes) {
    if (typeof b?.color !== 'string' || (b.round !== undefined && (!Number.isFinite(b.round) || b.round < 0))) return false;
    if (!Array.isArray(b.from) || !Array.isArray(b.to) || b.from.length !== 3 || b.to.length !== 3) return false;
    let cells = 1;
    for (let axis = 0; axis < 3; axis++) {
      const a = b.from[axis], z = b.to[axis];
      if (!Number.isFinite(a) || !Number.isFinite(z) || Math.max(Math.abs(a), Math.abs(z)) > 127) return false;
      cells *= Math.max(1, Math.abs(Math.round(a * PROP_GRID) - Math.round(z * PROP_GRID)));
    }
    budget -= cells;
    if (budget < 0) return false;
  }
  return true;
}
