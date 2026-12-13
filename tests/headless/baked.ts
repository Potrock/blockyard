import { deepStrictEqual, throws } from 'node:assert';
import { readFileSync } from 'node:fs';
import { TerrainGen } from '@engine/voxel_engine.js';
import { packMap } from '../../scripts/baked-maps';
import { unpackMap } from '../../src/platform/world/baked';
import { Blueprint } from '../../src/platform/api/blueprint';
import { loadEngineSync } from '../../src/platform/engine/wasm';
import { applyWorldConfig, worldGenConfig } from '../../src/platform/workers/config';
import links from '../../src/games/golf/course/footing.baked';
import islands from '../../src/games/bedwars/layout.baked';
import towns from '../../src/games/blockfront/layout.baked';
import streets from '../../src/games/callofblocky/layout.baked';
import { check } from './_harness';

function chunks(structures: Blueprint[], id = 1, natural = false) {
  const world = { structures, terrain: natural ? undefined : 'void' as const };
  const resolve = (b: string | number) => b === 'air' ? 0 : id + (String(b).length % 5);
  const compact = worldGenConfig({ world }, resolve);
  const packed = compact.packedBlueprints;
  check(packed && !compact.blueprints.length, 'send one buffer of resolved runs');
  const ordinary = structures.map(s => s.build(resolve));
  const visited = new Set<string>();
  const a = new TerrainGen(937);
  const b = new TerrainGen(937);
  try {
    applyWorldConfig(a, { ...compact, packedBlueprints: undefined, blueprints: ordinary });
    applyWorldConfig(b, structuredClone(compact));
    // A failed replacement must leave the previous layout in place.
    throws(() => b.set_packed_blueprints(packed.subarray(0, packed.length - 1)));
    for (const { origin: o, size } of structures) {
      for (let z = Math.floor(o.z / 16); z <= Math.floor((o.z + size.z - 1) / 16); z++) {
        for (let x = Math.floor(o.x / 16); x <= Math.floor((o.x + size.x - 1) / 16); x++) {
          const key = x + ',' + z;
          if (visited.has(key)) continue;
          visited.add(key);
          deepStrictEqual(a.generate(x, z), b.generate(x, z), 'same chunk bytes at ' + key);
        }
      }
    }
  } finally {
    a.free();
    b.free();
  }
  return { tiles: visited.size, bytes: packed.byteLength, expanded: ordinary.reduce((n, item) => n + item.data.length, 0) };
}

/** The build step must preserve cell order, unset cells, map details and collision
 * shapes. Resolve palette names separately for each room after decoding. */
export default function baked() {
  loadEngineSync(readFileSync('engine/pkg/voxel_engine_bg.wasm'));
  const blueprint = new Blueprint({ x: -17, y: 7, z: 15 }, { x: 256, y: 2, z: 128 });
  blueprint.set(-17, 7, 15, 'local').set(16, 7, 17, 7).set(238, 8, 142, 'air');
  const packed = packMap({ blueprint, caption: 'Port 🪸' });
  const out = unpackMap(packed) as { blueprint: Blueprint; caption: string };
  const overlay = new Blueprint({ x: -19, y: -1, z: 10 }, { x: 38, y: 260, z: 11 })
    .set(-17, 7, 15, 'air').set(12, 0, 18, 'woven').set(15, 255, 15, 'top').set(-4, 257, 13, 'outside');
  const pair = unpackMap(packMap([blueprint, overlay])) as Blueprint[];
  chunks(pair);
  chunks(pair, 7, true);
  chunks([...pair].reverse(), 16);
  pair[0].set(-17, 7, 15, 'edit');
  const edited = worldGenConfig({ world: { structures: pair } }, b => b === 'edit' ? 9 : 1);
  check(!edited.packedBlueprints && edited.blueprints.length === 2 && edited.blueprints[0].data[0] === 9, 'mixed edits fall back in order');
  check(out.caption === 'Port 🪸' && out.blueprint instanceof Blueprint, 'decode metadata and real blueprints');
  for (const id of [91, 7]) deepStrictEqual(out.blueprint.build(() => id), blueprint.build(() => id));
  const shifted = out.blueprint.moved({ x: 9, y: 0, z: 0 });
  shifted.set(-8, 7, 15, 'other');
  check(shifted.get(-8, 7, 15) === 'other' && out.blueprint.get(-17, 7, 15) === 'local', 'editing a moved copy leaves the packed source intact');
  deepStrictEqual(out.blueprint.toData(), blueprint.toData());
  check(out.blueprint.get(10, 7, 15) === undefined, 'untouched cells survive long runs');
  throws(() => Blueprint.fromRuns(blueprint.origin, blueprint.size, ['air'], new Uint8Array([0, 128])).build(() => 0));
  throws(() => packMap({ update: () => {} }));
  throws(() => packMap({ bad: NaN }));
  const zero = new Blueprint({ x: -0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
  const pose = unpackMap(packMap({ yaw: -0, zero, text: '{"$negativeZero":true}' })) as { yaw: number; zero: Blueprint; text: string };
  check(Object.is(pose.yaw, -0) && Object.is(pose.zero.origin.x, -0) && pose.text === '{"$negativeZero":true}', 'negative zero survives, including a nested coordinate');
  for (const build of [links, islands, towns, streets]) {
    const initial = build();
    const encoded = packMap(initial);
    const read = unpackMap(encoded);
    const all: Blueprint[] = [];
    function collect(value: unknown) {
      if (value instanceof Blueprint) all.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    }
    collect(read);
    const result = chunks(all);
    check(result.tiles > 0 && result.bytes < result.expanded / 4, 'baked layout crosses the worker boundary at under a quarter size');
    console.log(`    ${all.length} structures, ${result.tiles} chunks, ${result.expanded} → ${result.bytes} bytes`);
    const canonical = (value: unknown): unknown => {
      if (value instanceof Blueprint) return { bytes: value.build(id => String(id).length), data: value.toData() };
      if (Array.isArray(value)) return value.map(canonical);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, canonical(child)]));
      return value;
    };
    deepStrictEqual(canonical(read), canonical(initial));
    check(packMap(read) === encoded, 'repacking is deterministic');
  }
}
