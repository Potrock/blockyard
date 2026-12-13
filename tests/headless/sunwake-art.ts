import type { BlockDefinition, Blueprint } from '@platform';
import { archipelago, islandSites } from '@platform/art';
import { check } from './_harness';
import { plan, shared } from '../../src/games/sunwake/shared';
import { sceneryPlan, props, surface } from '../../src/games/sunwake/client/designs';
import meta from '../../src/games/sunwake/meta';

function physical(catalog: Record<string, BlockDefinition>, id: string) {
  if (id === 'air' || id.startsWith('rope_ladder')) return id;
  const def = catalog[id] ?? {};
  const shape = def.shape ?? (id === 'poppy' || id === 'dandelion' ? 'cross' : 'cube');
  return JSON.stringify([shape, def.boxes, def.climbable, def.solid ?? shape !== 'cross', def.light ?? 0]);
}

function footprints() {
  const standard = archipelago(meta, { seed: plan.seed, count: plan.islands.length - 1 }).shared;
  const before = standard.world!.structures as Blueprint[];
  const after = shared.world!.structures as Blueprint[];
  check(before.length === after.length, 'same terrain stamps');
  check(plan.islands.slice(1).flatMap(islandSites).length > 0, 'default coast builders work as standalone callbacks');
  let cells = 0;
  for (const [i, old] of before.entries()) {
    const current = after[i];
    let delta = 0;
    old.forEach((x, y, z, from) => {
      cells++;
      delta++;
      const to = current.get(x, y, z);
      if (to === from) return;
      check(
        typeof from === 'string' && typeof to === 'string' && physical(standard.blocks!, from) === physical(shared.blocks!, to),
        'collision or light changed at ' + [x, y, z] + ' (' + from + ' → ' + to + ')',
      );
    });
    current.forEach(() => delta--);
    check(!delta, 'no extra collision cells in stamp ' + i);
  }
  return cells;
}

export default function sunwakeArt() {
  const cells = footprints();
  const plan = sceneryPlan();
  const names = new Set<string>();
  let near = 0,
    far = 0;
  for (const [index, design] of plan.entries()) {
    if (names.has(design.name)) continue;
    names.add(design.name);
    for (const distant of design.detail ? [false, true] : [false]) {
      const data = surface(plan, { index, far: distant });
      check(data.indices.length > 0 && data.positions.every(Number.isFinite), design.name + ' has a valid surface');
      if (!design.detail) continue;
      if (distant) {
        check(!data.castShadow, 'distant scenery omits shadow casts');
        far += data.indices.length / 3;
      } else near += data.indices.length / 3;
    }
  }
  check(far > 0 && far < near * 0.4, 'simpler meshes at sailing distance');
  for (const skin of Object.keys(props)) {
    const mesh = surface(plan, { index: -1, far: false, skin });
    check(mesh.indices.length > 0 && mesh.positions.every(Number.isFinite), 'renderable ' + skin);
    if (skin === 'lit' || skin === 'sunstone')
      check(
        mesh.emissive?.some((v) => v > 0),
        'beacons glow after sundown',
      );
  }
  console.log(
    `  Sunwake retains ${cells} stamped cells. ${names.size} scenery models and ${Object.keys(props).length} prop skins. Distant meshes use ${Math.round((far * 100) / near)}% of close triangles.`,
  );
}
