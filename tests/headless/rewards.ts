import { deepStrictEqual, equal, notDeepStrictEqual, ok, throws } from 'node:assert/strict';
import { games } from '../../src/games/server';
import { PixelModel } from '../../src/platform';
import { assetGuide } from '../../src/platform/api/asset-guide';
import { decodeGlb, encodeGlb } from '../../src/platform/api/pack-glb';
import type { CosmeticModel } from '../../src/platform/api/types';
import { characterLook } from '../../src/platform/character/look';
import { fitsProp } from '../../src/platform/character/prop';
import { propMesh } from '../../src/platform/character/prop-mesh';
import { Avatars, standIn, type AvatarsParts } from '../../src/platform/client/avatars';
import { distantAvatar } from '../../src/platform/client/character';
import { WearCatalog } from '../../src/platform/client/wear';
import { PLATFORM_COSMETICS } from '../../src/platform/cosmetics';
import { postbirdBay } from '../../src/platform/studio/examples/postbird';
import { example } from '../../src/platform/studio/model/examples';
import { compilePack } from '../../src/platform/studio/model/portable';
import { archive, generate, readArchive, rewardFor, starter, updateProps, updateReward } from '../../src/platform/studio/project';
import { fittedReward, readReward } from '../../src/platform/studio/reward';

function painted() {
  const color = '#f44';
  const a = new PixelModel()
    .pair(2, 4, -4, 4, 2, 4, color, 1)
    .stamp(-4, 0, 0, ['.ll.', 'l..l'], { l: { color: '#0ff', glow: true } }, 2, 2);
  const before = a.build();
  equal(before.boxes.length, 5);
  const [right, left, top, bottom] = before.boxes;
  deepStrictEqual(right, { from: [0.5, 1, -1], to: [1.5, 1.5, 0], color, round: 0.25 });
  deepStrictEqual(left.from, [-1.5, 1, -1]);
  deepStrictEqual(top.from, [-0.5, 0.5, 0]);
  deepStrictEqual(top.to, [0.5, 1, 0.5]);
  equal(bottom.glow, true);
  top.from[0] = 88;
  ok(a.build().boxes[2].from[0] === -0.5, 'editing a snapshot cannot change another build');
  const badge = new PixelModel().disc(0, 0, 1, 5, 1, color).build();
  const area = badge.boxes.reduce((n, b) => n + 16 * (b.to[0] - b.from[0]) * (b.to[1] - b.from[1]), 0);
  equal(area, 80);
  ok(badge.boxes.length < 10, 'coalesced scan lines');
  throws(() => new PixelModel().disc(0, 0, 0, Infinity, 1, color), /radius/);
  throws(() => new PixelModel().stamp(0, 0, 0, ['x'], {}), /colour/);
  throws(() => new PixelModel().box(0, 0.5, 0, 1, 2, 3, color), /integer/);
  throws(() => new PixelModel().box(0, 0, 0, 65, 65, 65, color).build(), /262144/);
  throws(() => new PixelModel().box(508, 0, 0, 1, 1, 1, color).build(), /508/);
  throws(() => new PixelModel().stamp(0, 0, 0, Array(5).fill('a.'.repeat(64)), { a: color }), /256/);
  throws(() => new PixelModel().build(), /256/);
}

function edits() {
  const kit = assetGuide().pack;
  const hat = { slot: 'hat', asset: 'quay/light Coast', hair: 'keep' };
  const read = (x: unknown) => readReward(x, [kit]);
  for (const invalid of [
    null,
    [],
    {},
    'shirt',
    { ...hat, other: 'a' },
    { ...hat, slot: 'shirt' },
    { ...hat, slot: 'back' },
    { ...hat, hair: 'short' },
    { ...hat, turn: 45 },
    { ...hat, size: Infinity },
    { ...hat, size: 12.001 },
    { ...hat, name: 'x\n' },
    { ...hat, offset: [7, 0, 0] },
    { ...hat, offset: [0, 0] },
    { ...hat, offset: [0, NaN, 0] },
    { ...hat, asset: 'missing/unknown' },
  ])
    throws(() => read(invalid));
  const fit = read(hat);
  ok(typeof fit === 'object');
  deepStrictEqual(fit, { ...hat, size: 8.5, offset: [0, 0, 0], turn: 0 });
  const original = fittedReward(fit, [kit]);
  equal(original.hair, 'keep');
  const higher = fittedReward({ ...fit, offset: [0, 1.5, 0] }, [kit]);
  equal(higher.model.boxes[0].from[1], original.model.boxes[0].from[1] + 1.5);
  const p = starter('hunt');
  updateProps(p, [kit]);
  const title = generate(p)['meta.ts'];
  p.edits['meta.ts'] = '// Artist notes\n' + title;
  updateReward(p, fit);
  ok(p.edits['meta.ts']!.startsWith('// Artist notes\n'));
  deepStrictEqual(rewardFor(p).model, original.model);
  const after = structuredClone(p);
  throws(() => updateProps(p, []));
  deepStrictEqual(p, after);
  p.edits['meta.ts'] = p.edits['meta.ts']!.replace('badge: ', 'badge: /* hand painted */ ');
  const manual = structuredClone(p);
  throws(() => updateReward(p, 'pack'), /custom edits/);
  deepStrictEqual(p, manual);
  const replacement = { ...kit, id: 'pier' };
  const next = { ...fit, name: 'Pier light', asset: fit.asset.replace('quay/', 'pier/') };
  throws(() => updateProps(p, [replacement], [], { ...p, reward: next }), /custom edits/);
  deepStrictEqual(p, manual, 'a code conflict leaves both the pack and reward alone');
  delete p.edits['meta.ts'];
  updateProps(p, [replacement], [], { ...p, reward: next });
  deepStrictEqual(p.reward, next);
  deepStrictEqual(p.packs, [replacement]);
  deepStrictEqual(rewardFor(p).model, original.model);
  updateReward(p, 'title');
  updateProps(p, []);
  equal(rewardFor(p).slot, 'title');
}

function design() {
  const base = example('blank');
  const kit = compilePack({
    id: 'gifts',
    name: 'Gifts',
    models: [
      {
        design: {
          ...base,
          id: 'kite',
          parts: [
            { id: 'frame', rotate: [0, 0, 45], pivot: [0, 0, 0], boxes: [[-3, -3, 0, 6, 6, 1, '#ee6940']] },
            { id: 'tail', parent: 'frame', pivot: [0, 0, 0], boxes: [[-1, -7, 0, 2, 4, 1, '#114455']] },
          ],
        },
      },
    ],
  });
  const fit = readReward({ slot: 'back', asset: 'gifts/kite' }, [kit]);
  ok(typeof fit === 'object');
  const kite = fittedReward(fit, [kit]);
  ok(fitsProp(kite.model) && kite.model.boxes.length > 4, 'rasterize a posed parent and child');
  const tail = kite.model.boxes.filter((b) => b.color === '#114455');
  ok(tail.length > 1 && tail.every((b) => b.from[0] >= 0), 'child inherits the parent rest rotation');
  const turned = fittedReward({ ...fit, turn: 90 }, [kit]);
  notDeepStrictEqual(kite.model, turned.model);
  for (const b of turned.model.boxes) for (const n of [...b.from, ...b.to]) ok(Number.isInteger(n * 4));
  const file = kit.models![0];
  const bytes = decodeGlb(file.glb);
  bytes[bytes.length - 1] ^= 1;
  file.glb = encodeGlb(bytes);
  throws(() => readReward(fit, [kit]), /imported GLB/);
}

async function presetArt() {
  for (const reward of ['pack', 'crown'] as const) {
    const p = { ...starter('hunt'), reward };
    const preview = rewardFor(p);
    ok(fitsProp(preview.model));
    const full = propMesh(preview.model),
      distant = propMesh(preview.model, true);
    ok(full.index.length / 3 < 2400 && distant.index.length < full.index.length);
    ok(preview.model.boxes.some((b) => b.glow));
    notDeepStrictEqual(preview.model, rewardFor({ ...p, theme: 'midnight' }).model);
    deepStrictEqual(generate(await readArchive(await archive(p))), generate(p));
    const old = { ...p, rewardArt: undefined };
    equal(rewardFor(old).model?.boxes.length, reward === 'crown' ? 9 : 6);
    const previous = generate(old);
    const restored = await readArchive(await archive(old));
    equal(restored.rewardArt, undefined);
    deepStrictEqual(generate(restored), previous);
    restored.edits['meta.ts'] = '// Keep my change\n' + previous['meta.ts'];
    updateReward(restored, 'title');
    updateReward(restored, reward);
    equal(restored.edits['meta.ts'], '// Keep my change\n' + previous['meta.ts']);
  }
}

async function lateArrival(model: CosmeticModel) {
  const catalog = new WearCatalog([], async (id) => ({
    id,
    title: 'Fair',
    cosmetics: { ears: { name: 'Ears', slot: 'hat', hair: 'keep', model } },
  }));
  const p = standIn({ x: 0, y: 0, z: 0, yaw: 0 }, 70);
  p.wear = ['fair:ears', 'blockyard:backpack', 'blockyard:tag_sky'];
  const def = { uniform: { hat: 'brim' } };
  const a = new Avatars({ def, cosmetic: (id: string) => catalog.get(id) } as unknown as AvatarsParts);
  const look = () => characterLook(a.modelOf(p)!.gltf!.url)!;
  equal(look().hat, 'brim');
  await catalog.include(p.wear);
  equal(look().hat, 'none');
  equal(look().hatHair, false);
  p.wear[0] = 'blockyard:cap';
  equal(look().hatHair, true);
  p.wear = [];
  equal(look().hat, 'brim');
}

export default async function rewards() {
  await presetArt();
  painted();
  edits();
  design();
  const bay = postbirdBay();
  const original = rewardFor(bay);
  ok(original.model && fitsProp(original.model));
  const restored = await readArchive(await archive(bay));
  deepStrictEqual(restored.reward, bay.reward);
  deepStrictEqual(rewardFor(restored), original);
  await lateArrival(original.model);
  ok(distantAvatar(24 ** 2, false) && distantAvatar(21 ** 2, true));
  ok(!distantAvatar(21 ** 2, false) && !distantAvatar(18 ** 2, true));
  let nearTriangles = 0,
    farTriangles = 0;
  let count = 0,
    high = 0;
  for (const entries of [PLATFORM_COSMETICS, ...games.map((g) => g.cosmetics ?? {})]) {
    for (const c of Object.values(entries)) {
      if (!c.model) continue;
      ok(fitsProp(c.model), c.name);
      const m = propMesh(c.model);
      const reduced = propMesh(c.model, true);
      ok(reduced.index.length > 0 && reduced.index.length < 3 * 3000, c.name + ' distant mesh');
      if (!c.model.boxes.some((b) => b.glow)) equal(m.atlas.glow.byteLength, 4);
      nearTriangles += m.index.length / 3;
      farTriangles += reduced.index.length / 3;
      ok(m.index.length && m.index.length <= 3 * 6000, c.name + ' triangles ' + m.index.length / 3);
      ok(m.atlas.width * m.atlas.height <= 1024 * 1024, c.name + ' atlas');
      high = Math.max(high, m.index.length / 3);
      count++;
    }
  }
  ok(count > 8);
  ok(farTriangles < nearTriangles * 0.6, 'distant outfits stay substantially cheaper');
  console.log(count + ' accessories checked, up to ' + high + ' triangles. Custom fit, offline archive and late arrival passed.');
}
