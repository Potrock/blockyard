import * as THREE from 'three';
import type { WorldLighting } from '../api/types';

// A full turn at ~326 pixels per radian. Rows 0–12 lie below the horizon.
// Colours are linear lighting weights. Sky texels stay transparent black
// so filtering never introduces a dark outline around the silhouette.
const width = 2048,
  height = 128;
type Backdrop = NonNullable<WorldLighting['backdrop']>;

function hash(i: number) {
  let n = Math.imul(i ^ 0x7a5b9d13, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Linearly interpolated nodes with a periodic boundary, also for negative x. */
function wave(x: number, period: number, seed: number) {
  const u = x / period;
  const i = Math.floor(u);
  const mask = width / period - 1;
  const a = hash(seed + (i & mask));
  return a + (hash(seed + ((i + 1) & mask)) - a) * (u - i);
}

export function horizon(preset: Backdrop) {
  const bytes = new Uint8Array(width * height * 4);
  const mesa = preset === 'mesa';
  const alpine = preset === 'alpine';
  function point(x: number, y: number, rgb: number) {
    const offset = ((x & (width - 1)) + y * width) * 4;
    bytes[offset] = rgb >> 16;
    bytes[offset + 1] = rgb >> 8;
    bytes[offset + 2] = rgb;
    bytes[offset + 3] = 255;
  }
  // Distant, pale range to break up the sky between the larger peaks.
  for (let x = 0; x < width; x += 2) {
    const a = wave(x, 128, 591) * 24 + wave(x, 32, 282) * 17 + wave(x, 8, 163) * 5;
    const y = (preset === 'hills' ? 37 + a * 0.72 : 45 + a) | 0;
    for (let j = 0; j < y; j++) {
      const c = mesa ? 0x765673 : 0x365f97;
      point(x, j, c);
      point(x + 1, j, c);
    }
  }
  // Overlap independent peaks, sweeping continuously through azimuth 0.
  // Project a broken ridge down each face, then cut the snowline into it.
  if (alpine || mesa)
    for (let n = 0; n < 16; n++) {
      const x0 = Math.round(n * 128 + hash(74 + n) * 92);
      const top = 69 + Math.floor(hash(932 + n) * 41);
      const slope = 0.49 + hash(633 + n) * 0.28;
      const left = 0.73 + hash(817 + n) * 0.65;
      const shelf = mesa ? 9 + Math.floor(hash(879 + n) * 37) : 0;
      const seed = 92 * n;
      for (let dx = -190; dx <= 190; dx += 2) {
        const x = x0 + dx;
        const off = Math.max(0, Math.abs(dx) - shelf);
        const fall = mesa ? Math.min(off * 3.8, 26 + off * 0.66) : off * slope * (dx < 0 ? left : 1);
        const cut = wave(x, 16, seed + 7) * 9 + wave(x, 4, seed + 62) * 3;
        const y = Math.floor(top - fall + (mesa ? -cut * 0.35 : 5 - cut));
        const snow = top * 0.72 + wave(x, 16, seed + 112) * 14 + wave(x, 4, seed + 217) * 6 - 7;
        const ledge = wave(x, 32, seed + 529) * 16 - 10;
        const face = wave(x, 8, seed + 23);
        for (let j = 17; j <= y; j++) {
          const depth = top - j;
          const edge = dx + depth * 0.24 + ledge + ((depth >> 2) % 3) * 2;
          const light = edge < 0;
          let c: number;
          if (mesa) {
            const band = (depth + (dx >> 4)) & 15;
            const lip = depth < 5 || band < 3;
            const flank = light && (face > 0.24 || depth > 32);
            c = flank ? (lip ? 0xd47943 : 0x9c4330) : lip ? 0x703849 : 0x4e2843;
            if (depth > 40 && !lip) c = flank ? 0x925358 : 0x613c59;
          } else if (j > snow || (j > snow - 9 && face > 0.83)) {
            c = light ? 0xe8f4ff : edge < 6 || face > 0.8 ? 0x82b4da : 0x548cc7;
          } else {
            const stripe = (Math.abs(edge) + (depth >> 1) * 2) % 29;
            const facet = stripe > 23 && depth > 13 && face > 0.23;
            c = light ? (facet ? 0x244c86 : 0x31629c) : facet ? 0x224477 : 0x162f5d;
            if (j < 52 + ledge * 0.5) c = light ? 0x386795 : 0x274e83;
          }
          point(x, j, c);
          point(x + 1, j, c);
        }
      }
    }

  // Low wooded ridges. Each layer has a different wavelength, treeline
  // and valley mist. Keep a gap between tree shapes, especially at phone scale.
  for (let k = 0; k < 3; k++) {
    const seed = k * 234;
    const base = 36 - k * 10;
    const span = (preset === 'hills' ? 48 : 32) - 6 * k;
    const colors = mesa ? [0x7f4444, 0x522a36, 0x281c28] : [0x153e59, 0x0b333e, 0x042028];
    const caps = mesa ? [0xb56546, 0x95432e, 0x5e3023] : [0x1d5d66, 0x125345, 0x093832];
    const step = mesa ? 9 : 3 + k;
    for (let x = 0; x < width; x++) {
      const u = x - (x % step);
      const shape = wave(x, 128, seed + 86) * 0.67 + wave(x, 64, seed + 167) * 0.25 + wave(x, 16, seed + 391) * 0.08;
      const y = Math.round(base + shape * span);
      const crown = hash(seed + u);
      const d = Math.abs(x - u - (step >> 1));
      const pine = mesa ? 0 : Math.max(0, Math.floor(crown * (6 + k) - d * 2));
      const cap = 1 + Math.floor(wave(x, 32, seed + 197) * 4);
      for (let j = 0; j <= y + pine; j++) {
        point(x, j, j > y - cap ? caps[k] : colors[k]);
      }
    }
  }
  const texture = new THREE.DataTexture(bytes, width, height);
  texture.name = `Horizon ${preset}`;
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
