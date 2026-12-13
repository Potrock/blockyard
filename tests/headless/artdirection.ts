import type { WorldLighting } from '@platform';
import { finishes } from '../../src/platform/api/materials';
import { artDirection, type ArtFinish, type Surface, type Motif } from '@platform/art';
import { shared as islands } from '../../src/games/sunwake/shared';
import { shared as harbor } from '../../src/games/obby/shared';
import { Environment } from '../../src/platform/render/environment';
import { check } from './_harness';

const surfaces: Surface[] = ['paver', 'timber', 'enamel', 'lamp', 'canvas', 'leaves', 'gem'];
const motifs: Motif[] = ['heart', 'wings', 'flower', 'star'];

function environment(time: number, profile?: WorldLighting) {
  const env = new Environment(profile);
  env.time = time;
  env.paused = true;
  env.update(0);
  return env;
}

/** The same materials, markings and light grades work across every scene finish. */
export default function artDirectionTest() {
  for (const name of Object.keys(finishes) as ArtFinish[]) {
    const art = artDirection(name);
    const theme = art.theme();
    check(theme.colors?.accent === art.colors.accent && art.bursts.collect.color === art.colors.accent, name + ' coordinates HUD and particles');
    for (const burst of Object.values(art.bursts)) check(burst.count <= 24 && burst.life < 1, name + ' short particle burst');
    const distinct = new Set<string>();
    for (const kind of surfaces) {
      const tile = art.tile(kind);
      check(tile === art.tile(kind, 'base'), name + ' repeats share one texture layer');
      const pixels = Array.from({ length: 256 }, (_, i) => tile.paint(i % 16, i >> 4));
      check(pixels.every((c) => /^#[0-9a-f]{6}$/i.test(c)) && new Set(pixels).size > 1, name + ' opaque shaded ' + kind);
      check(pixels.every((c, i) => c === tile.paint(i % 16, i >> 4)), name + ' repeatable paint');
      distinct.add(pixels.join(''));
    }
    check(distinct.size === surfaces.length, name + ' distinct materials');
    for (const motif of motifs) {
      const { blueprint, pivot } = art.badge(motif, { face: 'badge_face', center: 'badge_center' });
      const tile = art.tile('enamel', 'trim', motif);
      check(pivot.x === blueprint.size.x / 2 && pivot.y === blueprint.size.y / 2 && pivot.z === 0, 'badge back centre');
      // Faces of the relief are an exact match to the painted emblem. Tile y grows down.
      let painted = 0;
      blueprint.forEach((x, y, z, block) => {
        if (z !== 1) return;
        const middle = blueprint.get(x, y, 2) === 'badge_center';
        const color = middle ? art.colors.metal : art.colors.light;
        check(block === 'badge_face' && tile.paint(x + 2, 12 - y) === color, motif + ' relief matches the enamel');
        painted++;
      });
      check(painted > 10 && painted < 80, motif + ' relief has a silhouette');
    }
  }

  const custom = artDirection('Coast', { accent: '#ddffaa' });
  const themed = custom.theme({ display: 'Fancy', colors: { paper: '#004444' }, css: '.stat { padding: 5px }' });
  check(themed.display === 'Fancy' && themed.colors?.paper === '#004444' && themed.colors.accent === '#ddffaa', 'explicit game styles win');
  check(themed.css?.endsWith('.stat { padding: 5px }') && artDirection('Coast').colors.accent !== '#ddffaa', 'overrides are local to one game');
  let rejected = 0;
  for (const bad of [
    () => artDirection('missing' as ArtFinish),
    () => artDirection('Garden', { ink: 'malformed' }),
    () => custom.tile('typo' as Surface),
    () => custom.badge('typo' as Motif),
  ]) {
    try { bad(); } catch { rejected++; }
  }
  check(rejected === 4, 'typos surface immediately in creator tools');

  const noon = environment(0.5);
  const plain = environment(0.5, { sunlight: '#ffffff', skylight: 'invalid', haze: NaN });
  check(noon.lightColor.equals(plain.lightColor) && noon.ambientSky.equals(plain.ambientSky) && noon.hazeDensity === plain.hazeDensity, 'neutral and invalid tints preserve daylight');
  const bay = environment(0.5, { water: '#0080ff', shallows: '#00ff00' });
  check(bay.deepWater.x === 0 && Math.abs(bay.deepWater.y - 0.216) < 0.001 && bay.deepWater.z === 1, 'water in linear colour');
  check(bay.shallows.y === 1 && bay.shallows.w === 1 && bay.waterFog.x === 0, 'clear reef shallows and matching underwater fog');
  const muddy = environment(0, { water: 'invalid', shallows: 'invalid' });
  check(muddy.deepWater.equals(noon.deepWater) && muddy.shallows.w === 0, 'opt-in water styles preserve defaults');
  const clear = environment(0.5, { haze: -1, cloudCover: 0 });
  check(clear.hazeDensity === 0 && clear.cloud.x < 0, 'clear skies turn off cloud sampling');
  const dense = environment(0.5, { haze: 50, cloudCover: 20 });
  check(dense.hazeDensity === noon.hazeDensity * 3 && dense.cloud.x === 1, 'bounded weather');
  for (const game of [islands, harbor]) {
    const style = game.world!.lighting!;
    const day = environment(0.5, style);
    check(!day.lightColor.equals(noon.lightColor) && !day.ambientSky.equals(noon.ambientSky), game.id + ' grades sunlight and shadow');
    const before = day.ambientSky.clone();
    day.update(2);
    check(day.ambientSky.equals(before) && day.cloud.x === style.cloudCover, game.id + ' no accumulated tint');
    const night = environment(0, style);
    const moon = environment(0);
    check(moon.lightColor.equals(night.lightColor) && moon.ambientSky.distanceTo(night.ambientSky) < 1e-10, game.id + ' retains moonlight');
  }
  console.log('  every finish · seven materials · four badges · game overrides · day, night and bounded weather');
}
