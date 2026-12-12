import * as THREE from 'three';
import type { Surface } from './gltf';

/** A non-indexed primitive, in the combined item's vertex order. */
export interface PaintRange {
  start: number;
  count: number;
  material: THREE.MeshStandardMaterial;
}

interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

function pixels(t: THREE.Texture): Pixels | null {
  const src = t.image as (CanvasImageSource & Pixels) | null;
  if (!src?.width || !src.height) return null;
  if (src.data) return src;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024, src.width);
  canvas.height = Math.min(1024, src.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function sampler(t: THREE.Texture | null, cache: Map<THREE.Texture, Pixels | null>) {
  if (!t) return null;
  if (!cache.has(t)) cache.set(t, pixels(t));
  const img = cache.get(t);
  if (!img) return null;
  return (x: number, y: number, channel: number) => {
    const i = Math.floor(x * img.width),
      j = Math.floor(y * img.height);
    return img.data[4 * ((t.flipY ? img.height - j - 1 : j) * img.width + i) + channel];
  };
}

function atlas(data: Uint8Array, width: number, height: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, width, height);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Pack imported materials for one draw across pickups, inventory, hands and third person.
 * Author each part in UV0's unit square. Each tile gets a repeated one-texel gutter to keep
 * neighbouring colours out of its bilinear samples. Single-material assets normally skip this.
 */
export function itemAtlas(geometry: THREE.BufferGeometry, ranges: PaintRange[]) {
  const slots = [...new Set(ranges.map((p) => p.material))];
  if (!slots.length) return null;
  if (slots.length === 1 && (!slots[0].map || !slots[0].color || slots[0].color.getHex() === 0xffffff)) return null;
  const cols = Math.ceil(Math.sqrt(slots.length));
  const rows = Math.ceil(slots.length / cols);
  const limit = Math.floor(2048 / cols) - 2;
  if (limit < 1) return null;
  let size = 2;
  for (const m of slots) {
    for (const t of [m.map, m.metalnessMap, m.roughnessMap, m.emissiveMap]) {
      const image = t?.image as Pixels | undefined;
      if (image) size = Math.max(size, image.width, image.height);
    }
  }
  size = Math.min(size, limit, 1024);
  const span = size + 2;
  const width = cols * span;
  const height = rows * span;
  const base = new Uint8Array(width * height * 4);
  const mr = new Uint8Array(base.length);
  const glow = new Uint8Array(base.length);
  const tiles = new Map<THREE.Material, [number, number]>();
  const cache = new Map<THREE.Texture, Pixels | null>();
  const rgb = new THREE.Color();
  slots.forEach((m, index) => {
    const left = span * (index % cols);
    const top = span * Math.floor(index / cols);
    tiles.set(m, [left + 1, top + 1]);
    const color = sampler(m.map, cache);
    const metal = sampler(m.metalnessMap, cache);
    const rough = sampler(m.roughnessMap, cache);
    const light = sampler(m.emissiveMap, cache);
    for (let y = 0; y < span; y++) {
      const v = (THREE.MathUtils.clamp(y, 1, size) - 0.5) / size;
      for (let x = 0; x < span; x++) {
        const u = (THREE.MathUtils.clamp(x, 1, size) - 0.5) / size;
        const i = 4 * ((top + y) * width + left + x);
        if (color) rgb.setRGB(color(u, v, 0) / 255, color(u, v, 1) / 255, color(u, v, 2) / 255, THREE.SRGBColorSpace);
        else rgb.setRGB(1, 1, 1);
        if (m.color) rgb.multiply(m.color);
        rgb.convertLinearToSRGB();
        base[i] = Math.round(rgb.r * 255);
        base[i + 1] = Math.round(rgb.g * 255);
        base[i + 2] = Math.round(rgb.b * 255);
        base[i + 3] = Math.round((color?.(u, v, 3) ?? 255) * m.opacity);
        mr[i + 1] = Math.round((rough?.(u, v, 1) ?? 255) * (m.roughness ?? 1));
        mr[i + 2] = Math.round((metal?.(u, v, 2) ?? 255) * (m.metalness ?? 0));
        mr[i + 3] = glow[i + 3] = 255;
        glow[i] = light?.(u, v, 0) ?? 0;
      }
    }
  });
  const uv = geometry.getAttribute('uv');
  for (const { material, start, count } of ranges) {
    const [x, y] = tiles.get(material)!;
    for (let i = start; i < start + count; i++) {
      uv.setXY(
        i,
        (x + THREE.MathUtils.clamp(uv.getX(i), 0, 1) * size) / width,
        (y + THREE.MathUtils.clamp(uv.getY(i), 0, 1) * size) / height,
      );
    }
  }
  const surface: Surface = { map: atlas(mr, width, height, false), metal: 1, rough: 1 };
  return { albedo: atlas(base, width, height, true), emissive: atlas(glow, width, height, false), surface };
}
