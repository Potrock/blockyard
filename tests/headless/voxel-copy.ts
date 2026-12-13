import { deepStrictEqual, equal, ok, rejects, throws } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';
import { VoxelCopies } from '../../src/platform/host/voxel-worker';
import { readAssetPack } from '../../src/platform/api/asset-pack';
import { encodeGlb } from '../../src/platform/api/pack-glb';
import { pngImage } from '../../src/platform/host/png';
import { texturePixels } from '../../src/platform/host/texture-pixels';
import { editableDesign, modelBytes, saveModel } from '../../src/platform/studio/model/glb';
import { importMesh } from '../../src/platform/studio/model/mesh-source';
import { prepareSize } from '../../src/platform/studio/model/size-sheet';
import { sizeSource } from '../../src/platform/studio/model/size-source';
import { compilePack, packSource } from '../../src/platform/studio/model/portable';
import { compileModel } from '../../src/platform/studio/model/rig';
import { owner } from '../../src/platform/studio/model/sculpt';
import { copyIdentity, voxelCopy } from '../../src/platform/studio/model/voxel-copy';
import { archive, readArchive, starter, updateProps, updateReward } from '../../src/platform/studio/project';

const identity = { id: 'sign', name: 'Sign' };

// A one-sided sign with interleaved short positions, normalised byte
// UVs and vertex colours. Use a strip to check the non-indexed path.
function sign(overrides: object = {}, alpha = 255) {
  const data = Buffer.alloc(48);
  for (let i = 0; i < 4; i++) {
    const at = i * 12;
    data.writeInt16LE((i % 2) * 4, at);
    data.writeInt16LE((i >> 1) * 2, at + 2);
    data[at + 6] = (i % 2) * 255;
    data[at + 7] = (i >> 1) * 255;
    data.fill(255, at + 8, at + 12);
  }
  const image = pngImage(2, 1, Buffer.from([0, 255, 0, 0, 255, 0, 255, 0, alpha]));
  const json = JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: data.length, uri: 'data:application/octet-stream;base64,' + data.toString('base64') }],
    bufferViews: [{ buffer: 0, byteStride: 12, byteLength: data.length }],
    accessors: [
      { bufferView: 0, count: 4, type: 'VEC3', componentType: 5122 },
      { bufferView: 0, byteOffset: 6, count: 4, type: 'VEC2', componentType: 5121, normalized: true },
      { bufferView: 0, byteOffset: 8, count: 4, type: 'VEC4', componentType: 5121, normalized: true },
    ],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1, COLOR_0: 2 }, mode: 5, material: 0 }] }],
    images: [{ uri: 'data:image/png;base64,' + image.data }],
    textures: [{ source: 0 }],
    materials: [{ alphaMode: 'MASK', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    ...overrides,
  });
  const padded = json.padEnd(Math.ceil(json.length / 4) * 4);
  const file = Buffer.alloc(20 + padded.length);
  file.write('glTF');
  file.writeUInt32LE(2, 4);
  file.writeUInt32LE(file.length, 8);
  file.writeUInt32LE(padded.length, 12);
  file.write('JSON', 16);
  file.write(padded, 20);
  return encodeGlb(file);
}

async function surfaces() {
  const input = await importMesh(sign(), texturePixels);
  equal(input.triangles, 2);
  deepStrictEqual(input.warnings, []);
  const marked = await importMesh(
    sign({
      nodes: [
        { translation: [2, 0, 0], children: [1, 2, 3] },
        { mesh: 0 },
        { name: 'grip', translation: [1, 2, 3] },
        { name: 'hitbox', mesh: 0, translation: [-1000, 0, 0] },
      ],
    }),
    undefined,
    true,
  );
  deepStrictEqual(marked.grip?.toArray(), [3, 2, 3]);
  deepStrictEqual(marked.bounds.min.toArray(), [2, 0, 0]);
  deepStrictEqual(marked.bounds.max.toArray(), [6, 2, 0]);
  equal(marked.triangles, 2);
  const result = voxelCopy(input, identity, { resolution: 8 });
  deepStrictEqual(result.dimensions, [8, 4, 1]);
  deepStrictEqual(result.design.parts[0].boxes, [
    [-4, 0, 0, 4, 4, 1, '#ff0000'],
    [0, 0, 0, 4, 4, 1, '#00ff00'],
  ]);
  const masked = voxelCopy(await importMesh(sign({}, 0), texturePixels), identity, { resolution: 8 });
  deepStrictEqual(masked.design.parts[0].boxes, [[-4, 0, 0, 4, 4, 1, '#ff0000']]);
  const mirrored = await importMesh(
    sign({
      scene: 1,
      scenes: [{ nodes: [2] }, { nodes: [0] }],
      nodes: [
        { translation: [2, 3, 4], children: [1] },
        { mesh: 0, scale: [-2, 2, 1] },
        { mesh: 0, scale: [10, 10, 10] },
      ],
    }),
    texturePixels,
  );
  deepStrictEqual(mirrored.bounds.min.toArray(), [-6, 3, 4]);
  deepStrictEqual(mirrored.bounds.max.toArray(), [2, 7, 4]);
  const mirror = voxelCopy(mirrored, identity, { resolution: 8 });
  equal(mirror.design.parts[0].boxes[0][6], '#00ff00');
  const tinted = await importMesh(sign({ materials: [{ pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1] } }] }));
  equal(voxelCopy(tinted, identity).design.parts[0].boxes[0][6], '#0000ff');
  const swapped = await importMesh(
    sign({
      materials: [
        { pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: { KHR_texture_transform: { offset: [0.5, 0] } } } } },
      ],
    }),
    texturePixels,
  );
  deepStrictEqual(voxelCopy(swapped, identity, { resolution: 8 }).design.parts, mirror.design.parts);
  const fallback = await importMesh(sign(), async () => {
    throw Error('no image');
  });
  ok(fallback.warnings.some((s) => s.includes('colour maps')));
  equal(voxelCopy(fallback, identity).boxes, 1);
  const finish = voxelCopy(input, identity, { finish: 'Harbor' });
  equal(finish.design.finish, 'Harbor');
  ok(finish.design.parts[0].boxes.every((box) => !box[6].startsWith('#')));
  equal(voxelCopy(input, identity, { colors: 1 }).colors, 1);
  deepStrictEqual(voxelCopy(input, identity, { resolution: 8 }), result, 'reusing the mesh never changes its colours');
  throws(() => voxelCopy(input, identity, { resolution: 5 }), /6–32/);
  throws(() => voxelCopy(input, identity, { colors: 33 }), /1–32/);
  await rejects(importMesh(sign({ nodes: [{ children: [0] }], scenes: [{ nodes: [0] }] })), /invalid/);
  await rejects(importMesh(sign({ nodes: [{ mesh: 0 }], scenes: [{ nodes: [0, 0] }] })), /invalid/);
  await rejects(importMesh(sign({ nodes: [{ mesh: 0, translation: [0, 0] }] })), /invalid/);
  await rejects(importMesh(sign({ nodes: Array(2049).fill({ mesh: 0 }) })), /2,048/);
  await rejects(importMesh(sign({ bufferViews: [{ buffer: 0, byteLength: 12 }] })), /invalid/);
  await rejects(importMesh(sign({ accessors: [{ bufferView: 0, count: 4, type: 'VEC3', componentType: 5122, sparse: {} }] })), /sparse/);
  await rejects(importMesh(sign({ scenes: [{ nodes: [] }] })), /no triangle/);
  await rejects(importMesh(sign({ images: [{ uri: 'file.png' }] })), /Embed/);
}

async function solids() {
  const build = (boxes: unknown[]) =>
    importMesh(encodeGlb(modelBytes(compileModel({ ...identity, unit: 8, parts: [{ id: 'body', pivot: [0, 0, 0], boxes }] }))));
  const block = [-4, 0, -4, 8, 8, 8, '#aaffcc'];
  const solid = voxelCopy(await build([block]), identity, { resolution: 8 });
  deepStrictEqual(solid.design.parts[0].boxes, [block]);
  const frame = await build([
    [-4, 0, -1, 8, 1, 2, '#ff0000'],
    [-4, 7, -1, 8, 1, 2, '#ff0000'],
    [-4, 1, -1, 1, 6, 2, '#ff0000'],
    [3, 1, -1, 1, 6, 2, '#ff0000'],
  ]);
  const boxes = voxelCopy(frame, identity, { resolution: 8 }).design.parts[0].boxes;
  equal(owner(boxes, [0, 4, 0]), -1, 'the opening is still open');
  ok(owner(boxes, [0, 0, 0]) >= 0);
}

async function measured() {
  const glb = sign({ nodes: [{ mesh: 0, translation: [4, -2, 3], scale: [0.25, 0.5, 1] }] });
  const source = { key: 'quay/sign', name: 'Sign', glb };
  const show = await prepareSize(source, {}, texturePixels);
  const front = show({ view: 'front' });
  deepStrictEqual(front.metres, [1, 1, 0]);
  deepStrictEqual(front.baseOffset, [-4.5, 2, -3]);
  ok(front.warnings.some(w => w.includes('pivot')));
  ok(front.frame && front.visiblePixels! > 1000);
  const reduced = show({ view: 'back', scale: .5, image: false });
  deepStrictEqual(reduced.metres, [.5, .5, 0]);
  deepStrictEqual(reduced.baseOffset, [-2.25, 1, -1.5]);
  equal(reduced.frame, undefined);
  throws(() => show({ scale: 0 }));
  throws(() => show({ scale: NaN }));
  throws(() => show({ scale: 3.01 }));
  const edge = show({ view: 'side' });
  equal(edge.visiblePixels, 0);
  ok(edge.warnings.some(w => w.includes('barely visible')));
  equal(source.glb, glb);
  const pack = readAssetPack({ id:'quay', name:'Quay', assets:[{ id:'post', name:'Post', unit:8, boxes:[
    [3,1,2,1,8,3,'wood'],[3,1,2,1,1,3,'stone'],
  ]}]});
  const initial = JSON.stringify(pack);
  const measure = await prepareSize(sizeSource(pack, 'post', 'Coast'), {}, texturePixels);
  const trial = measure({ scale:2 });
  deepStrictEqual(trial.metres,[.25,2,.75]);
  deepStrictEqual(trial.baseOffset,[0,0,0]);
  ok(trial.visiblePixels! > 0 && trial.avatarHeight > 1.7 && trial.avatarHeight < 2.2);
  equal(JSON.stringify(pack), initial);
  throws(() => sizeSource(pack,'missing'));
}

async function packed() {
  const glb = encodeGlb(readFileSync('src/games/blockjam/models/ball.glb'));
  const file = { id: 'ball', name: 'Ball', glb };
  const pack = readAssetPack({ id: 'court', name: 'Court', version: 1, assets: [], models: [file] });
  const mesh = await importMesh(glb, texturePixels);
  ok(mesh.surfaces.some((s) => s.texture));
  const copy = voxelCopy(mesh, copyIdentity(pack, file));
  ok(copy.boxes <= 256 && copy.resolution >= 16 && copy.colors >= 2);
  ok(copy.warnings.some((w) => w.includes('boxes')));
  const edited = saveModel(pack, compileModel(copy.design));
  equal(pack.models?.length, 1);
  equal(edited.models![0].glb, glb);
  deepStrictEqual(editableDesign(edited.models![1].glb), copy.design);
  equal(copyIdentity(edited, file).id, 'ball-vox-2');
  deepStrictEqual(compilePack(packSource(edited, true)), edited);
  throws(() => saveModel(edited, compileModel({ ...copy.design, id: file.id })), /original import/);
  const project = starter('hunt');
  updateProps(project, [edited]);
  updateReward(project, { slot: 'back', asset: 'court/ball-vox', size: 8 });
  const restored = await readArchive(await archive(project));
  deepStrictEqual(restored.reward, project.reward);
  deepStrictEqual(restored.packs, project.packs);
}

async function workerQueue() {
  class FakeWorker extends EventEmitter {
    job?: unknown;
    postMessage(job: unknown) {
      this.job = job;
    }
    terminated = false;
    terminate() {
      this.terminated = true;
    }
  }
  const workers: FakeWorker[] = [];
  const copies = new VoxelCopies(() => {
    const w = new FakeWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
  const job = { identity, glb: sign(), settings: {} };
  const first = copies.run('a', job);
  const second = copies.run('b', job);
  await rejects(copies.run('a', job), /busy/);
  equal(workers.length, 1);
  workers[0].emit('exit', 1);
  await rejects(first, /stopped/);
  equal(workers.length, 2);
  workers[0].emit('message', { result: { id: 'wrong' } });
  workers[1].emit('message', { result: { id: 'own' } });
  equal((await second).id, 'own');
  const active = copies.run('a', job);
  const waiting = copies.run('b', job);
  equal(workers.length, 2, 'reuse the worker while editing');
  copies.close();
  await rejects(active, /closing/);
  await rejects(waiting, /closing/);
  await rejects(copies.run('a', job), /closing/);
  ok(workers.every((w) => w.terminated));
}

export default async function voxelCopies() {
  await workerQueue();
  await surfaces();
  await solids();
  await measured();
  await packed();
}
