import { Color, Matrix3, type Matrix4, Vector3, SRGBColorSpace } from 'three';
import type { Surface } from './mesh-source';
import { sampleSurface } from './surface';

export interface PaintedMesh {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint32Array | Uint16Array;
  atlas: { width: number; height: number; albedo: Uint8Array };
}

type Lens = { halfField: number } | { pixelsPerMetre: number };
const light = new Vector3(-0.37, 0.81, 0.45).normalize();
const rgb = (out: Color, data: Uint8Array, start: number) =>
  out.setRGB(data[start] / 255, data[start + 1] / 255, data[start + 2] / 255, SRGBColorSpace);

/** Bounded two-by-two sampling, shared by first-person sheets and the
 * scale viewer. Coordinates are in view space. Identity 0 is unlabelled.
 * In perspective, reciprocal depth also corrects the texture coordinates. */
export function raster(w: number, h: number, lens: Lens, draw = true) {
  const perspective = 'halfField' in lens;
  const limit = perspective ? 32_000_000 : 56_000_000;
  const nx = w * 2,
    ny = h * 2;
  const depth = new Float32Array(nx * ny),
    pixels = new Uint32Array(draw ? nx * ny : 0);
  const owner = new Uint8Array(nx * ny);
  const point = new Vector3(),
    normal = new Vector3(),
    edge = new Vector3();
  const weights = new Vector3(),
    color = new Color(),
    transform = new Matrix3();
  let work = 0;

  const clipped = new Set<number>();
  function clear() {
    depth.fill(perspective ? 0 : -Infinity);
    owner.fill(0);
    clipped.clear();
  }
  clear();
  function add(mesh: PaintedMesh | Surface, matrix: Matrix4, id: number) {
    const imported = 'positions' in mesh;
    const positions = imported ? mesh.positions : mesh.position;
    const indices = imported ? mesh.indices : mesh.index;
    const projected = new Float32Array(positions.length);
    transform.getNormalMatrix(matrix);
    for (let a = 0; a < positions.length; a += 3) {
      point.fromArray(positions, a).applyMatrix4(matrix);
      if (perspective && (point.z >= -0.02 || point.z <= -70)) {
        clipped.add(id);
        continue;
      }
      const inverse = perspective ? -1 / point.z : 1;
      const x = perspective ? w + (point.x * h * inverse) / lens.halfField : w + point.x * 2 * lens.pixelsPerMetre;
      const y = perspective ? h - (point.y * h * inverse) / lens.halfField : h - point.y * 2 * lens.pixelsPerMetre;
      if (x < 0 || x >= nx || y < 0 || y >= ny) clipped.add(id);
      projected[a] = x;
      projected[a + 1] = y;
      projected[a + 2] = perspective ? inverse : point.z;
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i],
        b = 3 * indices[i + 1],
        c = 3 * indices[i + 2];
      const za = projected[a + 2],
        zb = projected[b + 2],
        zc = projected[c + 2];
      if (perspective && (!za || !zb || !zc)) continue;
      const ax = projected[a],
        ay = projected[a + 1],
        bx = projected[b],
        by = projected[b + 1],
        cx = projected[c],
        cy = projected[c + 1];
      const left = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        right = Math.min(nx, Math.ceil(Math.max(ax, bx, cx)));
      const top = Math.max(0, Math.floor(Math.min(ay, by, cy))),
        bottom = Math.min(ny, Math.ceil(Math.max(ay, by, cy)));
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (right <= left || bottom <= top || !Number.isFinite(det) || Math.abs(det) < 1e-7) continue;
      if ((work += (right - left) * (bottom - top)) > limit)
        throw Error('Too many overlapping surfaces in the preview. Try one pose, a smaller scale or fewer hidden triangles.');
      if (imported) {
        point.fromArray(positions, a);
        normal.fromArray(positions, b).sub(point).cross(edge.fromArray(positions, c).sub(point));
      } else normal.fromArray(mesh.normal, a);
      normal.applyNormalMatrix(transform);
      // Both sides of imported props can be visible in the view layer.
      if (imported && normal.z < 0) normal.negate();
      const lux = 0.63 + 0.15 * normal.y + 0.51 * Math.max(0, normal.dot(light));
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) {
          const dx = x + 0.5 - cx,
            dy = y + 0.5 - cy;
          const u = ((by - cy) * dx + (cx - bx) * dy) / det;
          const v = ((cy - ay) * dx + (ax - cx) * dy) / det;
          if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
          const p = x + y * nx;
          const z = u * za + v * zb + (1 - u - v) * zc;
          if (z <= depth[p]) continue;
          // Keep alpha testing on imported textures even for a metrics-only request.
          if (!perspective) weights.set(u, v, 1 - u - v);
          else if (draw || imported) weights.set(u * za, v * zb, (1 - u - v) * zc).multiplyScalar(1 / z);
          if (imported) {
            if (!sampleSurface(mesh, i, weights, color)) continue;
          } else if (draw) {
            const { uv, atlas } = mesh;
            const ia = 2 * indices[i],
              ib = 2 * indices[i + 1],
              ic = 2 * indices[i + 2];
            const tx = Math.min(atlas.width - 1, Math.floor((weights.x * uv[ia] + weights.y * uv[ib] + weights.z * uv[ic]) * atlas.width));
            const ty = Math.min(
              atlas.height - 1,
              Math.floor((weights.x * uv[ia + 1] + weights.y * uv[ib + 1] + weights.z * uv[ic + 1]) * atlas.height),
            );
            rgb(color, atlas.albedo, 4 * (tx + ty * atlas.width));
          }
          if (draw) pixels[p] = color.multiplyScalar(lux).getHex();
          depth[p] = z;
          owner[p] = id;
        }
    }
  }
  return { add, clear, depth, owner, pixels, clipped };
}
