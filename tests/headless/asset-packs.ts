import { deepStrictEqual, rejects, throws } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import { assetGuide, inspectAsset, packSummary } from '../../src/platform/api/asset-guide';
import { packModel, readAssetPack, readAssetPacks } from '../../src/platform/api/asset-pack';
import { renderAsset } from '../../src/platform/api/asset-preview';
import { assetModel, readScene } from '../../src/platform/api/scene';
import { handRecipe, handSource, readHands } from '../../src/platform/studio/hand-props';
import { archive, generate, readArchive, starter } from '../../src/platform/studio/project';
import { check } from './_harness';

export default async function assetPacks() {
  for (const example of ['starter', 'harbor', 'wild', 'pocket', 'parcel', 'crossing'] as const) {
    const { pack, roles, examples } = assetGuide(example);
    check(examples.includes(example) && pack.assets.length > 0, example + ' is discoverable');
    for (const asset of pack.assets) {
      check(asset.boxes.every((box) => Object.hasOwn(roles, box[6])), asset.id + ' uses documented swatches');
      deepStrictEqual(inspectAsset(asset, pack.finish).warnings, [], asset.id + ' is a clean reference design');
      const model = packModel(asset, pack.finish);
      for (const view of ['iso', 'front', 'back'] as const) {
        const pixels = renderAsset(model, 80, 80, view);
        check(pixels.some((value, i) => i % 4 === 3 && value > 0), asset.id + ' visible from ' + view);
      }
    }
  }

  // A piece can intentionally float or use fixed materials. Report those choices without blocking imports.
  const quay = assetGuide().pack;
  const light = quay.assets[0];
  const grip = { hand: 'right', mount: 'handle', asset: 'quay/light Coast', scale: .23 };
  for (const template of ['hunt', 'isles', 'rover', 'jumps', 'sprint'] as const) {
    const game = starter(template);
    game.packs = [quay];
    const start = generate(game)['client.ts'];
    game.hands = readHands([grip], game.packs);
    const changed = generate(game)['client.ts'];
    check(changed.includes('firstPerson.attachment(') && !changed.includes('undefined'), template + ' carries a prop');
    check(handSource(start, start + '// custom', changed) === changed + '// custom', 'client extensions are retained');
    check(!handSource(changed, changed.replace('.attachment(', '.alternative('), start), 'respect a customized prop');
    if (template === 'hunt') {
      const previous = start.replace('{ reward: { model: heart } }', '');
      check(handSource(start, previous, changed) === changed.replace('{ reward: { model: heart } }', ''), 'fit old hunt clients');
      check(changed.includes('standard({ reward: { model: heart } })'), 'hands and reward both installed');
    }
    deepStrictEqual((await readArchive(await archive(game))).hands, game.hands, 'same attachment on ZIP import');
  }
  const converted = handRecipe([quay], grip.asset);
  check(converted.model.boxes.length === light.boxes.length && converted.scale === 64 / light.unit, 'match the cells and scale of the recipe');
  throws(() => readHands([{ ...grip, asset: 'quay/absent Coast' }], [quay]));
  throws(() => readHands([{ ...grip, offset: [0, 0, NaN] }], [quay]));
  const recipe = (boxes: unknown[]) => readAssetPack({ ...quay, assets: [{ ...light, boxes }] }).assets[0];
  const custom = recipe([
    [11, 11, 11, 3, 3, 3, 'wood'],
    [12, 12, 12, 1, 1, 1, 'glow'],
    [18, 11, 11, 1, 1, 1, 'trim'],
    [18, 11, 11, 1, 1, 1, 'wood'],
  ]);
  const report = inspectAsset(custom, quay.finish);
  deepStrictEqual(report.metres, [1, 3 / 8, 3 / 8], 'empty margins do not inflate the dimensions');
  check(report.voxels === 28 && report.islands === 2, 'count final cells and separate pieces');
  check(report.warnings.some((w) => /exposed.*1/.test(w)) && report.warnings.some((w) => /overwrite.*2/.test(w)), 'point to hidden boxes');
  throws(() => recipe([[0, 0, 0, 1, 1, 1, 'unknown']]), /material role/);
  throws(() => recipe([[63, 0, 0, 2, 1, 1, 'wood']]), /64/);
  throws(() => recipe([[0, 0, 0, 64, 64, 17, 'wood']]), /65,536/);

  const modelBytes = readFileSync('src/games/arena/monsters/models/bat.glb');
  const ball = readFileSync('src/games/blockjam/models/ball.glb');
  const bat = { id: 'bat', name: 'Bat', glb: modelBytes.toString('base64'), animation: 'idle' };
  const spare = { id: 'spare-ball', name: 'Ball', glb: ball.toString('base64') };
  const pack = readAssetPack({ ...quay, assets: [light, { ...light, id: 'spare-light' }], models: [bat, spare] });
  throws(() => readAssetPack({ ...quay, models: [{ ...bat, id: light.id }] }), /repeats/);
  throws(() => readAssetPack({ ...quay, models: [{ ...bat, animation: 'missing-clip' }] }), /animation/);
  throws(() => readAssetPacks([quay, pack]), /Duplicate/);
  const summary = packSummary(pack);
  check(summary.models[0].key === 'quay/bat' && !('glb' in summary.models[0]), 'model key without binary payload or finish');

  const project = starter('hunt');
  project.packs = [pack];
  const place = (id: string, asset: string, x: number) => ({ id, asset, x, y: 70, z: 2, yaw: 0, scale: 1, components: [] });
  const lamp = place('lamp', 'quay/light Festival', 3);
  const actor = place('bat', 'quay/bat', 4);
  project.scene = readScene([lamp, actor, place('bat-2', actor.asset, 5)], project.packs);
  deepStrictEqual(assetModel(lamp.asset, project.packs), packModel(light, 'Festival'), 'placement pins a finish over the pack default');
  throws(() => readScene([lamp]), /Missing/);
  throws(() => readScene([{ ...lamp, asset: 'quay/light' }], project.packs), /Unknown/);
  throws(() => readScene([{ ...actor, asset: 'quay/bat Festival' }], project.packs), /Missing/);

  // Only the used recipes and links reach play. Studio keeps the complete editable pack.
  const code = generate(project)['server.ts'];
  const path = 'packs/quay/bat.glb';
  check(code.includes(JSON.stringify(light)) && code.split(path + '?url').length === 2, 'one model import for two placements');
  check(!code.includes('spare-light') && !code.includes('spare-ball') && !code.includes(bat.glb), 'no unused or inline model data');
  const zip = await archive(project);
  const files = unzipSync(zip);
  check(modelBytes.equals(files[path]) && ball.equals(files['packs/quay/spare-ball.glb']), 'original GLB bytes in the archive');
  const restored = await readArchive(zip);
  deepStrictEqual(restored.packs, project.packs);
  deepStrictEqual(restored.scene, project.scene);
  deepStrictEqual(restored.edits, {}, 'restoring a generated scene leaves it editable');
  delete files[path];
  await rejects(readArchive(zipSync(files)), /Missing or oversized model/);
}
