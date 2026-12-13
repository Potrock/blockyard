import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { decodeGlb, glbParts } from '../../api/pack-glb';

/** Read a still surface for an explicit voxel copy. Keep the original GLB
 * untouched and share exactly the same geometry path in Studio and MCP. */
export interface ImagePixels {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}
export type ReadPixels = (data: Uint8Array<ArrayBuffer>, mime: string) => Promise<ImagePixels>;

type Accessor = {
  type: string;
  componentType: number;
  count: number;
  normalized?: boolean;
  byteOffset?: number;
  bufferView?: number;
  sparse?: unknown;
};
type Node = {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  skin?: number;
};
type Material = {
  alphaMode?: string;
  alphaCutoff?: number;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: {
      index: number;
      texCoord?: number;
      extensions?: { KHR_texture_transform?: { scale?: number[]; rotation?: number; offset?: number[]; texCoord?: number } };
    };
  };
};
type Primitive = {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  targets?: unknown;
  extensions?: Record<string, unknown>;
};
type Range = { buffer: number; byteOffset?: number; byteLength: number };
type Compressed = Range & { count: number; byteStride: number; mode: string; filter?: string };
type Document = {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: Node[];
  buffers?: { uri?: string }[];
  bufferViews?: (Range & { byteStride?: number; extensions?: Record<string, Compressed> })[];
  accessors?: Accessor[];
  meshes?: { primitives: Primitive[] }[];
  materials?: Material[];
  textures?: { source?: number; sampler?: number; extensions?: { EXT_texture_webp?: { source: number } } }[];
  samplers?: { wrapS?: number; wrapT?: number }[];
  images?: { uri?: string; bufferView?: number }[];
};
type PaletteMap = { image: ImagePixels; wrapS: number; wrapT: number };
export type Surface = {
  positions: Float64Array;
  indices: Uint32Array;
  colors: Float32Array;
  uv?: Float32Array;
  texture?: PaletteMap;
  cutoff: number;
};
export interface ImportedMesh {
  surfaces: Surface[];
  /** World position of an authored handle marker in the active scene. */
  grip?: Vector3;
  bounds: Box3;
  warnings: string[];
  triangles: number;
}
const unsupported = () =>
  Error('For a voxel copy, export a GLB with ordinary triangle meshes, using uncompressed or Meshopt buffers and no sparse attributes.');
const invalid = () => Error('The mesh has missing or invalid geometry. Check its buffers, nodes and transforms.');
const budget = () => Error('Simplify this model before making a voxel copy. Use up to 100,000 visible triangles and 2,048 nodes.');
const positive = (n: number) => Number.isSafeInteger(n) && n >= 0;
function entry<T>(array: T[] | undefined, index: number | undefined): T {
  if (index === undefined || !positive(index) || !Array.isArray(array) || array[index] == null) throw invalid();
  return array[index];
}
function vector(arr: number[] | undefined, defaults: number[]) {
  if (arr === undefined) return defaults;
  if (!Array.isArray(arr) || arr.length !== defaults.length || !arr.every(Number.isFinite)) throw invalid();
  return arr;
}
function local(node: Node) {
  if (node.matrix !== undefined) return new Matrix4().fromArray(vector(node.matrix, new Matrix4().elements));
  const q = new Quaternion().fromArray(vector(node.rotation, [0, 0, 0, 1])).normalize();
  return new Matrix4().compose(
    new Vector3().fromArray(vector(node.translation, [0, 0, 0])),
    q,
    new Vector3().fromArray(vector(node.scale, [1, 1, 1])),
  );
}
function embedded(uri: string) {
  if (typeof uri !== 'string' || !/^data:[^,]*;base64,/i.test(uri)) throw unsupported();
  return decodeGlb(uri.slice(uri.indexOf(',') + 1));
}
async function buffers(doc: Document, bin: Uint8Array<ArrayBuffer>) {
  const compressed = doc.bufferViews?.some((v) => v.extensions?.EXT_meshopt_compression || v.extensions?.KHR_meshopt_compression);
  const decoder = compressed ? (await import('three/examples/jsm/libs/meshopt_decoder.module.js')).MeshoptDecoder : undefined;
  if (decoder) await decoder.ready;
  const expanded = new Map<number, Uint8Array<ArrayBuffer>>();
  let remaining = 24 * 1024 * 1024;
  const seen = new Map<number, Uint8Array<ArrayBuffer>>();
  function plain(view: Range) {
    let file = seen.get(view.buffer);
    if (!file) {
      const buffer = entry(doc.buffers, view.buffer);
      file = buffer.uri !== undefined ? embedded(buffer.uri) : bin;
      seen.set(view.buffer, file);
    }
    const at = view.byteOffset ?? 0;
    if (at + view.byteLength > file.length) throw invalid();
    return file.subarray(at, at + view.byteLength);
  }
  // Share one expanded view between interleaved attributes. Never expand
  // unused animation, skin or material buffers for this still snapshot.
  function bytes(index?: number) {
    if (index === undefined) throw invalid();
    const item = entry(doc.bufferViews, index);
    const chunk = item.extensions?.EXT_meshopt_compression ?? item.extensions?.KHR_meshopt_compression;
    if (!chunk) return plain(item);
    const cached = expanded.get(index);
    if (cached) return cached;
    const { count, mode, byteStride: stride, filter = 'NONE' } = chunk;
    if (
      !decoder?.supported ||
      !positive(count) ||
      !positive(stride) ||
      count === 0 ||
      stride === 0 ||
      stride > 256 ||
      count * stride !== item.byteLength ||
      item.byteLength > remaining
    )
      throw unsupported();
    if (mode === 'ATTRIBUTES') {
      if (
        stride % 4 ||
        !['NONE', 'OCTAHEDRAL', 'QUATERNION', 'EXPONENTIAL'].includes(filter) ||
        (filter === 'OCTAHEDRAL' && stride !== 4 && stride !== 8) ||
        (filter === 'QUATERNION' && stride !== 8)
      )
        throw unsupported();
    } else if (
      !['TRIANGLES', 'INDICES'].includes(mode) ||
      (stride !== 2 && stride !== 4) ||
      filter !== 'NONE' ||
      (mode === 'TRIANGLES' && count % 3)
    )
      throw unsupported();
    remaining -= item.byteLength;
    const data = new Uint8Array(item.byteLength);
    decoder.decodeGltfBuffer(data, count, stride, plain(chunk), mode, filter);
    expanded.set(index, data);
    return data;
  }
  function attribute(index: number, types: string[]) {
    const a = entry(doc.accessors, index);
    if (a.sparse || a.bufferView === undefined) throw unsupported();
    if (!types.includes(a.type)) throw invalid();
    const count = a.count,
      channels = a.type === 'SCALAR' ? 1 : Number(a.type.slice(-1));
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5122 || a.componentType === 5123 ? 2 : 1;
    const data = bytes(a.bufferView),
      start = a.byteOffset ?? 0;
    const stride = entry(doc.bufferViews, a.bufferView).byteStride ?? channels * size;
    if (!positive(start) || !positive(stride) || stride < channels * size || start + (count - 1) * stride + channels * size > data.length)
      throw invalid();
    const raw = new DataView(data.buffer, data.byteOffset, data.length);
    const get = (v: number, ch = 0) => {
      if (v >= count || ch >= channels) throw invalid();
      const at = start + v * stride + ch * size;
      switch (a.componentType) {
        case 5120:
          return a.normalized ? Math.max(-1, raw.getInt8(at) / 127) : raw.getInt8(at);
        case 5121:
          return raw.getUint8(at) / (a.normalized ? 255 : 1);
        case 5122:
          return a.normalized ? Math.max(-1, raw.getInt16(at, true) / 32767) : raw.getInt16(at, true);
        case 5123:
          return raw.getUint16(at, true) / (a.normalized ? 65535 : 1);
        case 5125:
          return raw.getUint32(at, true);
        case 5126: {
          const n = raw.getFloat32(at, true);
          if (!Number.isFinite(n)) throw invalid();
          return n;
        }
        default:
          throw unsupported();
      }
    };
    return { count, channels, get };
  }
  return { bytes, attribute };
}

/** No file or network requests. Decode only embedded colour maps that the
 * selected scene actually uses. An unsupported format leaves a usable tint. */
export async function importMesh(glb: string, decode?: ReadPixels, item = false): Promise<ImportedMesh> {
  const { root, binary, info } = glbParts(glb);
  const doc = root as Document;
  const { bytes, attribute } = await buffers(doc, binary);
  const warnings = new Set<string>(),
    images = new Map<number, ImagePixels | null>();
  if (info.animations.length) warnings.add('Static pose. The original keeps its animation clips.');
  async function image(index: number) {
    if (images.has(index)) return images.get(index);
    const file = entry(doc.images, index);
    if (decode && images.size < 8) {
      try {
        const data = file.uri !== undefined ? embedded(file.uri) : bytes(file.bufferView);
        const mime =
          data[0] === 137 && data[1] === 80 && data[2] === 78 && data[3] === 71
            ? 'image/png'
            : data[0] === 255 && data[1] === 216 && data[2] === 255
              ? 'image/jpeg'
              : data[0] === 82 &&
                  data[1] === 73 &&
                  data[2] === 70 &&
                  data[3] === 70 &&
                  data[8] === 87 &&
                  data[9] === 69 &&
                  data[10] === 66 &&
                  data[11] === 80
                ? 'image/webp'
                : null;
        if (mime) {
          const result = await decode(data, mime);
          if (result.width > 0 && result.height > 0 && result.data.length === result.width * result.height * 4) {
            images.set(index, result);
            return result;
          }
        }
      } catch {
        /* Fall back to the primitive's material and vertex colours. */
      }
    }
    warnings.add('Some colour maps could not be sampled. Those surfaces use their material and vertex colours.');
    images.set(index, null);
    return null;
  }
  const surfaces: Surface[] = [],
    bounds = new Box3();
  const point = new Vector3();
  let primitives = 0,
    vertices = 0,
    triangles = 0;
  async function primitive(p: Primitive, matrix: Matrix4) {
    // Count skipped lines/points too. A mesh may be instanced at many nodes.
    if (++primitives > 4096) throw budget();
    const mode = p.mode ?? 4;
    if (mode < 4) return;
    if (p.extensions?.KHR_draco_mesh_compression) throw unsupported();
    if (p.targets) warnings.add('Morph targets are omitted.');
    const pos = attribute(p.attributes.POSITION, ['VEC3']),
      color = p.attributes.COLOR_0 === undefined ? undefined : attribute(p.attributes.COLOR_0, ['VEC3', 'VEC4']);
    const ix = p.indices === undefined ? null : attribute(p.indices, ['SCALAR']);
    const corners = ix?.count ?? pos.count;
    const n = mode === 4 ? Math.floor(corners / 3) : Math.max(0, corners - 2);
    if (!n) return;
    if ((vertices += pos.count) > 330000 || (triangles += n) > 100000 || surfaces.length >= 2048) throw budget();
    const mat: Material = p.material === undefined ? {} : entry(doc.materials, p.material);
    const base = mat.pbrMetallicRoughness;
    const factor = vector(base?.baseColorFactor, [1, 1, 1, 1]);
    if (factor.some((x) => x < 0 || x > 1)) throw invalid();
    const uvInfo = base?.baseColorTexture;
    const transform = uvInfo?.extensions?.KHR_texture_transform;
    const uvAttr = p.attributes['TEXCOORD_' + (transform?.texCoord ?? uvInfo?.texCoord ?? 0)];
    const uvSource = uvAttr === undefined ? undefined : attribute(uvAttr, ['VEC2']);
    const scale = vector(transform?.scale, [1, 1]),
      offset = vector(transform?.offset, [0, 0]),
      angle = transform?.rotation ?? 0;
    if (!Number.isFinite(angle)) throw invalid();
    const c = Math.cos(angle),
      s = Math.sin(angle);
    let texture: PaletteMap | undefined;
    if (uvInfo && uvSource) {
      const slot = entry(doc.textures, uvInfo.index);
      const source = slot.source ?? slot.extensions?.EXT_texture_webp?.source;
      const sampler = slot.sampler === undefined ? undefined : entry(doc.samplers, slot.sampler);
      const pixels = source === undefined ? null : await image(source);
      if (pixels) texture = { image: pixels, wrapS: sampler?.wrapS ?? 10497, wrapT: sampler?.wrapT ?? 10497 };
      else warnings.add('A texture is unavailable. The material colour is used.');
    } else if (uvInfo) warnings.add('A surface has no texture coordinates. Its base colour is used.');
    const positions = new Float64Array(pos.count * 3),
      colors = new Float32Array(pos.count * 4);
    const uv = texture ? new Float32Array(pos.count * 2) : undefined;
    for (let i = 0; i < pos.count; i++) {
      point.set(pos.get(i), pos.get(i, 1), pos.get(i, 2)).applyMatrix4(matrix);
      if (!Number.isFinite(point.lengthSq())) throw invalid();
      point.toArray(positions, i * 3);
      for (let j = 0; j < 4; j++) colors[i * 4 + j] = factor[j] * (color && color.channels > j ? color.get(i, j) : 1);
      if (uv && uvSource) {
        const a = uvSource.get(i, 0) * scale[0],
          b = uvSource.get(i, 1) * scale[1];
        uv[i * 2] = a * c - b * s + offset[0];
        uv[i * 2 + 1] = a * s + b * c + offset[1];
      }
    }
    const indices = new Uint32Array(n * 3);
    for (let f = 0; f < n; f++)
      for (let k = 0; k < 3; k++) {
        const at = mode === 4 ? f * 3 + k : mode === 6 && k === 0 ? 0 : f + k;
        const index = ix ? ix.get(at) : at;
        if (!positive(index) || index >= pos.count) throw invalid();
        indices[f * 3 + k] = index;
        bounds.expandByPoint(point.fromArray(positions, index * 3));
      }
    const cutoff = mat.alphaMode === 'MASK' ? (mat.alphaCutoff ?? 0.5) : mat.alphaMode === 'BLEND' ? 0.15 : 0;
    if (!Number.isFinite(cutoff) || cutoff < 0) throw invalid();
    surfaces.push({ positions, indices, colors, uv, texture, cutoff });
  }
  const nodes = doc.nodes ?? [];
  if (!Array.isArray(nodes) || nodes.length > 2048) throw budget();
  for (const node of nodes) {
    if (!node || typeof node !== 'object' || (node.children !== undefined && !Array.isArray(node.children))) throw invalid();
  }
  let roots: number[];
  if (doc.scenes?.length) roots = entry(doc.scenes, doc.scene ?? 0).nodes ?? [];
  else {
    const children = new Set(nodes.flatMap((n) => n.children ?? []));
    roots = nodes.map((_, i) => i).filter((i) => !children.has(i));
  }
  if (!Array.isArray(roots) || roots.length > 2048) throw invalid();
  const seen = new Set<number>(),
    stack = roots.map((id) => ({ id, parent: new Matrix4() }));
  let grip: Vector3 | undefined;
  while (stack.length) {
    const { id, parent } = stack.pop()!;
    if (seen.has(id)) throw invalid();
    seen.add(id);
    const node = entry(nodes, id),
      matrix = local(node).premultiply(parent);
    if (item && typeof node.name === 'string') {
      const name = node.name.toLowerCase();
      if (name === 'hitbox') continue;
      if (name === 'grip' && node.mesh === undefined) {
        grip = new Vector3().setFromMatrixPosition(matrix);
        if (!grip.toArray().every(Number.isFinite)) throw invalid();
      }
    }
    if (node.skin !== undefined) warnings.add('Using the unskinned mesh in its bind pose.');
    if (node.mesh !== undefined) for (const p of entry(doc.meshes, node.mesh).primitives) await primitive(p, matrix);
    if (node.children) {
      if (!Array.isArray(node.children) || stack.length + node.children.length > 2048) throw invalid();
      for (const child of node.children) stack.push({ id: child, parent: matrix });
    }
  }
  if (!surfaces.length || bounds.isEmpty()) throw Error('The active scene has no triangle surfaces to copy.');
  return { surfaces, bounds, triangles, warnings: [...warnings], ...(grip ? { grip } : {}) };
}
