import { deepStrictEqual } from 'node:assert';
import { BONES, bakeCharacter, buildCharacter, characterBuffers, restoreCharacter } from '../../src/platform/character/build';
import { PLAIN_LOOK, STYLES, characterLook, characterUrl, uniformOver, type CharacterLook } from '../../src/platform/character/look';
import { characterScene } from '../../src/platform/client/character';
import { GltfLibrary } from '../../src/platform/client/gltf';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { check } from './_harness';

/**
 * The platform's characters: every style of every part builds a figure on the rig inside the
 * fighters' budgets (triangles, height, every bone dressed), quickly; a look's model address
 * round-trips.
 */
export default function characters() {
  const looks: CharacterLook[] = [{}];
  for (const [field, options] of Object.entries(STYLES)) for (const v of options) looks.push({ [field]: v });
  for (const build of STYLES.build) looks.push({ build, curvy: true, top: 'suit', bottom: 'skirt', hair: 'long', face: 'lipstick' });
  looks.push({ ragged: true, face: 'glow', eyes: '#ff3020', skin: '#7a9a5a' });
  looks.push({ hatHair: true, hair: 'afro' }, { hatHair: true, hair: 'pomp' });
  looks.push(
    { top: 'tank', outerwear: 'jersey', jerseyNumber: '07', bottom: 'shorts', build: 'slim', curvy: true, gloves: 'wraps' },
    { top: 'sweater', outerwear: 'jersey', jerseyNumber: '88', hat: 'hockey', bottom: 'shorts', build: 'heavy', gloves: 'padded' },
  );
  deepStrictEqual(uniformOver({ jerseyNumber: '07' }, { jerseyNumber: '' }), { jerseyNumber: '' });
  for (const jerseyNumber of ['-1', '7a', '000', ' 1', 91 as never]) {
    deepStrictEqual(uniformOver({ jerseyNumber }), {});
    check(characterUrl({ jerseyNumber }) === characterUrl({}), 'reject invalid jersey numbers');
    if (typeof jerseyNumber === 'string') check(!characterLook('character:jerseyNumber=' + jerseyNumber)?.jerseyNumber, 'ignore invalid number in address');
  }
  let worst = 0;
  let most = 0;
  const t0 = performance.now();
  for (const look of looks) {
    const t = performance.now();
    const m = buildCharacter(look);
    worst = Math.max(worst, performance.now() - t);
    const tris = m.index.length / 3;
    most = Math.max(most, tris);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1; i < m.position.length; i += 3) (lo = Math.min(lo, m.position[i])), (hi = Math.max(hi, m.position[i]));
    const bones = new Set(m.bone);
    const what = JSON.stringify(look);
    check(tris > 2000 && tris <= 25000, `${what}: ${tris} triangles`);
    check(m.position.every(Number.isFinite) && m.normal.every(Number.isFinite), `${what}: all positions and normals finite`);
    check(Math.abs(lo) < 1e-6 && hi > 1.7 && hi < 2.3, `${what}: ${lo.toFixed(2)}..${hi.toFixed(2)} m tall`);
    check(bones.size === BONES.length, `${what}: every bone has a part (${bones.size} of ${BONES.length})`);
    check(m.atlas.width <= 256 && m.atlas.height <= 256 && m.atlas.albedo.length === m.atlas.width * m.atlas.height * 4, `${what}: its atlas`);
    check(m.joints.head[1] > 1.3 && m.joints.gripR[1] < m.joints.handR[1], `${what}: its joints`);
    if (look.gloves) {
      // The first-person split must preserve each side's actual geometry and
      // finger pivots, even for a character built without a distant model.
      const lib = new GltfLibrary({} as SharedUniforms);
      const url = characterUrl(look);
      lib.adopt(url, characterScene(m).gltf);
      const arms = lib.humanoidArms(url)!;
      for (const side of ['R', 'L'] as const) {
        const name = `hand${side}` as const;
        const hand = arms[side].fist;
        const g = hand[0].geometry;
        const indices = g.index!.array;
        const source = m.index.filter((v) => m.bone[v] === BONES.indexOf(name));
        const pos = g.getAttribute('position');
        check(hand.length === 1 && indices.length < 1500 * 3 && indices.length > pos.count, name + ' is one small indexed mesh');
        check(indices.length === source.length && indices.every((v, i) => {
          const s = source[i] * 3;
          return Math.abs(pos.getX(v) + m.joints[name][0] - m.position[s]) < 1e-6 &&
            Math.abs(pos.getY(v) + m.joints[name][1] - m.position[s + 1]) < 1e-6 &&
            Math.abs(pos.getZ(v) + m.joints[name][2] - m.position[s + 2]) < 1e-6;
        }), name + ' matches the shared character down to each corner');
        const fold = g.getAttribute('fold');
        const bends = new Set(Array.from({ length: pos.count }, (_, i) => fold.getZ(i)));
        bends.delete(0);
        check(bends.size === 5 && fold.count === pos.count, name + ' has five independent digits');
      }
      lib.dispose();
    }
  }
  const each = (performance.now() - t0) / looks.length;
  check(each < 150, `${looks.length} characters built in ${each.toFixed(1)} ms each`);
  const look: CharacterLook = { build: 'heavy', hair: 'afro', hairColor: '#E0709E', top: 'aloha', accent: '#ff5c8a' };
  const url = characterUrl(look);
  const back = characterLook(url)!;
  for (const gloves of ['bare', 'leather'] as const) {
    const dressed = { ...look, gloves };
    const mesh = bakeCharacter(dressed);
    const cached = structuredClone(mesh);
    const received = structuredClone(mesh, { transfer: characterBuffers(mesh) });
    check(mesh.position.byteLength === 0 && mesh.distant?.position.byteLength === 0 && !mesh.atlas.albedo.byteLength, 'transfers both detail levels and their textures');
    deepStrictEqual(cached, received);
    const { palm, ...body } = restoreCharacter(received);
    const avatar = characterScene({ ...body, palm });
    const sphere = avatar.mesh.boundingSphere;
    const copy = avatar.mesh.clone();
    check(!!sphere && !!copy.boundingSphere && sphere !== copy.boundingSphere && sphere.equals(copy.boundingSphere),
      'a fresh avatar clone carries its own animation bounds');
    for (const geometry of [body, body.distant!]) {
      const v = avatar.root.position.clone();
      check(geometry.position.every((_, i) => i % 3 !== 0 || sphere!.containsPoint(v.fromArray(geometry.position, i))),
        'rest positions at both detail levels are inside the animation bounds');
    }
    const { palm: original, ...expected } = buildCharacter(dressed, true);
    deepStrictEqual(body, expected);
    for (const pose of [undefined, 'block', 'stem', 'support', 'tray'] as const) deepStrictEqual(palm(pose), original(pose));
  }
  check(url.startsWith('character:') && back.build === 'heavy' && back.hair === 'afro' && back.hairColor === '#e0709e' && back.top === 'aloha' && back.bottom === PLAIN_LOOK.bottom, `a look's address round-trips: ${url}`);
  check(characterUrl({}) === 'character:' && characterUrl({ hair: 'nonsense' as 'bald', skin: 'red' }) === 'character:', 'the plain look, and nonsense left out');
  check(characterLook('/models/x.glb') === null, "a file's address isn't a character's");
  console.log(`  characters: ${looks.length} looks, at most ${most} triangles, ${each.toFixed(1)} ms each (slowest ${worst.toFixed(1)} ms)`);
}
