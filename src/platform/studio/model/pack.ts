import type { AssetPack } from '../../api/asset-pack';
import { designFromAsset, type Design } from './design';
import { example } from './examples';
import { editableDesign, saveModel } from './glb';
import { availableId } from './session';
import { openModel } from './editor';
import { compileModel, type Rig } from './rig';

export type ModelTarget = { design: Design } | { edit: string } | { copy: string } | 'new' | 'add';

function newPack(rig: Rig, ids: string[]): AssetPack {
  return {
    version: 1,
    id: availableId(rig.design.id.slice(0, 27) + '-pack', ids),
    name: rig.design.name,
    finish: rig.design.finish,
    assets: [],
  };
}

export function packFromSource(source: unknown, ids: string[]) {
  const rig = compileModel(source);
  return saveModel(newPack(rig, ids), rig);
}

/** Keep arbitrary imports byte-for-byte. A voxel recipe opens as a separate
 * animation-ready model, so copies in existing scenes keep their original keys. */
export function editPackModel(
  host: HTMLElement,
  pack: AssetPack,
  packIds: string[],
  target: ModelTarget,
  apply: (p: AssetPack) => void,
  draft?: () => { game: string; revision: string } | undefined,
) {
  const ids = [...pack.assets, ...(pack.models ?? [])].map((a) => a.id);
  const create = target === 'new';
  const available = (d: Design) => ({ ...d, id: availableId(d.id, create ? [] : ids) });
  let source: Design, fixedId: string | undefined;
  if (typeof target === 'object' && 'design' in target) source = available(target.design);
  else if (typeof target === 'object' && 'edit' in target) {
    const file = pack.models?.find((f) => f.id === target.edit);
    const design = file && editableDesign(file.glb);
    if (!file || !design) throw Error('This model was changed in another program. Its original GLB is preserved.');
    source = { ...design, id: file.id, name: file.name };
    fixedId = file.id;
  } else if (typeof target === 'object') {
    const asset = pack.assets.find((a) => a.id === target.copy);
    if (!asset) throw Error('Select an existing recipe to copy.');
    source = available(designFromAsset(asset, pack.finish));
  } else source = available(example(create ? 'koi' : 'blank'));
  openModel(host, source, {
    installed: () => {
      const current = draft?.();
      return current && fixedId ? { ...current, pack: pack.id, id: fixedId } : undefined;
    },
    label: create ? 'Create pack' : fixedId ? 'Apply model' : 'Add to pack',
    fixedId,
    available,
    apply: (rig) => {
      if (fixedId && rig.design.id !== fixedId) throw Error('Keep the model ID to update placements.');
      if (!fixedId && !create && ids.includes(rig.design.id)) throw Error('Choose a unique model ID in Model settings.');
      const dest = create ? newPack(rig, packIds) : pack;
      apply(saveModel(dest, rig));
    },
  });
}
