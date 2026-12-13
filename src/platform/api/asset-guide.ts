import harbor from './harbor.json';
import parcel from './parcel.json';
import pocket from './pocket.json';
import wild from './wild.json';
import crossing from './crossing.json';
import { packLimits, packModel, readAssetPack, type AssetPack, type PackAsset } from './asset-pack';
import { colors, finishes, materials, type Finish } from './materials';
import { packedPrefabs } from './prefab';

const starter = {
  id: 'quay',
  name: 'Quay',
  finish: 'Harbor',
  assets: [
    {
      id: 'light',
      name: 'Quay light',
      unit: 8,
      boxes: [
        [0, 0, 0, 6, 1, 6, 'stone'],
        [1, 1, 1, 4, 4, 4, 'wood'],
        [0, 5, 0, 6, 1, 6, 'dark'],
        [1, 6, 1, 4, 3, 4, 'glow'],
        [0, 9, 0, 6, 1, 6, 'trim'],
        [1, 10, 1, 4, 1, 4, 'trim'],
        [2, 11, 2, 2, 1, 2, 'accent'],
      ],
    },
  ],
};

export const templates = { starter, harbor, wild, pocket, crossing, parcel };

export function assetGuide(example: keyof typeof templates = 'starter') {
  const pack = readAssetPack(templates[example]);
  return {
    pack,
    examples: Object.keys(templates),
    reference: {
      editableModels:
        'Add models as [{design}] using Model Studio JSON. Use read_api section model_studio. To edit a whole library pack use read_asset_pack with source true. Keep its packRevision with any @ references.',
      originalModels:
        'Use uploadHelper.entry inside creatorKit or read_api section upload_helper. Check the SHA-256 and review the helper. Run locally with --authorize --upload <MCP URL>. Let the creator approve the pack in a browser. Keep base64 and tokens out of chat. To update one GLB use --extend <pack> --revision <packRevision> --replace id=file.glb. For details see read_api sections asset_guide and glb_example.',
      heldProps:
        'Try preview_hands with pose all and no mount in your private pack. After install_asset_pack preview in the game and use configure_hands with the fitted hands. Optionally use save_hand_fit or include handFit on a model or voxel asset. For pocket/beacon try {"mount":"handle","scale":0.393,"offset":[0,1.902,0]}. For a wide object, use one hand entry with mount both and fit true. See the parcel example and read_api section hands.',
      optionalStyle:
        'read_api section style_guide for avatar proportions, silhouettes, scale, lighting, badge design, performance and a runnable example.',
      prefabs:
        'For a playable example request crossing. Add optional prefabs with local parts, nested groups, actors and logic. Reference built-in assets or this pack. Run preview_asset_pack with prefab, then install_asset_pack with instances to place it. No code runs on import.',
      scale:
        'Use preview_asset_pack with reference set to an asset or model ID from this pack to see it beside a player. The result gives width, height, depth and the adjustment to centre the base. Try 1 m counters, 1.5 × 2.5 m doorways and a centre-foot pivot for props. GLBs use their authored origin.',
    },
    box: '[x, y, z, width, height, depth, role]. Nonnegative integer origins, positive sizes, each end at most 64. Later boxes overwrite earlier cells. +Y is up, +Z is front, placement is centred at the foot.',
    scale: 'unit is cells per metre. Choose 4, 8, 16 or 32. A player is about 1.8 m tall.',
    models:
      'For original work, optionally provide models: [{id, name, glb: base64, animation?: clip name}]. Use a self-contained .glb. The voxel assets array can be omitted. GLB materials are independent of finishes. Place with pack-id/model-id at the original pivot. To sculpt or wear a separate copy, try preview_voxel_copy with pack and id. Inspect design and warnings before saving.',
    style:
      'Optional Blockyard style. Start with a readable silhouette. Step the edges, use dark for the frame, base for large surfaces and trim for a stripe or roof. Add one small bright accent. Detail the back too. Leave cutouts empty.',
    limits: packLimits,
    ids: '1 to 32 lowercase letters, numbers and hyphens starting with a letter. Names are 1 to 48 characters.',
    roles: swatches(pack.finish),
    finishes: Object.keys(finishes),
    workflow:
      'Edit the pack data. Call preview_asset_pack with the pack, inspect the model stats and any voxel preview. Use the suggestions if they suit your design. Then upload_asset_pack to your private library. Use install_asset_pack with game, revision, id, packRevision and optional place to add to a Studio scene.',
  };
}

export function swatches(finish: Finish) {
  return Object.fromEntries(
    Object.entries(materials(finish)).map(([role, block]) => [role, '#' + colors[block].toString(16).padStart(6, '0')]),
  );
}

/** Keep each box owner until after painting, so a model can correct an exact box by index. */
export function inspectAsset(asset: PackAsset, finish: Finish) {
  const model = packModel(asset, finish);
  const { w, h, d, unit } = model;
  const row = w + 2,
    layer = row * (d + 2);
  const cells = new Uint8Array(layer * (h + 2));
  const offset = [0, 1, 2].map((axis) => Math.min(...asset.boxes.map((b) => b[axis] as number)));
  asset.boxes.forEach(([x, y, z, a, b, c], i) => {
    const start = (y - offset[1] + 1) * layer + (z - offset[2] + 1) * row + x - offset[0] + 1;
    for (let j = 0; j < b; j++)
      for (let k = 0; k < c; k++) {
        const n = start + j * layer + k * row;
        cells.fill(i + 1, n, n + a);
      }
  });
  const used = new Set<number>(),
    surface = new Set<number>();
  const step = [1, -1, row, -row, layer, -layer];
  let voxels = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    voxels++;
    used.add(cells[i]);
    if (step.some((s) => !cells[i + s])) surface.add(cells[i]);
  }
  let islands = 0;
  const stack: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    islands++;
    cells[i] = 0;
    stack.push(i);
    while (stack.length) {
      const n = stack.pop()!;
      for (const s of step)
        if (cells[n + s]) {
          cells[n + s] = 0;
          stack.push(n + s);
        }
    }
  }
  const warnings: string[] = [];
  if (islands > 1) warnings.push(`${islands} separate parts. Check for floating details.`);
  const overwritten: number[] = [],
    buried: number[] = [];
  asset.boxes.forEach((_, i) => {
    if (!used.has(i + 1)) overwritten.push(i);
    else if (!surface.has(i + 1)) buried.push(i);
  });
  if (overwritten.length) warnings.push('Later fills overwrite boxes ' + overwritten.join(', ') + '.');
  if (buried.length) warnings.push('No exposed faces on boxes ' + buried.join(', ') + '.');
  const roles = [...surface].map((i) => asset.boxes[i - 1][6]);
  if (!roles.some((role) => role === 'base' || role === 'trim' || role === 'dark'))
    warnings.push('Use a visible base, trim or dark material to respond to finishes.');
  if (new Set(roles).size < 2) warnings.push('Try a contrasting cap or inset to define the silhouette.');
  return { id: asset.id, name: asset.name, metres: [w * unit, h * unit, d * unit], boxes: asset.boxes.length, voxels, islands, warnings,
    ...(asset.handFit ? { handFit: asset.handFit } : {}) };
}

export function packSummary(pack: AssetPack) {
  const { id, name, finish } = pack;
  const prefabs = packedPrefabs(pack);
  return {
    id,
    name,
    finish,
    ...(prefabs?.length ? { prefabs } : {}),
    models: (pack.models ?? []).map((a) => ({ id: a.id, name: a.name, key: id + '/' + a.id, ...(a.handFit ? { handFit: a.handFit } : {}) })),
    assets: pack.assets.map((a) => ({
      id: a.id,
      name: a.name,
      key: id + '/' + a.id + ' ' + finish,
      ...(a.handFit ? { handFit: a.handFit } : {}),
    })),
  };
}
