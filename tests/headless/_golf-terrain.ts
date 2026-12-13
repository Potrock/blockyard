import type { MeshData } from '../../src/platform/api/client';
import { writeFileSync } from 'node:fs';
import { chunkMesh } from '../../src/games/golf/client/terrain-mesh';
import { course } from '../../src/games/golf/course';
import { CHUNK } from '../../src/games/golf/scale';

/** Every square of the course as an indexed mesh: how long each takes and how big; one written out (`GOLF_GLB=path`). */
export default function terrain() {
  let total = 0;
  let worst = 0;
  let bytes = 0;
  const pin = course.pin(0);
  for (const c of course.chunks) {
    const t0 = performance.now();
    const f = chunkMesh(c.x0, c.z0, c.shaped, process.env.GOLF_LEAN === '1');
    const ms = performance.now() - t0;
    total += ms;
    worst = Math.max(worst, ms);
    const { positions, normals, uvs, indices, pixels, width, height } = f;
    const count = positions.length / 3;
    bytes += positions.byteLength + normals.byteLength + uvs.byteLength + indices.byteLength + pixels.byteLength;
    if (count * 2 !== uvs.length || normals.length !== positions.length || indices.length % 3 ||
        pixels.length !== width * height * 4 || indices.some((i) => i >= count) || !positions.every(Number.isFinite))
      throw new Error(`chunk ${c.id} is malformed`);
    if (process.env.GOLF_GLB && pin.x >= c.x0 && pin.x < c.x0 + CHUNK && pin.z >= c.z0 && pin.z < c.z0 + CHUNK)
      writeFileSync(process.env.GOLF_GLB, glb(f));
  }
  console.log(`  ${course.chunks.length} chunks (${course.chunks.filter((c) => c.shaped).length} shaped): ${(total / 1000).toFixed(1)} s in all, ${worst.toFixed(0)} ms at worst, ${(bytes / 1e6).toFixed(1)} MB`);
}

let crcTable: Uint32Array | null = null;
function crc32(buf: Uint8Array, from: number, to: number): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** An uncompressed RGBA PNG for the optional GLB export. */
function png(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  // zlib: stored blocks of up to 65535 bytes, then the Adler-32.
  const blocks = Math.ceil(raw.length / 65535);
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  z[0] = 0x78;
  z[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const len = Math.min(65535, raw.length - start);
    z[o++] = b === blocks - 1 ? 1 : 0;
    z[o++] = len & 255;
    z[o++] = len >>> 8;
    z[o++] = ~len & 255;
    z[o++] = (~len >>> 8) & 255;
    z.set(raw.subarray(start, start + len), o);
    o += len;
  }
  let a = 1;
  let bsum = 0;
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    bsum = (bsum + a) % 65521;
  }
  const adler = ((bsum << 16) | a) >>> 0;
  z[o++] = adler >>> 24;
  z[o++] = (adler >>> 16) & 255;
  z[o++] = (adler >>> 8) & 255;
  z[o++] = adler & 255;
  const chunks: [string, Uint8Array][] = [
    ['IHDR', new Uint8Array([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, 8, 6, 0, 0, 0])],
    ['IDAT', z],
    ['IEND', new Uint8Array(0)],
  ];
  const size = 8 + chunks.reduce((s, [, d]) => s + 12 + d.length, 0);
  const out = new Uint8Array(size);
  out.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let p = 8;
  const dv = new DataView(out.buffer);
  for (const [type, data] of chunks) {
    dv.setUint32(p, data.length);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    out.set(data, p + 8);
    dv.setUint32(p + 8 + data.length, crc32(out, p + 4, p + 8 + data.length));
    p += 12 + data.length;
  }
  return out;
}

/** A binary glTF: one mesh (positions, normals, texture coordinates), one textured matte material. */
function glb(data: MeshData): Uint8Array<ArrayBuffer> {
  const { positions: pos, normals: nor, uvs: uv, indices: idx, width, height, pixels } = data;
  const image = png(width, height, pixels);
  const big = idx instanceof Uint32Array;
  const parts = [pos, nor, uv, idx, image];
  const views: { buffer: 0; byteOffset: number; byteLength: number; target?: number }[] = [];
  let length = 0;
  for (const [i, p] of parts.entries()) {
    length = Math.ceil(length / 4) * 4;
    views.push({ buffer: 0, byteOffset: length, byteLength: p.byteLength, ...(i < 3 ? { target: 34962 } : i === 3 ? { target: 34963 } : {}) });
    length += p.byteLength;
  }
  length = Math.ceil(length / 4) * 4;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], pos[i + c]);
      max[c] = Math.max(max[c], pos[i + c]);
    }
  const count = pos.length / 3;
  const json = {
    asset: { version: '2.0', generator: 'Blockyard Links client/terrain.ts' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: 4, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
      { bufferView: 3, componentType: big ? 5125 : 5123, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: length }],
  };
  let text = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (text.length % 4)) % 4;
  if (pad) {
    const t = new Uint8Array(text.length + pad).fill(0x20);
    t.set(text);
    text = t;
  }
  const out = new Uint8Array(12 + 8 + text.length + 8 + length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, text.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  const bin = 20 + text.length;
  dv.setUint32(bin, length, true);
  dv.setUint32(bin + 4, 0x004e4942, true);
  parts.forEach((p, i) => out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), bin + 8 + views[i].byteOffset));
  return out;
}
