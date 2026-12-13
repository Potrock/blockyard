import { Vector3, type Matrix4 } from 'three';
import type { HandProp } from '../api/hand-prop';
import { palmDepth, palmSpacing } from '../character/hand-motion';

type Surface = { positions: ArrayLike<number>; indices?: ArrayLike<number> };
export interface PalmContact {
  /** Signed distance from the palm centre to the underside. Null means a miss. */
  gapMm: Partial<Record<HandProp['hand'], number | null>>;
  hint?: string;
  /** Suggested replacement for offset[1] in texels. Never applied automatically. */
  offsetY?: number;
}

/** Sample the underside of the actual triangles, including concave bases and
 * holes. All work happens in the grip frame before wrist animation. This is
 * an editing aid, independent of the game's frame and physics loops. */
export function palmContact(hand: HandProp, surfaces: readonly Surface[], matrix: Matrix4): PalmContact | undefined {
  const both = hand.mount === 'both';
  if (!both && hand.mount !== 'support') return;
  const x = both ? palmSpacing(hand.span) : 0;
  const z = both ? palmDepth : 0;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  let left = Infinity,
    right = Infinity;
  // Intersect a vertical line with a triangle using barycentric coordinates
  // in XZ. Include edges so a seam through a palm still counts as contact.
  const underside = (px: number, d: number) => {
    const dx = px - a.x,
      dz = z - a.z;
    const u = (dx * c.z - dz * c.x) / d;
    const v = (dz * b.x - dx * b.z) / d;
    if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) return Infinity;
    return a.y + u * b.y + v * c.y;
  };
  for (const { positions, indices } of surfaces) {
    const count = indices?.length ?? positions.length / 3;
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromArray(positions, 3 * (indices ? indices[i] : i)).applyMatrix4(matrix);
      b.fromArray(positions, 3 * (indices ? indices[i + 1] : i + 1)).applyMatrix4(matrix);
      c.fromArray(positions, 3 * (indices ? indices[i + 2] : i + 2)).applyMatrix4(matrix);
      if (z < Math.min(a.z, b.z, c.z) - 1e-7 || z > Math.max(a.z, b.z, c.z) + 1e-7) continue;
      b.sub(a);
      c.sub(a);
      const d = b.x * c.z - b.z * c.x;
      if (Math.abs(d) < 1e-14) continue;
      if (both) left = Math.min(left, underside(-x, d));
      right = Math.min(right, underside(x, d));
    }
  }

  const mm = (n: number) => (Number.isFinite(n) ? Math.round(n * 1000) + 0 : null);
  const result: PalmContact = { gapMm: both ? { left: mm(left), right: mm(right) } : { [hand.hand]: mm(right) } };
  if (!Number.isFinite(right) || (both && !Number.isFinite(left))) {
    result.hint = both ? 'A palm misses the base. Check spacing, rotation and X/Z offset.' : 'The palm misses the base. Check X/Z offset.';
  } else if (both && Math.abs(left - right) > 0.01) {
    result.hint = 'Uneven base. Try rotating the model or moving the palms.';
  } else {
    const gap = both ? (left + right) / 2 : right;
    // A single palm cups a rounded item. Its fingertips rise past the centre.
    if (gap > (both ? 0.006 : 0.025) || gap < -0.006) {
      result.hint = 'Base sits ' + Math.abs(mm(gap)!) + ' mm ' + (gap > 0 ? 'above' : 'below') + (both ? ' the palms.' : ' the palm.');
      const next = Math.round((hand.offset[1] - gap * 16) * 1000) / 1000;
      if (Math.abs(next) <= 128) result.offsetY = next;
    }
  }
  return result;
}
