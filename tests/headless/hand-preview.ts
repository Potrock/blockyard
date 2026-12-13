import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { templates } from '../../src/platform/api/asset-guide';
import { readAssetPack, renameAssetPack, withHandFit } from '../../src/platform/api/asset-pack';
import { readHands, savedHandFit } from '../../src/platform/api/hand-prop';
import { handInputs, handSheet } from '../../src/platform/host/hand-sheet';
import { example } from '../../src/platform/studio/model/examples';
import { saveModel } from '../../src/platform/studio/model/glb';
import { compilePack, packSource } from '../../src/platform/studio/model/portable';
import { compileModel } from '../../src/platform/studio/model/rig';
import { archive, generate, readArchive, starter, updateProps } from '../../src/platform/studio/project';

function dimensions(image: { data: string; mimeType: string } | undefined) {
  ok(image);
  equal(image.mimeType, 'image/png');
  const png = Buffer.from(image.data, 'base64');
  equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

export default async function handPreview() {
  const glb = readFileSync('src/games/blockjam/models/ball.glb').toString('base64');
  const packs = [
    readAssetPack(templates.pocket),
    readAssetPack({ id: 'court', name: 'Court', models: [{ id: 'ball', name: 'Ball', glb }] }),
  ];
  const lantern = { hand: 'right', asset: 'pocket/beacon Harbor' };
  const ball = { hand: 'left', asset: 'court/ball' };
  const original = structuredClone([lantern, ball]);
  const job = {
    kind: 'hands',
    look: { gloves: 'wraps' },
    entries: handInputs(packs, [lantern, ball]),
    pose: 'all',
  } as const;
  const full = await handSheet(job);
  deepStrictEqual(dimensions(full.image), [448, 756]);
  deepStrictEqual(
    full.frames.map((f) => f.pose),
    ['idle', 'run', 'jump'],
  );
  deepStrictEqual(
    full.hands.map((h) => h.mount),
    ['handle', 'support'],
  );
  deepStrictEqual(full.hands, readHands(full.hands, packs));
  deepStrictEqual([lantern, ball], original);
  for (const frame of full.frames) {
    equal(frame.props.length, 2);
    for (const prop of frame.props) {
      ok(prop.screenPercent > 0 && prop.screenPercent < 10);
      equal(prop.coversCenter, false);
      equal(prop.clipped, false);
    }
  }
  const metrics = await handSheet({ ...job, image: false, entries: handInputs(packs, full.hands) });
  ok(!('image' in metrics));
  deepStrictEqual(metrics.frames, full.frames);
  deepStrictEqual(metrics.hands, full.hands);
  ok(metrics.assets.every((a) => a.fit === 'authored'));
  const phone = await handSheet({ ...job, portrait: true, time: 1.2 });
  deepStrictEqual(dimensions(phone.image), [756, 448]);
  equal(phone.aspect, '9:16');
  const empty = await handSheet({ kind: 'hands', look: {}, entries: [] });
  deepStrictEqual(dimensions(empty.image), [640, 360]);
  deepStrictEqual(empty.frames, [{ pose: 'idle', props: [] }]);
  const outside = { ...lantern, mount: 'handle', scale: 0.15, offset: [128, 128, 0] };
  const offscreen = await handSheet({ ...job, pose: 'run', entries: handInputs(packs, [outside]), image: false });
  deepStrictEqual(offscreen.frames[0].props, [{ hand: 'right', screenPercent: 0, clipped: true, coversCenter: false }]);
  const auto = await handSheet({ ...job, entries: handInputs(packs, [outside], true), image: false });
  deepStrictEqual(auto.hands[0], full.hands[0]);
  throws(() => handInputs(packs, [ball, ball]), /only one/i);
  throws(() => handInputs(packs, [{ ...ball, scale: NaN }]), /scale/);
  throws(() => handInputs(packs, [{ ...ball, asset: 'unknown/model' }]), /asset/i);

  const post = readAssetPack(templates.parcel);
  const parcel = { hand: 'right', asset: 'post/parcel Harbor' };
  const fit = handInputs([post], [parcel])[0];
  equal(fit.fit, 'pack');
  equal(fit.prop.mount, 'both');
  async function contact(overrides: object) {
    const shot = await handSheet({ ...job, entries: handInputs([post], [{ ...parcel, ...overrides }]), image: false, pose: 'idle' });
    return shot.assets[0].contact!;
  }
  deepStrictEqual((await contact({})).gapMm, { left: 0, right: 0 });
  for (const mm of [25, -25]) {
    const shifted = await contact({ offset: [0, 1.672 + mm * 0.016, 0] });
    deepStrictEqual(shifted.gapMm, { left: mm, right: mm });
    equal(shifted.offsetY, 1.672);
    ok(shifted.hint?.includes(mm < 0 ? 'below' : 'above'));
  }
  const missed = await contact({ offset: [2, 1.672, 0] });
  deepStrictEqual(missed.gapMm, { left: null, right: 0 });
  equal(missed.offsetY, undefined);
  // The centre is inside the bounds but there is no triangle above the palm.
  const bridge = readAssetPack({
    id: 'rack',
    name: 'Rack',
    assets: [
      {
        id: 'rails',
        name: 'Rails',
        unit: 32,
        boxes: [
          [0, 0, 0, 2, 2, 10, 'base'],
          [10, 0, 0, 2, 2, 10, 'base'],
        ],
      },
    ],
  });
  const gap = await handSheet({
    ...job,
    pose: 'idle',
    image: false,
    entries: handInputs([bridge], [{ hand: 'left', asset: 'rack/rails Harbor', mount: 'support' }]),
  });
  deepStrictEqual(gap.assets[0].contact?.gapMm, { left: null });
  const tilted = await contact({ rotation: [0, 0, 12] });
  ok(tilted.gapMm.left! < 0 && tilted.gapMm.right! > 0);
  equal(tilted.offsetY, undefined);
  const scaled = handInputs([post], [{ ...parcel, scale: fit.prop.scale * 0.5 }])[0];
  deepStrictEqual(scaled.prop.offset, [0, 0.836, 0]);
  equal(scaled.prop.span, 0.177);
  const rotated = await handSheet({
    ...job,
    image: false,
    entries: handInputs([post], [{ ...parcel, mount: 'both', rotation: [0, 90, 0] }], true),
  });
  ok(rotated.hands[0].span! < fit.prop.span!);
  for (const portrait of [false, true]) {
    const shot = await handSheet({ ...job, portrait, entries: [fit] });
    const flipped = await handSheet({ ...job, portrait, entries: handInputs([post], [{ ...parcel, hand: 'left', mount: 'both' }], true) });
    deepStrictEqual(shot.hands, [fit.prop]);
    deepStrictEqual(flipped.hands, [{ ...fit.prop, hand: 'left' }]);
    for (const [i, frame] of shot.frames.entries()) {
      equal(frame.props.length, 1);
      const [box] = frame.props;
      ok(!box.clipped && !box.coversCenter && box.screenPercent > 3 && box.screenPercent < 8);
      deepStrictEqual(flipped.frames[i].props, [{ ...box, hand: 'left' }]);
    }
  }
  throws(() => handInputs([post, ...packs], [parcel, ball]), /both slots/);
  throws(() => handInputs([post], [{ ...parcel, angle: [5, 0, 0] }]), /level/);
  for (const span of [0.15, 0.45, null, NaN, '0.25']) throws(() => handInputs([post], [{ ...parcel, span }]), /span/);
  throws(() => handInputs(packs, [{ ...ball, span: 0.3 }]), /span/);

  const authored = { mount: 'wrist', scale: 0.15, rotation: [0, 35, 0], offset: [0, 1, 0], angle: [0, 0, 0] };
  const fitted = withHandFit(packs[0], 'beacon', authored);
  equal(packs[0].assets[0].handFit, undefined);
  deepStrictEqual(withHandFit(fitted, 'beacon', null), packs[0]);
  throws(() => withHandFit(fitted, 'unknown', authored), /no such/i);
  for (const bad of [{ hand: 'left' }, { offset: [0, -129, 1] }, { scale: Infinity }, { mount: 'shoe' }, { angle: [1, 5] }]) {
    throws(() => readAssetPack({ ...fitted, assets: [{ ...fitted.assets[0], handFit: { ...authored, ...bad } }] }), /handFit/);
  }
  const renamed = renameAssetPack(fitted, 'night');
  const other = { asset: 'night/beacon Coast', hand: 'left' };
  const borrowed = savedHandFit([renamed], other.asset)!;
  borrowed.offset[1]++;
  deepStrictEqual(savedHandFit([renamed], other.asset), authored);
  const preset = handInputs([renamed], [other])[0];
  equal(preset.fit, 'pack');
  deepStrictEqual(preset.prop, { ...other, ...authored });
  const explicit = handInputs([renamed], [{ ...other, mount: 'support' }])[0];
  equal(explicit.fit, 'authored');
  equal(explicit.prop.scale, 1);
  equal(handInputs([renamed], [other], true)[0].fit, 'choose');
  const smaller = await handSheet({ ...job, entries: handInputs(packs, [{ ...ball, scale: 0.22 }]), image: false });
  deepStrictEqual(smaller.hands[0].offset, [0, 1.76, 0]);
  const savedBall = withHandFit(packs[1], 'ball', { mount: 'support', scale: 0.285, offset: [0, 2.28, 0] });
  const same = handInputs([savedBall], [{ ...ball, scale: 0.22 }])[0];
  deepStrictEqual(same.prop, smaller.hands[0]);
  const deliberate = handInputs([savedBall], [{ ...ball, scale: 0.22, offset: [0, 2.3, 0] }])[0];
  deepStrictEqual(deliberate.prop.offset, [0, 2.3, 0]);
  const modified = handInputs([renamed], [{ ...other, scale: 0.12 }])[0];
  deepStrictEqual(modified.prop, { ...other, ...authored, scale: 0.12 });
  const design = example('koi');
  const mixed = withHandFit(withHandFit(saveModel(packs[1], compileModel(design)), design.id, authored), 'ball', authored);
  deepStrictEqual(
    compilePack(packSource(mixed), () => mixed),
    mixed,
  );
  deepStrictEqual(compilePack(packSource(mixed, true)), mixed);
  deepStrictEqual(saveModel(mixed, compileModel(design)), mixed);
  const project = starter('hunt');
  updateProps(project, [renamed, mixed], [preset.prop]);
  const restored = await readArchive(await archive(project));
  deepStrictEqual(restored.packs, project.packs);
  deepStrictEqual(restored.hands, [preset.prop]);
  updateProps(restored, [withHandFit(renamed, 'beacon', { mount: 'support' }), mixed]);
  deepStrictEqual(restored.hands, [preset.prop]);
  ok(generate(restored)['client.ts'].includes('firstPerson.attachment('));
  updateProps(restored, restored.packs!, [{ ...preset.prop, share: true }]);
  ok(generate(restored)['client.ts'].includes('firstPerson.questProps([{ share: true,'));
  throws(() => readHands([{ ...preset.prop, share: 'true' }], [renamed]), /share/);
  throws(() => withHandFit(fitted, 'beacon', { ...authored, share: true }), /handFit/);
}
