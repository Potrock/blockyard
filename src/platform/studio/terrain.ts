import * as THREE from 'three';
import { loadEngine } from '../engine/wasm';
import { colors } from '../api/materials';
import { builtinTextures } from '../render/textures';
import { builtinFaces } from '../world/blocks';
import type { Box } from './project';
import type { BlockDefinition } from '../api/types';

import { groundGeometry, type GroundInput, type GroundTile, type GroundOutput, type Swatch } from './ground-geometry';
import { compileGround } from './ground-worker';

const tile = 32;
export interface PreviewTile {
  pixels: Uint8Array;
  top?: Uint8Array;
  boxes?: BlockDefinition['boxes'];
  glow?: number;
}
type TilePaint = Record<string, ((x: number, y: number) => string) | PreviewTile>;
function paint(pixels: Uint8Array, size: number, swatches: Swatch[], layers?: Uint8Array, custom?: TilePaint) {
  for (const { block, face, x, y } of swatches) {
    const draw = custom?.[block];
    const layer = !draw && layers ? builtinFaces(block)?.[face] : undefined;
    const flat = colors[block] ?? 0x997553;
    for (let j = -8; j < 24; j++)
      for (let i = -8; i < 24; i++) {
        // Eight pixels of gutter isolate the tile through three mip levels at overview scale.
        const u = Math.min(15, Math.max(0, i)),
          v = Math.min(15, Math.max(0, j));
        const index = ((y + j) * size + x + i) * 4;
        let red = flat >> 16,
          green = (flat >> 8) & 255,
          blue = flat & 255;
        if (draw && typeof draw !== 'function') {
          const source = face === 2 && draw.top ? draw.top : draw.pixels;
          const offset = (v * 16 + u) * 4;
          red = source[offset];
          green = source[offset + 1];
          blue = source[offset + 2];
          pixels[index + 3] = source[offset + 3];
        } else if (draw) {
          const rgb = parseInt(draw(u, v).slice(1), 16);
          red = rgb >> 16;
          green = (rgb >> 8) & 255;
          blue = rgb & 255;
        } else if (layers && layer !== undefined) {
          const source = (layer * 256 + v * 16 + u) * 4;
          red = layers[source];
          green = layers[source + 1];
          blue = layers[source + 2];
          if (block === 'oak_leaves') {
            const shade = layers[source + 3] ? 1 : 0.64;
            red *= 0.32 * shade;
            green *= 0.79 * shade;
            blue *= 0.42 * shade;
          } else if (block === 'grass_block' && !layers[source + 3]) {
            red *= 0.63;
            green *= 0.95;
            blue *= 0.39;
          } else if (block.endsWith('_wool')) {
            // Keep the template colour while letting the engine's fabric pattern show through.
            const amount = (red + green + blue) / 900 + 0.55;
            red = (flat >> 16) * amount;
            green = ((flat >> 8) & 255) * amount;
            blue = (flat & 255) * amount;
          }
        }
        pixels[index] = Math.min(255, red);
        pixels[index + 1] = Math.min(255, green);
        pixels[index + 2] = Math.min(255, blue);
        if (!draw || typeof draw === 'function') pixels[index + 3] = 255;
      }
  }
}

/** Cull buried surfaces, bake corner occlusion, and upload the terrain as a single indexed
 * mesh. The scene is usable before the shared terrain textures finish loading. */
export function studioGround(boxes: Box[], lean = false, invalidate?: () => void, custom?: TilePaint, floor?: GroundInput['floor']) {
  const names = new Map<string, number>();
  const bounds = new THREE.Box3(),
    point = new THREE.Vector3();
  const rows = new Int16Array(boxes.length * 7);
  let at = 0;
  for (const [x, y, z, w, h, d, block] of boxes) {
    let id = names.get(block);
    if (id === undefined) {
      id = names.size;
      names.set(block, id);
    }
    rows[at++] = x;
    rows[at++] = y;
    rows[at++] = z;
    rows[at++] = w;
    rows[at++] = h;
    rows[at++] = d;
    rows[at++] = id;
    bounds.expandByPoint(point.set(x - 0.5, y - 70.5, z - 0.5));
    bounds.expandByPoint(point.set(x + w - 0.5, y + h - 70.5, z + d - 0.5));
  }
  const side = THREE.MathUtils.ceilPowerOfTwo(Math.ceil(Math.sqrt(Math.max(1, names.size * 3))));
  const size = tile * side;
  const tiles: GroundTile[] = [];
  const swatches: Swatch[] = [];
  for (const block of names.keys()) {
    const parts = [0, 2, 3].map((face) => {
      const offset = swatches.length;
      const swatch = { block, face, x: 8 + (offset % side) * tile, y: 8 + Math.floor(offset / side) * tile };
      swatches.push(swatch);
      return swatch;
    });
    const t = custom?.[block];
    const details = typeof t === 'object' ? t : undefined;
    tiles.push({
      name: block,
      faces: [parts[0], parts[0], parts[1], parts[2], parts[0], parts[0]],
      boxes: details?.boxes,
      glow: details?.glow,
    });
  }
  const pixels = new Uint8Array(size * size * 4);
  paint(pixels, size, swatches, undefined, custom);
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  let disposed = false;
  map.addEventListener('dispose', () => {
    disposed = true;
  });
  if (swatches.some((s) => !custom?.[s.block]))
    void loadEngine().then(
      () => {
        if (disposed) return;
        paint(pixels, size, swatches, builtinTextures().albedo, custom);
        map.needsUpdate = true;
        invalidate?.();
      },
      () => {
        /* The swatches remain usable without the simulation. */
      },
    );

  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.87, alphaTest: tiles.some((t) => t.boxes) ? 0.25 : 0 }),
  );
  const input: GroundInput = { boxes: rows, size, tiles, floor, lean };
  mesh.receiveShadow = mesh.castShadow = !lean;
  const install = ({ position, normal, color, uv, index }: GroundOutput) => {
    for (const [key, values, count] of [
      ['position', position, 3],
      ['normal', normal, 3],
      ['color', color, 3],
      ['uv', uv, 2],
    ] as const)
      geometry.setAttribute(key, new THREE.BufferAttribute(values, count));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));

    mesh.visible = true;
    mesh.userData.buildingTerrain = false;
  };
  if (invalidate && boxes.length > 1200 && typeof Worker !== 'undefined') {
    geometry.boundingBox = bounds;
    geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    mesh.visible = false;
    mesh.userData.buildingTerrain = true;
    compileGround(
      input,
      () => disposed,
      (data) => {
        if (disposed) return;
        install(data);
        invalidate();
      },
    );
  } else install(groundGeometry(input));
  return mesh;
}
