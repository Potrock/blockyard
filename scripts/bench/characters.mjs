import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { modules, number, percentile, save } from './local.mjs';

const { values } = parseArgs({ options: { json: { type: 'string' }, rounds: { type: 'string', default: '4' } } });
const rounds = number(values.rounds, 1, 100, 'rounds');
const vite = await modules();
try {
  const { STYLES } = await vite.ssrLoadModule('/src/platform/character/look.ts');
  const { bakeCharacter, characterBuffers, restoreCharacter } = await vite.ssrLoadModule('/src/platform/character/build.ts');
  const looks = [
    {},
    ...Object.entries(STYLES).flatMap(([field, options]) => options.map(option => ({ [field]: option }))),
    ...STYLES.build.map(build => ({ build, curvy: true, top: 'suit', bottom: 'skirt', hair: 'long', face: 'lipstick' })),
    { gloves: 'leather', face: 'glow', ragged: true, neckwear: 'scarf' },
    { build: 'heavy', hair: 'afro', top: 'aloha', emblem: 'heart' },
    { hatHair: true, hair: 'pomp' },
  ];
  // Fingerprint before timing. An intentional art change may change the hashes.
  const fingerprints = looks.map(look => {
    const m = bakeCharacter(look);
    const hash = createHash('sha256');
    for (const buffer of characterBuffers(m)) hash.update(new Uint8Array(buffer));
    hash.update(JSON.stringify([m.joints, m.grips, m.motion, m.distant.motion, m.wear, [...m.swatch]]));
    const { palm } = restoreCharacter(m);
    for (const pose of [undefined, 'block', 'stem', 'support']) hash.update(JSON.stringify(palm(pose)));
    return { look, sha256: hash.digest('hex') };
  });
  const ms = [];
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    for (const look of looks) bakeCharacter(look);
    ms.push(+((performance.now() - start) / looks.length).toFixed(3));
  }
  console.log(`${looks.length} appearances × ${rounds} rounds, ${percentile(ms, 0.5)} ms per appearance (median of round means)`);
  save(values.json, { fingerprints, ms });
} finally {
  await vite.close();
}
