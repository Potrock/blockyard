import * as THREE from 'three';
import type { BlockTexture } from '../api/types';
import { coastalBlocks, coastScenery, islandMap, islandStructures, sea, type SeaChart } from '../art/coast';
import type { ArtFinish } from '../art/direction';
import type { CourseProp } from '../art/courses';
import { MicroModel } from '../art/micro/model';
import { mottled, painted, pixelArt } from '../render/blocktextures';
import { studioGround, type PreviewTile } from './terrain';
import type { Box } from './project';

function tile(t: BlockTexture) {
  if (typeof t === 'string') throw Error('Expected a local painted coastal tile');
  if ('paint' in t) return painted(t);
  if ('pixels' in t) return pixelArt(t);
  return mottled(t).pixels;
}

const tiles = new Map<ArtFinish, Record<string, PreviewTile>>();
function paints(finish: ArtFinish) {
  const cached = tiles.get(finish);
  if (cached) return cached;
  const atlas: Record<string, PreviewTile> = {};
  for (const [key, def] of Object.entries(coastalBlocks(finish))) {
    const tx = def.texture!;
    const { boxes, glow } = def;
    const shape =
      boxes ??
      (def.shape === 'post' ? [[6, 0, 6, 10, 16, 10] as const] : def.shape === 'fence' ? [[5, 0, 5, 11, 16, 11] as const] : undefined);
    const faces = typeof tx === 'object' && !('color' in tx) && !('paint' in tx) && !('pixels' in tx) ? tx : undefined;
    const pixels = tile(faces ? faces.all! : (tx as BlockTexture));
    atlas[key] = { pixels, top: faces?.top ? tile(faces.top) : undefined, boxes: shape?.map((v) => [...v]), glow };
  }
  atlas.surf = { pixels: tile({ color: '#37cfc6', noise: 0.028, scale: 4 }) };
  atlas.reef = { pixels: tile({ color: '#24acbc', noise: 0.028, scale: 4 }) };
  tiles.set(finish, atlas);
  return atlas;
}

/** The game's pennants, sailboats, flowers and market goods. Use the same
 * blueprint and pivot, compiling one skin per design off the input thread. */
function dressing(plan: SeaChart, atlas: Record<string, PreviewTile>) {
  const props: CourseProp[] = [];
  const colors: Record<string, number> = {};
  for (const [key, { pixels }] of Object.entries(atlas)) {
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3]) {
        r += pixels[i];
        g += pixels[i + 1];
        b += pixels[i + 2];
        n++;
      }
    colors[key] = ((r / n) << 16) | ((g / n) << 8) | (b / n);
  }
  for (const [i, { blueprint, pivot, placements, scale }] of coastScenery(plan).entries()) {
    const make = () => {
      const model = new MicroModel(2);
      blueprint.forEach((x, y, z, block) => {
        const rgb = colors[String(block).split('[', 1)[0]];
        if (rgb !== undefined) model.box(x + 0.5 - pivot.x, y - pivot.y, z + 0.5 - pivot.z, 1, 1, 1, rgb);
      });
      return model;
    };
    for (const p of placements) props.push({ name: 'coast-' + i, make, ...p, scale, yaw: p.yaw ?? 0, backdrop: true, shadow: false });
  }
  return props;
}

/** One indexed skin for all islands, culling buried faces, and a separate
 * sheet for the sea. Grounding and picking use the real stamped columns. */
export function islandStage(plan: SeaChart, finish: ArtFinish = 'Harbor', lean = false, invalidate?: () => void) {
  const field = islandMap(plan);
  const atlas = paints(finish);
  const cell = (x: number, y: number, z: number) => (y * 512 + z + 256) * 512 + x + 256;
  const cells = new Map<number, string>();
  const surface = ['shell_sand', 'island_turf', 'island_turf', 'shell_sand', 'plum_rock'];
  for (let iz = 0; iz < field.depth; iz++)
    for (let ix = 0; ix < field.width; ix++) {
      const n = iz * field.width + ix,
        y = field.heights[n] >> 8;
      if (y < sea - 5) continue;
      const x = ix + field.origin.x,
        z = iz + field.origin.z;
      if (y < sea) {
        cells.set(cell(x, sea - 1, z), y >= sea - 2 ? 'surf' : 'reef');
        continue;
      }
      for (let j = sea; j <= y; j++) cells.set(cell(x, j, z), j === y ? surface[field.zones[n]] : 'shell_sand');
    }
  for (const b of islandStructures(plan)) {
    b.forEach((x, y, z, block) => {
      if (y < sea - 1) return;
      const name = String(block).split('[', 1)[0],
        id = cell(x, y, z);
      if (name === 'air') cells.delete(id);
      else cells.set(id, name);
    });
  }
  const boxes: Box[] = [];
  for (const [id, key] of cells) boxes.push([(id % 512) - 256, id >> 18, ((id >> 9) % 512) - 256, 1, 1, 1, key]);
  const mesh = studioGround(boxes, lean, invalidate, atlas, sea);
  const extent = Math.max(...plan.islands.map((i) => Math.max(Math.abs(i.x), Math.abs(i.z + 15)) + i.radius + 14));
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * extent, 2 * extent).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x187b9f, roughness: 0.64 }),
  );
  ocean.position.set(0, sea - 70.56, -15);
  mesh.add(ocean);
  const ground = (x: number, z: number, ceiling = Infinity) => {
    if (x < -256 || z < -256 || x >= 256 || z >= 256) return -Infinity;
    for (let y = Math.min(240, Math.floor(ceiling)) - 1; y >= sea; y--) {
      if (cells.has(cell(Math.floor(x), y, Math.floor(z)))) return y + 1;
    }
    return -Infinity;
  };
  return { mesh, ground, scenery: () => dressing(plan, atlas) };
}
