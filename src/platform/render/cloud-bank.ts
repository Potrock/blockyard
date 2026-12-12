import * as THREE from 'three';

/**
 * A seamless band of cumulus silhouettes. Paint the lobes and the light on their
 * leading edges once. The sky can relight the whole band with one RG sample.
 * Red is coverage, green is the amount of sunlight (premultiplied).
 */
export function cloudBank() {
  const w = 1536,
    h = 320;
  const data = new Uint8Array(w * h * 2);
  let seed = 83101;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function puff(cx: number, cy: number, rx: number, ry: number, opacity: number, light: number) {
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(h, Math.ceil(cy + ry));
    for (let y = y0; y < y1; y++) {
      const v = (y + 0.5 - cy) / ry;
      const span = rx * Math.pow(Math.max(0, 1 - v * v), 0.4);
      const left = Math.round(cx - span),
        right = Math.round(cx + span);
      for (let x = left; x < right; x++) {
        const u = (x - cx) / rx;
        const i = 2 * (y * w + ((x + w) % w));
        // A broad cool base, small planes of light on the flanks, a bright rim on top.
        const q = v + u * 0.32 + (2 * u * u - 1) * 0.17;
        const value = (q > 0.72 ? 1 : q > 0.18 ? 0.84 : q > -0.43 ? 0.49 : 0.15) * light;
        data[i] = Math.round(255 * opacity);
        data[i + 1] = Math.round(255 * opacity * value);
      }
    }
  }

  function bank(x: number, y: number, r: number, opacity: number) {
    // Clusters with an off-centre peak and a wind-sheared shelf.
    for (let n = 0; n < 9; n++) {
      const a = (n - 4) / 4;
      const radius = r * (1.05 - Math.abs(a - 0.18) * 0.64) * (0.63 + random() * 0.55);
      puff(x + a * r * 1.44, y + radius * 0.64, radius, radius * (0.67 + random() * 0.51), opacity, 1);
    }
    for (let n = 0; n < 6; n++) {
      const radius = (0.24 + random() * 0.18) * r;
      puff(x + (random() - 0.5) * r * 2.65, y + radius * 0.27, radius * 1.6, radius, opacity, 0.76);
    }
    puff(x, y, r * 1.72, r * 0.17, opacity, 0.43);
    puff(x - r * 1.25, y - r * 0.2, r * 0.95, Math.max(1, r * 0.05), opacity * 0.8, 0.73);
  }

  // Heights run from below the course in a sky world to above the horizon.
  for (let i = 0; i < 31; i++) bank((i * w) / 31, 155 + random() * 9, 11 + random() * 13, 0.52);
  for (let i = 0; i < 12; i++) bank(((i + 0.45) * w) / 12, 166 + random() * 20, 16 + random() * 24, 0.86);
  for (let i = 0; i < 18; i++) bank(((i + 0.27) * w) / 18, 112 + random() * 22, 15 + random() * 13, 0.75);
  for (let i = 0; i < 11; i++) bank((i * w) / 11, 49 + random() * 29, 25 + random() * 25, 0.87);
  for (let i = 0; i < 23; i++) bank(random() * w, 223 + random() * 62, 4 + random() * 11, 0.67);

  const texture = new THREE.DataTexture(data, w, h, THREE.RGFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
