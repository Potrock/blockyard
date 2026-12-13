import { Box3, Euler, Matrix4, Vector3 } from 'three';
import { pngImage } from './png';
import { matrices, rigBounds, type Rig } from '../studio/model/rig';
import { animationNames } from '../studio/model/design';

export type View = 'iso' | 'front' | 'back' | 'side';
const key = new Vector3(-0.44, 0.73, 0.53).normalize();
const byte = (linear: number) =>
  Math.min(255, Math.round(255 * (linear < 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055)));

/** CPU preview of the generated triangles. This never loads an arbitrary GLB or
 * resolves external resources. Frame comparisons use a common centre and scale. */
export function modelSheet(rig: Rig, view: View = 'iso', time?: number, transparent = false) {
  const { design, triangles, animated, duration, clip } = rig;
  if (time !== undefined && (time < 0 || time > duration)) throw Error('The preview time must fit within the ' + duration + 's clip.');
  const times = time !== undefined ? [time] : animated ? [0, 0.25, 0.5, 0.75].map((t) => t * duration) : [0];
  const turn = new Matrix4().makeRotationFromEuler(
    new Euler(view === 'iso' ? 0.38 : 0, view === 'back' ? Math.PI : view === 'side' ? -Math.PI / 2 : view === 'iso' ? -0.86 : 0, 0, 'XYZ'),
  );
  const frames = times.map((t) => matrices(rig, t).map((m) => m.premultiply(turn)));
  const extent = rigBounds(rig).getSize(new Vector3());
  return {
    id: design.id,
    name: design.name,
    triangles,
    parts: rig.parts.length,
    boxes: design.parts.reduce((sum, p) => sum + p.boxes.length, 0),
    metresAtStart: extent.toArray().map((n) => +n.toFixed(3)),
    view,
    times,
    animations: animationNames(design),
    ...(animated ? { clip, duration } : {}),
    image: renderSheet(frames.map((m) => rig.parts.map((p, i) => ({ ...p, matrix: m[i] }))), transparent),
  };
}

type SheetPart = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array | Uint16Array;
  matrix: Matrix4;
  colors?: Float32Array;
  texture?: { uv: Float32Array; atlas: { width: number; height: number; albedo: Uint8Array } };
};
const linear = Float32Array.from({ length: 256 }, (_, i) => (i < 11 ? i / 3294.6 : Math.pow((i / 255 + 0.055) / 1.055, 2.4)));

/** Rasterize trusted generated meshes with identical framing across poses. */
export function renderSheet(frames: SheetPart[][], transparent = false) {
  const side = frames.length > 1 ? 242 : 388;
  const size = side * 2,
    width = frames.length * side;
  const image = Buffer.alloc(side * (1 + 4 * width));
  const bounds = new Box3(),
    pt = new Vector3(),
    normal = new Vector3();
  for (const frame of frames)
    frame.forEach((part) => {
      for (let j = 0; j < part.positions.length; j += 3) bounds.expandByPoint(pt.fromArray(part.positions, j).applyMatrix4(part.matrix));
    });
  const centre = bounds.getCenter(new Vector3()),
    span = bounds.getSize(new Vector3());
  const scale = (size * 0.84) / Math.max(span.x, span.y);
  const pixels = new Uint8Array(size * size * 3),
    depth = new Float32Array(size * size);
  let work = 0;
  frames.forEach((parts, frame) => {
    pixels.fill(0);
    depth.fill(-Infinity);
    parts.forEach(({ positions, normals, indices, colors, matrix, texture }) => {
      const points = new Float32Array(positions.length);
      for (let j = 0; j < positions.length; j += 3) {
        pt.fromArray(positions, j).applyMatrix4(matrix).sub(centre);
        points[j] = size * 0.5 + pt.x * scale;
        points[j + 1] = size * 0.5 - pt.y * scale;
        points[j + 2] = pt.z;
      }
      for (let j = 0; j < indices.length; j += 3) {
        const a = indices[j] * 3,
          b = indices[j + 1] * 3,
          c = indices[j + 2] * 3;
        normal.fromArray(normals, a).transformDirection(matrix);
        if (normal.z <= 0) continue;
        const ax = points[a],
          ay = points[a + 1],
          bx = points[b],
          by = points[b + 1],
          cx = points[c],
          cy = points[c + 1];
        const l = Math.floor(Math.min(ax, bx, cx)),
          r = Math.ceil(Math.max(ax, bx, cx));
        const top = Math.floor(Math.min(ay, by, cy)),
          bottom = Math.ceil(Math.max(ay, by, cy));
        if ((work += (r - l) * (bottom - top)) > 24000000)
          throw Error('This preview has too many overlapping faces. Try one frame or simplify hidden parts.');
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(det) < 1e-7) continue;
        const lux = 0.58 + 0.15 * normal.y + 0.53 * Math.max(0, normal.dot(key));
        for (let y = top; y < bottom; y++)
          for (let x = l; x < r; x++) {
            const dx = x + 0.5 - cx,
              dy = y + 0.5 - cy;
            const u = ((by - cy) * dx + (cx - bx) * dy) / det;
            const v = ((cy - ay) * dx + (ax - cx) * dy) / det;
            const w = 1 - u - v;
            if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
            const p = y * size + x,
              z = u * points[a + 2] + v * points[b + 2] + w * points[c + 2];
            if (z < depth[p]) continue;
            depth[p] = z;
            if (texture) {
              const { atlas, uv } = texture;
              const ia = indices[j] * 2,
                ib = indices[j + 1] * 2,
                ic = indices[j + 2] * 2;
              const tx = Math.min(atlas.width - 1, Math.floor((u * uv[ia] + v * uv[ib] + w * uv[ic]) * atlas.width));
              const ty = Math.min(atlas.height - 1, Math.floor((u * uv[ia + 1] + v * uv[ib + 1] + w * uv[ic + 1]) * atlas.height));
              const offset = 4 * (tx + ty * atlas.width);
              for (let k = 0; k < 3; k++) pixels[p * 3 + k] = byte(linear[atlas.albedo[offset + k]] * lux);
            } else if (colors) {
              for (let k = 0; k < 3; k++) pixels[p * 3 + k] = byte((u * colors[a + k] + v * colors[b + k] + w * colors[c + k]) * lux);
            }
          }
      }
    });
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const p = (y * size + x) * 2;
        const output = y * (1 + 4 * width) + 1 + (x + frame * side) * 4;
        const border = frame && x === 0;
        const bg = border ? 55 : Math.round(40 - (y * 14) / side);
        // Average only the covered samples when compositing the same
        // turntable over a different background in the offline guide.
        let count = 4;
        if (transparent) {
          for (let a = 0; a < 4; a++) if (depth[p + (a % 2) + (a >> 1) * size] === -Infinity) count--;
          if (!count) continue;
        }
        for (let k = 0; k < 3; k++) {
          let value = 0;
          for (let a = 0; a < 4; a++) {
            const n = p + (a % 2) + (a >> 1) * size;
            value += depth[n] === -Infinity ? (transparent ? 0 : bg + 5 * k) : pixels[n * 3 + k];
          }
          image[output + k] = Math.round(value / count);
        }
        image[output + 3] = Math.round(255 * count / 4);
      }
  });
  return pngImage(width, side, image);
}
