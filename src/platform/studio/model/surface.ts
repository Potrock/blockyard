import { Color, SRGBColorSpace, type Vector3 } from 'three';
import type { Surface } from './mesh-source';

function wrap(t: number, mode: number) {
  if (mode === 33071) return Math.min(1, Math.max(t, 0));
  if (mode === 33648) return 1 - Math.abs(t - 2 * Math.floor(t / 2) - 1);
  return t - Math.floor(t);
}
/** Sample base colour, vertex colours, texture and alpha cutoff at barycentric coordinates. */
export function sampleSurface(surface: Surface, start: number, b: Vector3, sampled: Color) {
  const { indices, colors, texture, uv, cutoff } = surface;
  const i = indices[start],
    j = indices[start + 1],
    k = indices[start + 2];
  const read = (c: number) => b.x * colors[4 * i + c] + b.y * colors[4 * j + c] + b.z * colors[4 * k + c];
  let alpha = read(3);
  sampled.setRGB(read(0), read(1), read(2));
  if (texture && uv) {
    const { image, wrapS, wrapT } = texture;
    const at = (d: number) => b.x * uv[2 * i + d] + b.y * uv[2 * j + d] + b.z * uv[2 * k + d];
    const x = Math.min(image.width - 1, Math.floor(wrap(at(0), wrapS) * image.width));
    const y = Math.min(image.height - 1, Math.floor(wrap(at(1), wrapT) * image.height));
    const n = (x + y * image.width) * 4,
      p = image.data;
    tint.setRGB(p[n] / 255, p[n + 1] / 255, p[n + 2] / 255, SRGBColorSpace);
    sampled.multiply(tint);
    alpha *= p[n + 3] / 255;
  }
  return alpha >= cutoff;
}
const tint = new Color();
