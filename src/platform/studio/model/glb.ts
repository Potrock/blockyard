import type { AssetPack, PackModel } from '../../api/asset-pack';
import { readAssetPack } from '../../api/asset-pack';
import { decodeGlb, encodeGlb } from '../../api/pack-glb';
import { animationNames, readDesign, type Design } from './design';
import { compileModel, withClip, type Rig } from './rig';

const generator = 'Blockyard Model Studio 1';
const align = (n: number) => (n + 3) & ~3;

/** A standard GLB with one shared PBR material, one draw per part and (optionally)
 * independent linear clips. The source travels with the file in asset.extras. */
export function modelBytes(rig: Rig): Uint8Array<ArrayBuffer> {
  const views: object[] = [],
    accessors: object[] = [],
    chunks: Uint8Array[] = [];
  let size = 0;
  const add = (
    data: Float32Array | Uint16Array | Uint32Array,
    type: 'VEC3' | 'SCALAR' | 'VEC4',
    bounds?: { min: number[]; max: number[] },
    target?: number,
  ) => {
    const index = views.length;
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    views.push({ buffer: 0, byteOffset: size, byteLength: data.byteLength, ...(target ? { target } : {}) });
    size += align(data.byteLength);
    const componentType = data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5125;
    const count = data.length / (type === 'SCALAR' ? 1 : type === 'VEC3' ? 3 : 4);
    accessors.push({ bufferView: index, componentType, count, type, ...bounds });
    return index;
  };
  // Always write the Loop first, independent of which timeline is open. This
  // also preserves the byte layout of models exported before named clips.
  const animations = animationNames(rig.design).map((name) => {
    const motion = withClip(rig, name);
    const channels: object[] = [],
      samplers: object[] = [];
    motion.parts.forEach((p, i) => {
      if (!p.track.length) return;
      const input = add(new Float32Array(p.track.map((k) => k.at)), 'SCALAR', { min: [0], max: [Math.fround(motion.duration)] });
      for (const path of ['translation', 'rotation'] as const) {
        const values = path === 'translation' ? p.track.flatMap((k) => k.position.toArray()) : p.track.flatMap((k) => k.rotation.toArray());
        const output = add(new Float32Array(values), path === 'translation' ? 'VEC3' : 'VEC4');
        channels.push({ sampler: samplers.length, target: { node: i, path } });
        samplers.push({ input, output, interpolation: 'LINEAR' });
      }
    });
    return { name, channels, samplers };
  });
  const nodes = rig.parts.map((p, i) => {
    const children = rig.parts.flatMap((c, j) => (c.parent === i ? [j] : []));
    return { name: p.id, mesh: i, translation: p.local.toArray(), rotation: p.rest.toArray(), ...(children.length ? { children } : {}) };
  });
  const meshes = rig.parts.map((p) => ({
    name: p.id,
    primitives: [
      {
        attributes: {
          POSITION: add(p.positions, 'VEC3', { min: p.bounds.min.toArray(), max: p.bounds.max.toArray() }, 34962),
          NORMAL: add(p.normals, 'VEC3', undefined, 34962),
          COLOR_0: add(p.colors, 'VEC3', undefined, 34962),
        },
        indices: add(p.indices, 'SCALAR', undefined, 34963),
        material: 0,
      },
    ],
  }));
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0', generator, extras: { blockyard: rig.design } },
      scene: 0,
      scenes: [{ name: rig.design.name, nodes: rig.parts.flatMap((p, i) => (p.parent === -1 ? [i] : [])) }],
      nodes,
      meshes,
      materials: [{ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.81 } }],
      ...(animations.length ? { animations } : {}),
      buffers: [{ byteLength: size }],
      bufferViews: views,
      accessors,
    }),
  );
  const length = align(json.length),
    offset = 20 + length;
  const bytes = new Uint8Array(offset + 8 + size);
  const view = new DataView(bytes.buffer);
  [0x46546c67, 2, bytes.length, length, 0x4e4f534a].forEach((n, i) => view.setUint32(i * 4, n, true));
  bytes.set(json, 20);
  bytes.fill(32, 20 + json.length, offset);
  view.setUint32(offset, size, true);
  view.setUint32(offset + 4, 0x004e4942, true);
  let pos = offset + 8;
  for (const c of chunks) {
    bytes.set(c, pos);
    pos += align(c.byteLength);
  }
  return bytes;
}

export function packFile(rig: Rig): PackModel {
  const { id, name } = rig.design;
  const animation = animationNames(rig.design)[0];
  return { id, name, glb: encodeGlb(modelBytes(rig)), ...(animation ? { animation } : {}) };
}

/** Only offer in-place editing for unmodified exports. A GLB modified in other
 * software may still contain this metadata, even if its geometry has changed. */
export function editableDesign(glb: string): Design | undefined {
  return editableRig(glb)?.design;
}

export function editableRig(glb: string): Rig | undefined {
  if (!glb.startsWith('Z2xURgIA')) return;
  try {
    const data = decodeGlb(glb);
    const view = new DataView(data.buffer);
    const size = view.getUint32(12, true);
    if (size > 512 * 1024 || size + 20 > data.length) return;
    const meta = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + size))).asset;
    if (meta?.generator !== generator || !meta.extras?.blockyard) return;
    const rig = compileModel(readDesign(meta.extras.blockyard));
    if (packFile(rig).glb === glb) return rig;
  } catch {
    // Other self-contained GLBs continue to work in the inspector and game.
  }
}

export function saveModel(pack: AssetPack, rig: Rig): AssetPack {
  const file = packFile(rig);
  const models = pack.models ?? [];
  const old = models.find((m) => m.id === file.id);
  const prior = old && editableDesign(old.glb);
  if (pack.assets.some((asset) => asset.id === file.id) || (old && !prior))
    throw Error('This ID belongs to an original import or voxel prop. Choose another model ID to preserve it.');
  if (old && prior) {
    if (old.handFit) file.handFit = old.handFit;
    if (old.animation && animationNames(rig.design).includes(old.animation)) file.animation = old.animation;
    if (!old.animation && animationNames(prior).length) delete file.animation;
  }
  return readAssetPack({ ...pack, models: old ? models.map((m) => (m === old ? file : m)) : [...models, file] });
}
