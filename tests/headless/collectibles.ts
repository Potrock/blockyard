import { HeldModels, type ItemDefinition } from '@platform';
import { collectible, type Collectible } from '@platform/art';
import { palmItemScale, restsOnPalm } from '@platform/client';
import { fitsProp } from '../../src/platform/character/prop';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { check } from './_harness';

/** Ground drops, held inventory and reward animations share the actual baked mesh. */
export default function collectibles() {
  const graphics = new EntityGraphics({} as SharedUniforms);
  const names: Collectible[] = ['gold', 'iron', 'diamond', 'emerald', 'heart', 'apple'];
  const counts: number[] = [];
  let disposed = 0;
  for (const name of names) {
    const recipe = collectible(name);
    check(fitsProp(recipe), name + ' within the wearable budget');
    const model = HeldModels.painted(recipe);
    const def: ItemDefinition = { name, kind: 'misc', hold: { model } };
    const look = graphics.itemLook(def)!;
    const repeat = graphics.itemLook({ ...def, hold: { model: HeldModels.painted(recipe) } })!;
    check(look.model === model && repeat.geometry === look.geometry && repeat.albedo === look.albedo && repeat.emissive === look.emissive,
      name + ' reused across distinct items');
    for (const resource of [look.geometry, look.albedo, look.emissive]) resource.addEventListener('dispose', () => disposed++);
    const geo = look.geometry;
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    const scale = palmItemScale(geo.boundingBox!);
    const size = scale * Math.max(max.y - min.y, max.x - min.x, max.z - min.z);
    check(Math.abs(size - .338) < 1e-5 && Math.abs(min.y) < .001 && max.z > .03, name + ' has depth and a base at the origin');
    check(restsOnPalm(def.hold, true) && !restsOnPalm({ model, grip: [8, 8] }, true), name + ' supports an authored grip');
    const triangles = geo.index!.count / 3;
    check(triangles > 32 && triangles < 2400, name + ' within triangle budget (' + triangles + ')');
    counts.push(triangles);
  }
  // One narrow sprite, deliberately off-centre on a 16x16 tile. Its bottom is at y = -3/16.
  const ink = new Uint8Array(16 * 16 * 4);
  for (let y = 2; y < 11; y++) for (let x = 8; x < 12; x++) ink[(y * 16 + x) * 4 + 3] = 255;
  graphics.addAtlas('ink', 16, 16, ink);
  const sprite = graphics.spriteGeometry({ atlas: 'ink', x: 0, y: 0 }).geometry;
  sprite.computeBoundingBox();
  const { min, max } = sprite.boundingBox!;
  check(min.y === -3 / 16 && max.y === 6 / 16 && min.x === 0 && max.x === 4 / 16, 'ink bounds preserve the sprite pixel coordinates');
  check(restsOnPalm(undefined, false) && !restsOnPalm({}, true) && !restsOnPalm({ rotation: [0, 0, 0] }, false), 'keep authored transforms');
  check(restsOnPalm({ carry: 'support' }, true) && !restsOnPalm({ hand: 'left' }, false), 'import opt-in and left-hand preservation');
  graphics.dispose();
  graphics.dispose();
  check(disposed === 3 * names.length, 'each geometry and texture released exactly once');
  console.log('  ' + names.map((n, i) => n + ' ' + counts[i]).join(' · ') + ' triangles per item, one draw per instance');
}
