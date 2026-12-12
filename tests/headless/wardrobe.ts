import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { games, devGames } from '../../src/games/server';
import { defineGame, Models, type Uniform } from '../../src/platform';
import { avatarCode, avatarLook, AVATAR_PRESETS, normalAvatar, parseAvatar } from '../../src/platform/avatar';
import { buildCharacter, characterVoxels } from '../../src/platform/character/build';
import { characterLook, characterUrl, PLAIN_LOOK, uniformOver } from '../../src/platform/character/look';
import { outfits } from '../../src/platform/character/wardrobe';
import { Avatars, type AvatarsParts } from '../../src/platform/client/avatars';
import { characterScene, distantGeometry } from '../../src/platform/client/character';
import { GltfFigure, GltfLibrary } from '../../src/platform/client/gltf';
import { WearCatalog } from '../../src/platform/client/wear';
import { GameHost } from '../../src/platform/host/game';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { check } from './_harness';

export default async function wardrobe() {
  const base = AVATAR_PRESETS[1].avatar;
  const code = avatarCode({ ...base, gloves: 4, gloveColor: 6 });
  check(code.startsWith('c') && parseAvatar(code)?.gloveColor === 6 && normalAvatar(code) === code, 'new glove choices round trip');
  check(avatarCode(base).startsWith('b') && normalAvatar('a3632182f1')?.startsWith('b'), 'unchanged codes for prior avatars');
  const identity = avatarLook(code);
  const kit = {
    top: 'jacket',
    topColor: '#269',
    emblem: 'wings',
    neckwear: 'scarf',
    gloves: 'leather',
    hat: 'brim',
    hatColor: '#543',
    skin: '#000',
    build: 'heavy',
    eyes: '#fff',
    hair: 'bald',
  } as Uniform;
  const over = uniformOver(kit, { gloves: 'bare', hat: 'none', topColor: 'not a colour' });
  check(
    over.topColor === '#226699' && over.hat === 'none' && over.gloves === 'bare' && !('skin' in over) && !('build' in over),
    'only valid clothing fields, including intentional removals',
  );
  check(
    outfits({ uniform: kit, wardrobe: [null, { name: 1, uniform: {} }] as never })[0].uniform.top === 'jacket',
    'safe even with malformed catalog data',
  );

  const game = defineGame({
    id: 'wardrobe',
    title: 'Test',
    world: { terrain: 'flat' },
    uniform: kit,
    player: { avatarStyle: { poses: { gait: { width: 0.21 } } } },
  });
  const host = new GameHost(game, {
    engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
    seed: 4,
    remote: true,
    radius: 3,
    budget: Infinity,
  });
  const c = host.connect();
  host.command(c.id, { t: 'start', avatar: code });
  for (let i = 0; i < 10; i++) host.step(1 / 30);
  const p = host.sim.players[0];
  check(p.api.avatarLook.skin === identity.skin, 'a portrait reads the personal appearance');
  const views = new Avatars({ def: game, cosmetic: () => ({ slot: 'hat' }) } as unknown as AvatarsParts);
  p.api.setUniform({ gloves: 'wraps', hat: 'beanie', skin: '#123456' } as Uniform);
  const record = host
    .step(1 / 30)
    .get(c.id)!
    .frame!.players.find((v) => v.id === p.id)!;
  check(
    record.avatar === code && record.uniform?.gloves === 'wraps' && !('skin' in record.uniform),
    'frame keeps avatar separate from clothing',
  );
  const spec = views.modelOf(record)!.gltf!;
  const look = characterLook(spec.url)!;
  check(
    look.emblem === 'wings' &&
      look.top === 'jacket' &&
      look.hat === 'beanie' &&
      look.gloves === 'wraps' &&
      look.skin === identity.skin &&
      spec.poses?.gait?.width === 0.21,
    'game, player, identity and posing are composable',
  );
  check(characterLook(views.modelOf({ ...record, wear: ['worn'] })!.gltf!.url)!.hat === 'none', 'one hat visible at a time');
  const form = Models.character({ face: 'skull' });
  p.api.setModel(form);
  check(views.modelOf(p.frame())!.gltf?.url === form.gltf?.url, 'a temporary form takes priority');
  p.api.setModel(null);
  p.api.setUniform(null);
  check(characterLook(views.modelOf(p.frame())!.gltf!.url)!.hat === 'brim' && p.avatar === code, 'reset returns to the default outfit');

  const fetched: string[] = [];
  const portable = new WearCatalog([], async (id) => {
    fetched.push(id);
    if (id !== 'link-game') return null;
    return {
      id,
      title: 'Link game',
      cosmetics: {
        medal: { name: 'Fastest', slot: 'title', text: 'Fastest' },
        missing: { name: 'Broken', slot: 'hat', model: { boxes: [] } },
      },
    };
  });
  check(!portable.get('link-game:medal'), 'a match can start before an unseen outfit loads');
  await portable.include(['link-game:medal', 'link-game:missing', '../:bad', 'blockyard:cap', 'retired:prize']);
  check(
    portable.get('link-game:medal')?.name === 'Fastest' && !portable.get('link-game:missing'),
    'a reward from an unlisted game follows its owner',
  );
  check(!portable.get('retired:prize') && fetched.join(',') === 'link-game,retired', 'only valid unknown games were requested, once each');
  const library = [...games, ...(await devGames())];
  let count = 0;
  for (const id of ['callofblocky', 'highnoon', 'blockfront', 'blockjam', 'blockice', 'bedwars', 'arena', 'siege-night']) {
    const g = library.find((d) => d.id === id)!;
    check(!!g && !g.player?.skin && !g.player?.model && outfits(g).length > 0, id + ' uses personal avatars');
    for (const outfit of outfits(g)) {
      const dressed = characterLook(characterUrl(avatarLook(code, outfit.uniform)))!;
      for (const key of ['hair', 'skin', 'eyes', 'face', 'build', 'curvy', 'facialHair', 'hairColor'] as const)
        check(dressed[key] === identity[key], id + ' keeps ' + key);
      count++;
    }
  }

  const generated = buildCharacter(look, true);
  check(
    generated.distant!.index.length < generated.index.length * 0.6 && !generated.distant!.motion.length,
    'distant body is simpler and bound directly to the main rig',
  );
  check(generated.motion.filter((m) => m.kind === 'digit').length === 10, 'four fingers and thumb on each hand');
  for (const top of ['tee', 'track', 'jacket'] as const) {
    for (const accent of ['#efbb54', '#19429a']) {
      const { palette } = characterVoxels({ ...PLAIN_LOOK, top, topColor: '#19429a', accent, emblem: 'heart' });
      const fabric = palette.get(top === 'jacket' ? 'under' : 'top').rgb;
      check(palette.get('thread').rgb !== fabric, `visible emblem on ${top} with accent ${accent}`);
    }
  }
  const smiling = buildCharacter({ top: 'tee', hair: 'short' }, true);
  check(smiling.motion.filter((m) => m.kind === 'brow').length === 2 && smiling.motion.some((m) => m.kind === 'eyelids'), 'face articulation');
  check(smiling.distant!.index.length * 2 < smiling.index.length && !smiling.distant!.motion.length, 'compact face and hair at a distance');
  const scene = characterScene(generated);
  const lib = new GltfLibrary({} as SharedUniforms);
  lib.adopt(spec.url, scene.gltf);
  const fig = new GltfFigure(scene.gltf, spec, 1, lib);
  const mesh = fig.root.getObjectByName('body') as THREE.SkinnedMesh;
  const near = mesh.geometry;
  const weights = near.getAttribute('skinWeight');
  check(
    weights.array instanceof Uint8Array && weights.normalized && weights.getX(0) === 1,
    'rigid weights preserve full influence in one byte',
  );
  fig.detailAt(24 * 24);
  fig.detailAt(21 * 21);
  check(mesh.geometry === distantGeometry.get(near), 'distant geometry through the transition band');
  fig.detailAt(18 * 18);
  check(mesh.geometry === near && mesh.skeleton.bones.length > 20, 'near skeleton returns');
  const arms = lib.humanoidArms(spec)!;
  const palm = arms.R.palm!;
  check(palm && lib.humanoidArms(spec)!.R.palm === palm, 'reusable first-person palm');
  const joints = palm.getAttribute('fold');
  const vertices = palm.getAttribute('position').count;
  check(joints.itemSize === 4 && joints.count === vertices && Array.from(joints.array).every(Number.isFinite), 'palm curl attributes');
  const turns = new Set(Array.from({ length: vertices }, (_, i) => joints.getZ(i)));
  turns.delete(0);
  check(turns.size === 5, 'separate curls for the four fingers and thumb');
  check(palm.index && palm.index.count / 3 < 2100 && palm.index.array.every((i) => i < vertices), 'bounded indexed palm geometry');
  for (const side of [arms.L, arms.R]) {
    const fold = side.fist[0].geometry.getAttribute('fold');
    check(
      fold && Array.from(fold.array).some((v) => v !== 0) && Array.from(fold.array).every(Number.isFinite),
      'animated fingers survive arm extraction',
    );
  }
  check(scene.gltf.animations.some((a) => a.name === 'wave') && scene.gltf.animations.some((a) => a.name === 'tip_hat'), 'shared gestures');
  fig.dispose();
  lib.dispose();
  console.log(
    '  ' +
      count +
      ' outfits · identity and layers across network frames · avatar gestures and hands · ' +
      generated.index.length / 3 +
      ' → ' +
      generated.distant!.index.length / 3 +
      ' triangles',
  );
}
