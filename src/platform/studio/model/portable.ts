import { packLimits, readAssetPack, type AssetPack } from '../../api/asset-pack';
import { compileModel } from './rig';
import { packFile, editableDesign } from './glb';
import { animationNames } from './design';

type Original = (packId: string) => AssetPack;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Input boundary for the pack window and MCP. Stored packs and generated
 * games always use the same canonical GLB representation. The optional
 * resolver is scoped to one specific library snapshot or open pack. */
export function compilePack(raw: unknown, original?: Original): AssetPack {
  if (!record(raw) || !Array.isArray(raw.models)) return readAssetPack(raw);
  if (raw.models.length + (Array.isArray(raw.assets) ? raw.assets.length : 0) > packLimits.assets)
    throw Error('Use up to 16 assets and models in total.');
  let library: AssetPack | undefined;
  let bytes = 0;
  const models = raw.models.map((item, i) => {
    const label = 'pack.models[' + i + ']';
    if (!record(item)) throw Error(label + ' must be an object.');
    const { design, ...rest } = item;
    let out: Record<string, unknown> = rest;
    if (design !== undefined) {
      if (Object.hasOwn(item, 'glb')) throw Error(label + ' needs just one of design or glb.');
      try {
        const file = packFile(compileModel(design));
        out = { ...file, ...rest };
        // null explicitly disables autoplay when the source has animations.
        if (rest.animation === null) delete out.animation;
      } catch (e) {
        throw Error(label + '.design ' + (e as Error).message);
      }
    } else if (typeof rest.glb === 'string' && rest.glb.startsWith('@')) {
      const key = rest.glb.slice(1);
      if (!original || typeof raw.id !== 'string' || !key)
        throw Error('Keep @ references with the original pack and its latest packRevision.');
      library ??= original(raw.id);
      const file = library.models?.find((m) => m.id === key);
      if (!file) throw Error('Missing original file for @' + key + '.');
      out = { ...rest, glb: file.glb };
    }
    if (typeof out.glb === 'string')
      bytes += Math.floor((out.glb.length * 3) / 4) - (out.glb.endsWith('==') ? 2 : out.glb.endsWith('=') ? 1 : 0);
    if (bytes > packLimits.modelBytes) throw Error('Use up to 8 MiB of GLB files per pack.');
    return out;
  });
  return readAssetPack({ ...raw, models });
}

/** A local download can keep external data inline. MCP and JSON editing
 * use placeholders for third-party GLBs to avoid copying their bytes. */
export function packSource(pack: AssetPack, inline = false) {
  if (!pack.models?.length) return pack;
  return {
    ...pack,
    models: pack.models.map((file) => {
      const design = editableDesign(file.glb);
      if (!design) return inline ? file : { ...file, glb: '@' + file.id };
      const { id, name, animation } = file;
      return {
        ...(id === design.id ? {} : { id }),
        ...(name === design.name ? {} : { name }),
        ...(file.handFit ? { handFit: file.handFit } : {}),
        design,
        ...(animation !== animationNames(design)[0] ? { animation: animation ?? null } : {}),
      };
    }),
  };
}
