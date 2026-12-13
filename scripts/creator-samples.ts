import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { readAssetPack, withHandFit } from '../src/platform/api/asset-pack';
import { swatches, templates } from '../src/platform/api/asset-guide';
import { finishes, type Finish } from '../src/platform/api/materials';
import { readScene } from '../src/platform/api/scene';
import { assetSheet } from '../src/platform/host/asset-sheet';
import { handInputs, handSheet } from '../src/platform/host/hand-sheet';
import { archive, readArchive, starter, updateProps, type Project } from '../src/platform/studio/project';
import { postbirdBay } from '../src/platform/studio/examples/postbird';
import { postbirdTest } from '../src/platform/studio/examples/postbird-test';
import airmail from '../src/platform/studio/model/airmail.json';
import { compileModel } from '../src/platform/studio/model/rig';
import { modelSheet } from '../src/platform/host/model-sheet';

// Explicit, trusted teaching material only. Never copy private projects, the
// dev server's environment or a creator's library into the public download.
const guides = [
  'ACTORS', 'ART', 'ASSETS', 'COURSES', 'CREATORS', 'HANDS', 'HUMANOID', 'LOGIC', 'MODELS',
  'PERFORMANCE', 'PLATFORM', 'PLAYTEST', 'PREFABS', 'REMIX', 'REMOTE', 'REWARDS', 'STUDIO', 'TEAMS', 'TERRAIN', 'VOYAGE', 'WEATHER',
];
const options = { level: 6 as const, mtime: new Date(2026, 0, 1) };

async function orrery(root: string) {
  const folder = await mkdtemp(resolve(tmpdir(), 'blockyard-kit-'));
  try {
    const path = resolve(folder, 'Orrery.glb');
    await promisify(execFile)(process.execPath, [resolve(root, 'scripts/orrery.mjs'), path]);
    return await readFile(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function project(p: Project) {
  const bytes = zipSync(unzipSync(await archive(p)), options);
  const reopened = await readArchive(bytes);
  if (reopened.id !== p.id || Object.keys(reopened.edits).length) throw Error('Example failed to reopen cleanly: ' + p.title);
  return bytes;
}

export async function assemble(root: string, watch: (file: string) => void) {
  const files: Record<string, Uint8Array> = {};
  const put = (path: string, bytes: Uint8Array) => { files['Creator-Kit/' + path] = bytes; };
  const json = (path: string, data: unknown) => put(path, strToU8(JSON.stringify(data, null, 2) + '\n'));
  const source = async (name: string) => {
    const file = resolve(root, name);
    watch(file);
    return readFile(file);
  };
  const glb = await orrery(root);
  for (const path of ['LICENSE', 'scripts/assets.mjs', 'scripts/orrery.mjs'])
    put(path, await source(path));
  put('airmail.plan.json', await source('src/platform/studio/model/airmail.plan.json'));
  for (const guide of guides) {
    const path = 'docs/' + guide + '.md';
    // Keep references to repository-only files legible offline. The two
    // full-size screenshots alone would be six times the rest of the kit.
    const doc = (await source(path)).toString()
      .replaceAll('../src/platform/studio/model/airmail.json', '../airmail.source.json')
      .replaceAll('../src/platform/studio/model/airmail.plan.json', '../airmail.plan.json')
      .replaceAll('../src/platform/api/harbor.json', '../harbor.json')
      .replace(/\[([^\]]+)\]\(\.\.\/(src\/games\/[^)]+)\)/g, '$1 (`$2` in the Blockyard repository)')
      .replace(/^!\[[^\]]+\]\((?:viewmodel|starfighter)\.png\)$/gm, '');
    put(path, strToU8(doc));
  }
  put('README.md', await source('scripts/creator-kit/README.md'));
  put('ASSISTANT.md', await source('scripts/creator-kit/ASSISTANT.md'));
  put('Orrery.glb', glb);
  const atlas = readAssetPack({ id: 'atlas', name: 'Star atlas', models: [
    { id: 'orrery', name: 'Orrery', glb: glb.toString('base64'), animation: 'Orbit',
      handFit: { mount: 'support', scale: 0.144 } },
  ] });
  const pocket = withHandFit(readAssetPack(templates.pocket), 'beacon', { mount: 'handle', scale: 0.393, offset: [0, 1.902, 0] });
  const post = readAssetPack(templates.parcel);
  const harbor = readAssetPack(templates.harbor);
  const quay = readAssetPack(templates.starter);
  for (const pack of [atlas, pocket, post, harbor, quay, readAssetPack(templates.wild), readAssetPack(templates.crossing)])
    json(pack.id + '.json', pack);
  const parcel = await handSheet({
    kind: 'hands', pose: 'all', look: { gloves: 'wraps' },
    entries: handInputs([post], [{ hand: 'right', asset: 'post/parcel Harbor' }]),
  });
  put('images/parcel.png', Buffer.from(parcel.image!.data, 'base64'));
  json('airmail.source.json', airmail);
  json('Postbird Test.json', postbirdTest);
  const palette = Object.fromEntries((Object.keys(finishes) as Finish[]).map(key => [key, swatches(key)]));
  json('palette.json', palette);
  for (const { design } of airmail.models) {
    const art = modelSheet(compileModel(design), 'iso', 0, true);
    put('images/' + design.id + '.png', Buffer.from(art.image.data, 'base64'));
  }
  put('images/harbor.png', Buffer.from(assetSheet(harbor, undefined, 'iso', 240).image!.data, 'base64'));
  const packs = [quay, atlas, harbor, pocket];
  const example = await handSheet({
    kind: 'hands', look: { gloves: 'wraps', topColor: '#2f73bf', skin: '#d68251' },
    entries: handInputs(packs, [
      { asset: 'pocket/beacon Harbor', hand: 'right', share: true },
      { asset: 'atlas/orrery', hand: 'left', share: true },
    ]),
  });
  put('images/hands.png', Buffer.from(example.image!.data, 'base64'));
  const garden = starter('hunt');
  garden.id = 'compass-garden';
  garden.title = 'Compass Garden';
  garden.scene = readScene([
    { id: 'brass', asset: 'atlas/orrery', x: 1.95, y: 70, z: -2.7, yaw: -20, scale: 1.06 },
    { id: 'light', asset: 'quay/light Harbor', x: -1.85, y: 70, z: -2, scale: 0.94 },
    { id: 'sailing', asset: 'harbor/sailboat Harbor', x: -4.25, y: 70, z: -6.3, yaw: 18, scale: 0.78 },
    { id: 'beacon', asset: 'harbor/lighthouse Festival', x: 6.15, y: 70, z: -10, yaw: -38, scale: 1 },
  ].map(o => ({ yaw: 0, ...o, components: [{ type: 'Decoration', value: 1 }] })), packs);
  updateProps(garden, packs, example.hands);
  put('Compass Garden.zip', await project(garden));
  put('Postbird Bay.zip', await project(postbirdBay()));
  const guide = await source('scripts/creator-kit/start.html');
  const colours = Object.entries(palette).map(([key, roles]) =>
    `<li><b>${key}</b>${['dark', 'base', 'trim'].map(role =>
      `<span style="--ink:${roles[role]}">${roles[role]}</span>`).join('')}</li>`).join('');
  put('start.html', strToU8(guide.toString().replace('<!-- palette -->', colours)));
  return zipSync(files, options);
}
