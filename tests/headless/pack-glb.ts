import { readFileSync } from 'node:fs';
import { throws } from 'node:assert/strict';
import { decodeGlb, encodeGlb, readGlb, glbLimit } from '../../src/platform/api/pack-glb';
import { check } from './_harness';

/** A small manifest-only GLB with four-byte JSON alignment. */
function manifest(extra: object) {
  const data = JSON.stringify({ asset: { version: '2.0' }, ...extra });
  const padded = data.padEnd(Math.ceil(data.length / 4) * 4);
  const file = Buffer.alloc(20 + padded.length);
  file.write('glTF');
  file.writeUInt32LE(2, 4);
  file.writeUInt32LE(file.length, 8);
  file.writeUInt32LE(padded.length, 12);
  file.write('JSON', 16);
  file.write(padded, 20);
  return encodeGlb(file);
}

export default function packGlb() {
  const ball = readFileSync('src/games/blockjam/models/ball.glb');
  const original = encodeGlb(ball);
  const info = readGlb(original);
  check(info.bytes === ball.length && ball.equals(decodeGlb(original)), 'binary GLB survives JSON transport');
  check(info.triangles > 0 && info.images > 0 && info.materials > 0, 'meshopt virtual buffers and embedded images');
  const bat = readGlb(encodeGlb(readFileSync('src/games/arena/monsters/models/bat.glb')));
  check(bat.animations.includes('walk') && bat.animations.includes('idle'), 'authored animation clip names');
  const embedded = readGlb(manifest({
    buffers: [{ byteLength: 3, uri: 'data:application/octet-stream;base64,AAEC' }],
    images: [{ uri: 'data:image/png;base64,AAEC' }],
    accessors: [{ type: 'VEC3', componentType: 5126, count: 7 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 5 }] }],
  }));
  check(embedded.triangles === 5 && embedded.images === 1, 'embedded data and a non-indexed strip');
  throws(() => readGlb('not base64'), /base64/);
  throws(() => readGlb('A'.repeat(4 * Math.ceil(glbLimit / 3) + 4)), /8 MiB/);
  throws(() => readGlb(encodeGlb(ball.subarray(0, -1))), /complete GLB/);
  throws(() => readGlb(manifest({ asset: { version: '1.0' } })), /version/);
  throws(() => readGlb(manifest({ images: [{ uri: 'https:\/\/example.org/image.png' }] })), /Embed/);
  throws(() => readGlb(manifest({ buffers: [{ byteLength: 3, uri: './other.bin' }] })), /Embed/);
  throws(() => readGlb(manifest({ images: [{ bufferView: 42 }] })), /bufferView/);
  const broken = Buffer.from(ball);
  broken.writeUInt32LE(0xfffffff0, 12);
  throws(() => readGlb(encodeGlb(broken)), /chunk size/);
}
