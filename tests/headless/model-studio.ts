import { deepStrictEqual, ok, throws } from 'node:assert';
import { AnimationMixer, LoopOnce } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { compileModel, matrices, poseAt } from '../../src/platform/studio/model/rig';
import { editableDesign, modelBytes, packFile, saveModel } from '../../src/platform/studio/model/glb';
import { designFromAsset, limits, readDesign } from '../../src/platform/studio/model/design';
import { example } from '../../src/platform/studio/model/examples';
import { modelSheet } from '../../src/platform/host/model-sheet';
import { encodeGlb, readGlb } from '../../src/platform/api/pack-glb';
import { readAssetPack } from '../../src/platform/api/asset-pack';
import { templates } from '../../src/platform/api/asset-guide';
import { archive, readArchive, starter } from '../../src/platform/studio/project';

export default async function modelStudio() {
  for (const key of ['blank', 'mill', 'koi'] as const) {
    const design = example(key);
    const rig = compileModel(design);
    const file = packFile(rig),
      raw = modelBytes(rig);
    deepStrictEqual(editableDesign(file.glb), design);
    deepStrictEqual(modelBytes(compileModel(JSON.parse(JSON.stringify(design)))), raw);
    const info = readGlb(file.glb);
    ok(info.materials === 1 && info.triangles === rig.triangles && info.triangles < 1200);
    ok(!rig.animated ? info.animations.length === 0 : info.animations[0] === 'Loop');
    const { scene, animations } = await new GLTFLoader().parseAsync(raw.buffer, '');
    const mixer = new AnimationMixer(scene);
    if (animations.length) {
      const action = mixer.clipAction(animations[0]);
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
    }
    for (const fraction of [0, 0.08, 0.33, 0.77, 0.94, 1]) {
      const time = design.duration * fraction;
      const target = matrices(rig, time);
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      target.forEach((world, i) => {
        const found = scene.getObjectByName(rig.parts[i].id)!;
        ok(
          found && world.elements.every((v, j) => Math.abs(v - found.matrixWorld.elements[j]) < 1e-5),
          'runtime animation matches the editor ' + key + ' ' + i + ' ' + time,
        );
      });
    }
    const multi = modelSheet(rig);
    const front = modelSheet(rig, 'front', 0);
    ok(multi.image.data !== front.image.data && front.image.data.startsWith('iVBOR') && multi.times.length === (rig.animated ? 4 : 1));
    raw[raw.length - 1] ^= 1;
    ok(!editableDesign(encodeGlb(raw)), 'preserve an externally changed mesh even if source metadata remains');
    throws(
      () => saveModel(readAssetPack({ name: 'Models', id: 'models', models: [{ ...file, glb: encodeGlb(raw) }] }), rig),
      /original import/,
    );
  }
  let pack = readAssetPack(templates.starter);
  const copy = designFromAsset(pack.assets[0], pack.finish);
  pack = saveModel(pack, compileModel(copy));
  pack = saveModel(pack, compileModel(example('koi')));
  pack = saveModel(pack, compileModel({ ...example('koi'), name: 'Orange koi' }));
  const project = starter('hunt');
  project.packs = [pack];
  project.scene = [
    { asset: pack.id + '/cloud-koi', id: 'pond', x: 2, y: 70, z: -5, scale: 1, yaw: 0, components: [{ type: 'Decoration', value: 1 }] },
  ];
  const restored = await readArchive(await archive(project));
  deepStrictEqual(restored.packs, project.packs);
  deepStrictEqual(restored.scene, project.scene);
  ok(restored.packs?.[0].models?.length === 2 && restored.packs[0].models[1].name === 'Orange koi');
  const base = example('blank');
  const part = base.parts[0];
  const single = (p: object) => readDesign({ ...base, parts: [{ ...part, ...p }] });
  throws(() => single({ parent: 'body' }), /Circular/);
  throws(() => single({ parent: 'absent' }), /Missing/);
  throws(() => single({ keys: [{ at: 0 }, { at: 0 }] }), /unique time/);
  throws(() => single({ keys: [{ at: 2.1 }] }), /unique time/);
  throws(() => single({ keys: [{ at: 0.1, move: [NaN, 0, 0] }] }), /move/);
  throws(() => single({ keys: [{ at: 0.1, rotate: [0, 0, Infinity] }] }), /rotate/);
  throws(() => single({ boxes: [...part.boxes, [0, 0, 0, 1, 1, 1, 'constructor']] }), /hex/);
  throws(() => single({ boxes: [...part.boxes, [0, 0, 0, 129, 1, 1, 'base']] }), /positive/);
  throws(() => single({ boxes: Array(limits.boxes + 1).fill(part.boxes[0]) }), /boxes/);
  throws(() => single({ pivot: [0, '1', 2] }), /pivot/);
  throws(() => single({ url: 'ignored' }), /Unknown/);
  const childFirst = compileModel({
    ...base,
    parts: [
      { ...part, id: 'child', parent: 'body' },
      {
        ...part,
        keys: [
          { at: 0, move: [2, 0, 0] },
          { at: 1, move: [0, 1, 0] },
        ],
      },
    ],
  });
  deepStrictEqual(poseAt(childFirst, 1, 0.5).move, [1, 0.5, 0]);
  const poses = matrices(childFirst, 0.5);
  deepStrictEqual(poses[0].elements, poses[1].elements);
  console.log(
    '  Model Studio · actual GLTFLoader animation and skin colours · preview sheet · GLB and project round trips · import protection',
  );
}
