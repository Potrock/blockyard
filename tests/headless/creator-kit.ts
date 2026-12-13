import { deepStrictEqual, equal, ok, throws } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { assemble } from '../../scripts/creator-samples';
import { GameLibrary } from '../../src/platform/host/library';
import { smokeTest } from '../../src/platform/host/packaged';
import { buildGame } from '../../src/platform/package/build';
import { compilePack } from '../../src/platform/studio/model/portable';
import { readArchive } from '../../src/platform/studio/project';
import { postbirdTest } from '../../src/platform/studio/examples/postbird-test';

export default async function creatorKit() {
  const bytes = await assemble(process.cwd(), () => {});
  const kit = unzipSync(bytes);
  const file = (key: string) => {
    const data = kit['Creator-Kit/' + key];
    ok(data?.length, 'Missing ' + key);
    return data;
  };
  const json = (key: string) => JSON.parse(strFromU8(file(key)));
  const doc = strFromU8(file('start.html'));
  ok(!doc.includes('<!-- palette -->') && !doc.includes('<script'));
  for (const [, path] of doc.matchAll(/(?:src|href)="([^"#]+)"/g)) file(decodeURIComponent(path));
  for (const [key, data] of Object.entries(kit)) {
    ok(key.startsWith('Creator-Kit/') && !key.includes('..'));
    if (!key.endsWith('.md')) continue;
    for (const [, path] of strFromU8(data).matchAll(/\]\(([^#\s)]+)/g)) {
      if (!path.includes(':')) ok(kit[posix.join(posix.dirname(key), decodeURIComponent(path))], key + ' → ' + path);
    }
  }
  for (const pack of ['airmail.source', 'pocket', 'post', 'atlas', 'quay', 'wild', 'harbor', 'crossing'])
    compilePack(json(pack + '.json'));
  deepStrictEqual(json('Postbird Test.json'), postbirdTest);
  equal(json('post.json').assets[0].handFit.mount, 'both');
  ok(file('images/parcel.png').length > 500);
  const garden = await readArchive(file('Compass Garden.zip'));
  ok(garden.hands?.length === 2 && garden.hands.every(h => h.share));
  const model = garden.packs?.find(p => p.id === 'atlas')?.models?.[0];
  equal(model?.glb, Buffer.from(file('Orrery.glb')).toString('base64'));
  equal(model?.animation, 'Orbit');
  equal(model?.handFit?.mount, 'support');
  const root = mkdtempSync(join(tmpdir(), 'by-creator-kit-'));
  try {
    // Exercise the standalone helper exactly as it ships, outside the checkout.
    for (const key of ['airmail.source.json', 'atlas.json', 'Orrery.glb', 'scripts/assets.mjs'])
      writeFileSync(join(root, posix.basename(key)), file(key));
    const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ['assets.mjs', ...args], {
      cwd: root, env: {}, encoding: 'utf8', stdio: 'pipe',
    }));
    const result = run('airmail.source.json', 'Orrery.glb', '--id', 'sky-mail', '--out', 'mixed.json',
      '--animation', 'clover=Greet', '--animation', 'orrery=Orbit');
    deepStrictEqual(result.assets, ['clover', 'lamp', 'letter', 'orrery']);
    const local = (name: string) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'));
    const source = local('mixed');
    deepStrictEqual(source.models[0].design, json('airmail.source.json').models[0].design);
    ok(!JSON.stringify(source.prefabs).includes('airmail/') && JSON.stringify(source.prefabs).includes('sky-mail/letter'));
    const mixed = compilePack(source);
    equal(mixed.models?.[0].animation, 'Greet');
    equal(mixed.models?.at(-1)?.glb, model.glb);
    run('atlas.json', '--replace', 'orrery=Orrery.glb', '--animation', 'orrery=', '--out', 'replacement.json');
    const updated = compilePack(local('replacement')).models?.[0];
    equal(updated?.animation, undefined);
    deepStrictEqual(updated?.handFit, model.handFit);
    throws(() => run('mixed.json', '--replace', 'clover=Orrery.glb', '--out', 'invalid.json'), /is editable/);
    throws(() => run('mixed.json', '--replace', 'absent=Orrery.glb', '--out', 'invalid.json'), /No GLB with ID/);
    throws(() => run('mixed.json', '--animation', 'clover=Unknown', '--out', 'invalid.json'), /no such animation/);
    throws(() => run('mixed.json', 'Orrery.glb', '--out', 'invalid.json'), /Duplicate asset ID/);
    const library = GameLibrary.open({
      root, publicUrl: 'http://localhost', platform: 'test', taken: () => false,
      build: (folder, out, id, staged) => buildGame(folder, { out, id, staged }),
      smoke: (folder) => smokeTest(folder, readFileSync('engine/pkg/voxel_engine_bg.wasm'), { seconds: 0.5 }),
    });
    for (const path of ['Compass Garden.zip', 'Postbird Bay.zip']) {
      const project = await readArchive(file(path));
      const result = await library.upload(file(path), 'test', project.id, () => null);
      ok(result.ok, JSON.stringify(result).slice(0, 320));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
