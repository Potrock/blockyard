import type { TerrainGen } from '@engine/voxel_engine.js';
import type { BlockRef, BlueprintLike, SharedDefinition, TerrainMap } from '../api/types';
import { bakedStructures, Blueprint } from '../api/blueprint';
import type { WorldGenConfig } from './protocol';

/**
 * Building a map or laying out structures can take longer than the connection.
 * These don't depend on the host's seed or block IDs. Resolve each getter once.
 */
export function prepareTerrain({ world }: Pick<SharedDefinition, 'world'>) {
  const map = world?.terrain === 'map' ? world.map : undefined;
  return { map: typeof map === 'function' ? map() : map, structures: world?.structures };
}

/**
 * A game's world settings as the terrain generator takes them: the same on every screen (its
 * terrain workers) and on the server (its own copy of the world).
 */
export function worldGenConfig(def: Pick<SharedDefinition, 'world'>, blockId: (b: BlockRef) => number, terrain = prepareTerrain(def)): WorldGenConfig {
  const w = def.world ?? {};
  return {
    flat: w.terrain === 'flat' ? (w.flatHeight ?? 64) : undefined,
    void: w.terrain === 'void',
    ground: w.terrain === 'void' && w.ground ? { y: w.ground.y, top: blockId(w.ground.top ?? 'grass_block'), fill: blockId(w.ground.fill ?? 'dirt'), depth: w.ground.depth ?? 4 } : undefined,
    terraforms: w.terraform ?? [],
    map: terrain.map ? mapConfig(terrain.map, blockId) : undefined,
    ...structures(terrain.structures ?? [], blockId),
  };
}

/** Preserve stamping order. A mixed or edited set uses the ordinary build
 * path for every entry. A baked map crosses each worker boundary in one
 * compact buffer, even when it's made of thousands of tiny structures. */
function structures(list: BlueprintLike[], blockId: (b: BlockRef) => number): Pick<WorldGenConfig, 'blueprints' | 'packedBlueprints'> {
  const sources = [];
  let bytes = 0;
  let expanded = 0;
  for (const item of list) {
    const packed = bakedStructures.get(item);
    if (!packed || item.build !== Blueprint.prototype.build) return { blueprints: list.map(s => s.build(blockId)) };
    bytes += 29 + packed.palette.length + packed.runs.length;
    expanded += packed.size.x * packed.size.y * packed.size.z;
    sources.push(packed);
  }
  if (!bytes) return { blueprints: [] };
  if (bytes >= expanded) return { blueprints: list.map(s => s.build(blockId)) };
  // engine/src/gen/stamps.rs reads 6 little-endian i32s, a u32 run byte
  // count, the u8 palette length, the resolved block IDs and the runs.
  const packedBlueprints = new Uint8Array(bytes);
  const view = new DataView(packedBlueprints.buffer);
  let at = 0;
  for (const { origin, size, palette, runs } of sources) {
    for (const n of [origin.x, origin.y, origin.z, size.x, size.y, size.z]) {
      view.setInt32(at, n, true);
      at += 4;
    }
    view.setUint32(at, runs.length, true);
    at += 4;
    packedBlueprints[at++] = palette.length;
    for (const block of palette) packedBlueprints[at++] = blockId(block);
    packedBlueprints.set(runs, at);
    at += runs.length;
  }
  return { blueprints: [], packedBlueprints };
}

const TREE_SHAPES = ['oak', 'spruce', 'broad', 'column', 'palm', 'jungle', 'giant', 'dead', 'bush'];
const SCATTER_WHERE = ['on', 'in', 'under'];

/** `'#6ab045'` as [r, g, b]. */
function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`world.map: "${hex}" isn't a colour like #6ab045`);
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** A game's terrain map as the engine takes it: the grids as they are, the palette with its blocks' ids. */
function mapConfig(map: TerrainMap, blockId: (b: BlockRef) => number): NonNullable<WorldGenConfig['map']> {
  const n = map.width * map.depth;
  if (map.heights.length !== n || map.zones.length !== n || (map.water && map.water.length !== n)) throw new Error(`world.map: heights, zones and water need width x depth (${n}) samples each`);
  const id = (b: BlockRef | undefined) => (b === undefined ? undefined : blockId(b));
  const palette = map.palette.map((z) => ({
    top: id(z.surface?.top),
    fill: id(z.surface?.fill),
    depth: z.surface?.depth,
    steep: id(z.surface?.steep),
    steepness: z.surface?.steepness,
    bed: id(z.surface?.bed),
    strata: z.surface?.strata?.map(blockId),
    liquid: id(z.liquid),
    frozen: z.frozen,
    grass: z.grass ? rgb(z.grass) : undefined,
    roughness: z.roughness,
    crags: z.crags,
    trees: z.trees?.map((t) => ({ shape: Math.max(0, TREE_SHAPES.indexOf(t.shape)), log: id(t.log), leaves: id(t.leaves), h: t.height, density: t.density, wet: t.wet })),
    scatter: z.scatter?.map((s) => ({ block: blockId(s.block), density: s.density, where: Math.max(0, SCATTER_WHERE.indexOf(s.where ?? 'on')), size: s.size, clumps: s.clumps })),
  }));
  return {
    x: map.origin.x,
    z: map.origin.z,
    cell: map.cell,
    width: map.width,
    depth: map.depth,
    heights: map.heights,
    zones: map.zones,
    water: map.water ?? new Uint8Array(0),
    outsideHeight: map.outside?.height ?? 30,
    outsideZone: map.outside?.zone ?? 0,
    palette: JSON.stringify(palette),
  };
}

/** Apply a game's world configuration to a generator (workers and the main thread). */
export function applyWorldConfig(gen: TerrainGen, cfg: WorldGenConfig) {
  if (cfg.flat !== undefined) gen.set_flat(cfg.flat);
  if (cfg.void) gen.set_void();
  if (cfg.void && cfg.ground) gen.set_void_ground(cfg.ground.y, cfg.ground.top, cfg.ground.fill, cfg.ground.depth);
  const m = cfg.map;
  if (m) gen.set_map(m.x, m.z, m.cell, m.width, m.depth, m.heights, m.zones, m.water, m.outsideHeight, m.outsideZone, m.palette);
  for (const t of cfg.terraforms) gen.add_terraform(t.x, t.z, t.radius, t.blend, t.height);
  if (cfg.packedBlueprints) gen.set_packed_blueprints(cfg.packedBlueprints);
  for (const b of cfg.blueprints) gen.add_blueprint(b.origin.x, b.origin.y, b.origin.z, b.size.x, b.size.y, b.size.z, b.data);
}
