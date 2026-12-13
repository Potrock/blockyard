/** Portable GLB transport. Studio and the server share the same size and format checks. */
export const glbLimit = 8 * 1024 * 1024;

export function encodeGlb(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export function decodeGlb(base64: string): Uint8Array<ArrayBuffer> {
  if (typeof base64 !== 'string') throw Error('Expected a base64 GLB.');
  if (base64.length > Math.ceil(glbLimit / 3) * 4) throw Error('Choose a GLB up to 8 MiB.');
  let text: string;
  try {
    text = atob(base64);
  } catch {
    throw Error('Invalid GLB base64.');
  }
  if (text.length > glbLimit) throw Error('Choose a GLB up to 8 MiB.');
  if (btoa(text) !== base64) throw Error('Expected padded GLB base64.');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

type Fields = Record<string, unknown>;
function object(value: unknown, path: string): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a GLB object at ' + path + '.');
  return value as Fields;
}

function list(value: unknown, path: string): Fields[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error('Expected a GLB array at ' + path + '.');
  for (const item of value) object(item, path);
  return value;
}

function integer(value: unknown, path: string, min = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) throw Error('Invalid GLB ' + path + '.');
  return value;
}

function reference<T>(items: T[], index: unknown, path: string) {
  const item = items[integer(index, path)];
  if (item === undefined) throw Error('Unknown GLB ' + path + '.');
  return item;
}

/** Inspect only chunk headers and the JSON manifest. No geometry, texture or animation
 * data is inflated, no loader runs, and no resource is fetched to inspect a file. */
export function readGlb(base64: string) {
  return glbParts(base64).info;
}

/** A validated manifest and a view into the original buffer. Only operations
 * explicitly working on a copy need access to the geometry bytes. */
export function glbParts(base64: string) {
  const data = decodeGlb(base64);
  const bytes = data.byteLength;
  const view = new DataView(data.buffer);
  const word = (offset: number) => view.getUint32(offset, true);
  if (bytes < 20 || word(0) !== 0x46546c67 || word(4) !== 2 || word(8) !== bytes) throw Error('Expected a complete GLB 2.0 file.');
  let document: unknown;
  let bin = 0;
  let binOffset = 0;
  for (let offset = 12; offset < bytes; ) {
    if (offset + 8 > bytes) throw Error('Missing GLB chunk header.');
    const length = word(offset), type = word(offset + 4), end = offset + 8 + length;
    if (length % 4 || end > bytes) throw Error('Invalid GLB chunk size or alignment.');
    if (offset === 12) {
      if (type !== 0x4e4f534a) throw Error('Expected the GLB JSON chunk first.');
      try {
        document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(offset + 8, end)));
      } catch {
        throw Error('Invalid GLB JSON.');
      }
    } else if (type === 0x4e4f534a) throw Error('Duplicate GLB JSON chunk.');
    else if (type === 0x004e4942) {
      if (bin || !length) throw Error('Invalid GLB binary chunk.');
      bin = length;
      binOffset = offset + 8;
    }
    offset = end;
  }
  const root = object(document, 'root');
  if (object(root.asset, 'asset').version !== '2.0') throw Error('Expected glTF asset version 2.0.');

  // Check URIs in extension data too. Walk iteratively so nested metadata cannot exhaust the stack.
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    for (const key in node) {
      const child = node[key];
      if (key === 'uri' && (typeof child !== 'string' || !/^data:[^,]*,/i.test(child)))
        throw Error('Embed all buffers and textures in the GLB. External URLs are not supported.');
      if (child && typeof child === 'object') stack.push(child as Fields);
    }
  }

  const buffers = list(root.buffers, 'buffers').map((b, i) => {
    const size = integer(b.byteLength, 'buffer byteLength', 1);
    if (b.uri !== undefined) return { size, embedded: true };
    if (i === 0 && bin) {
      if (size > bin || bin - size > 3) throw Error('GLB buffer length does not match its binary chunk.');
      return { size, embedded: true };
    }
    // Meshopt may declare a virtual buffer for the uncompressed size.
    return { size, embedded: false };
  });
  const views = list(root.bufferViews, 'bufferViews');
  function range(v: Fields, virtual: boolean) {
    const buffer = reference(buffers, v.buffer, 'buffer');
    if (!buffer.embedded && !virtual) throw Error('Missing embedded GLB buffer.');
    if (integer(v.byteOffset === undefined ? 0 : v.byteOffset, 'byteOffset') + integer(v.byteLength, 'byteLength', 1) > buffer.size)
      throw Error('GLB buffer view exceeds its buffer.');
  }
  for (const v of views) {
    const extensions = v.extensions === undefined ? {} : object(v.extensions, 'bufferView extensions');
    const compressed = extensions.EXT_meshopt_compression ?? extensions.KHR_meshopt_compression;
    range(v, !!compressed);
    if (compressed) range(object(compressed, 'compressed bufferView'), false);
  }
  const images = list(root.images, 'images');
  for (const image of images) {
    if (image.uri === undefined) reference(views, image.bufferView, 'image bufferView');
  }
  const accessors = list(root.accessors, 'accessors');
  const counts = accessors.map((a) => {
    if (a.bufferView !== undefined) reference(views, a.bufferView, 'accessor bufferView');
    return integer(a.count, 'accessor count', 1);
  });
  let triangles = 0;
  for (const mesh of list(root.meshes, 'meshes')) {
    const primitives = list(mesh.primitives, 'mesh primitives');
    if (!primitives.length) throw Error('Missing GLB mesh primitives.');
    for (const primitive of primitives) {
      const attributes = object(primitive.attributes, 'primitive attributes');
      const indices = primitive.indices === undefined ? attributes.POSITION : primitive.indices;
      const mode = primitive.mode === undefined ? 4 : integer(primitive.mode, 'primitive mode');
      if (mode > 6) throw Error('Invalid GLB primitive mode.');
      const count = reference(counts, indices, 'primitive accessor');
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);
    }
  }
  const animations = list(root.animations, 'animations').map((clip, i) =>
    typeof clip.name === 'string' && clip.name ? clip.name : 'animation_' + i,
  );
  const info = { bytes, triangles, materials: list(root.materials, 'materials').length, animations, images: images.length };
  return { info, root, binary: data.subarray(binOffset, binOffset + bin) };
}
