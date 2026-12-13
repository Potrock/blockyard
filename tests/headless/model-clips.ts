import { deepStrictEqual, equal, notEqual, ok, throws } from 'node:assert/strict';
import { AnimationMixer, LoopOnce } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { modelSheet } from '../../src/platform/host/model-sheet';
import { animationNames, limits, loop, readDesign } from '../../src/platform/studio/model/design';
import { example } from '../../src/platform/studio/model/examples';
import { editableDesign, modelBytes, packFile, saveModel } from '../../src/platform/studio/model/glb';
import { compilePack, packSource } from '../../src/platform/studio/model/portable';
import { compileModel, matrices, withClip } from '../../src/platform/studio/model/rig';
import { ModelSession } from '../../src/platform/studio/model/session';
import mail from '../../src/platform/studio/model/airmail.json';

export default async function modelClips() {
  const owl = compileModel(mail.models[0].design);
  const raw = modelBytes(owl);
  const { scene, animations } = await new GLTFLoader().parseAsync(raw.buffer, '');
  const mixer = new AnimationMixer(scene);
  const names = animationNames(owl.design);
  deepStrictEqual(
    animations.map((c) => c.name),
    names,
  );
  const bindings = mail.prefabs[0].parts[0].actor!.model.clips;
  for (const name of Object.values(bindings)) ok(names.includes(name), name);
  deepStrictEqual(editableDesign(packFile(owl).glb), owl.design);
  const shots = new Set<string>();
  for (const clip of animations) {
    const active = withClip(owl, clip.name);
    equal(active.parts[0].positions, owl.parts[0].positions);
    deepStrictEqual(modelBytes(active), raw, 'selection must not change exported clips or autoplay');
    ok(Math.abs(clip.duration - active.duration) < 1e-6);
    const sheet = modelSheet(active, 'front');
    equal(sheet.clip, clip.name);
    equal(sheet.times[1], 0.25 * active.duration);
    shots.add(sheet.image.data);
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().play();
    for (const f of [0, 0.08, 0.28, 0.5, 0.66, 0.84, 1]) {
      const time = active.duration * f;
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      for (const [i, expected] of matrices(active, time).entries()) {
        const part = active.parts[i];
        const actual = scene.getObjectByName(part.id)!.matrixWorld;
        ok(
          expected.elements.every((v, j) => Math.abs(v - actual.elements[j]) < 1e-5),
          [clip.name, part.id, f].join(' '),
        );
      }
    }
  }
  equal(shots.size, names.length, 'every bound motion produces distinct poses');
  throws(() => withClip(owl, 'Typos'), /Unknown animation/);
  throws(() => modelSheet(withClip(owl, 'Hop'), 'iso', 2), /fit within/);
  equal(withClip(owl, null).animated, false);

  const wave = new ModelSession(owl.design);
  wave.selectClip('Greet');
  const wing = (side: string) => owl.design.parts.findIndex((p) => p.id === side);
  wave.select(wing('right'));
  wave.seek(0.46);
  const pose = wave.copyPose();
  wave.select(wing('left'));
  wave.pastePose(pose, true);
  deepStrictEqual(wave.key?.rotate, [-19, 0, -127]);
  equal(pose.rotate?.[2], 127);
  wave.retime(0.7, true);
  ok(wave.keys().find((k) => k.at === 0.46));
  ok(wave.keys().find((k) => k.at === 0.7));
  throws(() => wave.retime(0.46), /already has a key/);
  equal(wave.time, 0.7);
  wave.undo();
  wave.undo();
  deepStrictEqual(wave.design, owl.design);
  wave.seek(0.345);
  const blended = wave.copyPose();
  wave.selectClip('Chirp');
  wave.pastePose(blended);
  equal(wave.time, 0);
  deepStrictEqual(wave.key?.rotate, blended.rotate);
  deepStrictEqual(wave.design.parts, owl.design.parts);

  const s = new ModelSession(example('koi'));
  const saved = s.design;
  const before = s.rig.parts[0].positions;
  s.addClip(true);
  s.renameClip('Swoop');
  s.duration(1);
  s.seek(0.37);
  s.addKey('rotate', 0, 27);
  equal(s.rig.parts[0].positions, before);
  deepStrictEqual(s.design.parts, saved.parts);
  s.retime(0.38);
  equal(s.key?.rotate?.[0], 27);
  s.renamePart('fish');
  equal(
    s.design.clips?.[0].tracks.some((t) => t.part === 'body'),
    false,
  );
  equal(s.keys().find((k) => k.at === 0.38)?.rotate?.[0], 27);
  s.addPart('copy');
  const copy = s.part.id;
  notEqual(copy, 'fish');
  equal(s.key?.rotate?.[0], 27);
  s.deleteKey();
  equal(s.key, undefined);
  s.deletePart();
  equal(
    s.design.clips?.[0].tracks.some((t) => t.part === copy),
    false,
  );
  s.selectClip(loop);
  equal(s.rig.duration, saved.duration);
  s.selectClip('Swoop');
  s.deleteClip();
  equal(s.design.clips, undefined);
  s.undo();
  equal(s.clip, 'Swoop');
  s.replace(example('blank'));
  equal(s.design.clips, undefined);
  equal(s.clip, loop);
  while (s.canUndo) s.undo();
  deepStrictEqual(s.design, saved);
  ok(!s.dirty);

  const block = new ModelSession(example('blank'));
  block.addClip();
  equal(block.rig.animated, false);
  equal(packFile(block.rig).animation, undefined);
  block.addKey('move', 1, 2);
  block.seek(1);
  block.addKey('move', 1, 5);
  block.addClip(true);
  block.renameClip('Jump');
  block.selectClip(loop);
  const file = packFile(block.rig);
  equal(file.animation, 'Wave');
  deepStrictEqual(editableDesign(file.glb), block.design);
  const custom = compilePack({ id: 'mini', name: 'Mini', models: [{ design: block.design, animation: 'Jump' }] });
  deepStrictEqual(compilePack(packSource(custom)), custom);
  const model = saveModel(custom, block.rig);
  equal(model.models![0].animation, 'Jump');
  delete model.models![0].animation;
  equal(saveModel(model, block.rig).models![0].animation, undefined);
  deepStrictEqual(compilePack(packSource(model)), model);

  const base = example('blank');
  const good = { part: 'body', keys: [{ at: 0 }] };
  const test = (clip: object) => readDesign({ ...base, clips: [{ name: 'Jump', duration: 1, tracks: [good], ...clip }] });
  throws(() => test({ name: 'loop' }), /Duplicate/);
  throws(() => test({ name: 'A\nB' }), /letters/);
  throws(() => test({ duration: NaN }), /duration/);
  throws(() => test({ tracks: [{ ...good, part: 'nope' }] }), /missing part/);
  throws(() => test({ tracks: [{ part: 'body', keys: [{ at: 1.2 }] }] }), /unique time/);
  throws(() => test({ tracks: [{ part: 'body', keys: Array(limits.keys + 1).fill({ at: 0.1 }) }] }), /keys/);
  throws(() => readDesign({ ...base, clips: Array(limits.clips + 1).fill({}) }), /named clips/);
  throws(() => readDesign({ ...s.design, clips: [{ name: 'Bounce', duration: 1, tracks: [good, good] }] }), /Duplicate track/);
  console.log(
    '  Motion editor · ' +
      names.length +
      ' independent animations · exported Three.js poses match every joint · active clip, history and autoplay',
  );
}
