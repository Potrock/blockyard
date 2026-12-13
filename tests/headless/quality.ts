import { AutoQuality, canvasRatio, detailScale } from '../../src/platform/quality';
import { preferPerformance, restoreSettings, terrainWorkers, toRenderSettings, type Settings } from '../../src/platform/settings';
import { Particles } from '../../src/platform/render/particles';
import { check } from './_harness';

const MAX: Settings = { performanceMode: false, renderDistance: 12, shadows: 'ultra', msaa: true, bloom: true, godrays: true, ssr: true, clouds: true, renderScale: 1, fov: 75, sensitivity: 1, stickSensitivity: 1, invertY: false,
  touchSensitivity: 1, vibration: true, aimAssist: true, viewBobbing: true, dayMinutes: 20, occlusion: true, autoQuality: true, keys: {}, volume: 1, music: 0.7 };

/** Play `seconds` of frames, each lasting what `ms(level)` says; returns the levels it went through. */
function run(q: AutoQuality, seconds: number, ms: (level: number) => number): number[] {
  const levels = [q.level];
  for (let t = 0; t < seconds; ) {
    const f = ms(q.level);
    t += f / 1000;
    if (q.frame(f)) levels.push(q.level);
  }
  return levels;
}

/**
 * Auto quality: down a notch at a time while frames are slow (two when far too slow), up again
 * when there's room (waiting longer after a try that was too much), and notches that buy nothing
 * are undone (a browser capped at 30 fps isn't the graphics' fault). The player's settings are
 * the most it shows; at the bottom a retina screen is drawn at one pixel per point.
 */
export default function quality() {
  check(detailScale(1080,75,false)===1 && detailScale(720,75,true)===.4,'authored and performance detail distances');
  check(detailScale(312,75,true)<.3 && detailScale(312,35,true)>.4,'lower resolution reduces detail distance and zoom restores detail');
  check(detailScale(0,180,true)>0&&detailScale(2160,1,false)<=1.55,'bounded during a resize or camera cut');
  const old = restoreSettings({ ...MAX,performanceMode:true },{ shadows:true,autoQuality:false,volume:.33,renderScale:9,fov:null,renderDistance:0 });
  check(toRenderSettings(old).shadowRes === 4096 && !old.performanceMode && old.volume === .33 && old.fov === 75 &&
    old.renderScale === 1 && old.renderDistance === 4, 'salvage valid settings without crashing on an older shadow preference');
  for (const shadows of [null,'constructor','invalid',{},[]]) {
    const saved = restoreSettings(MAX,{ shadows,msaa:'no',renderScale:NaN,volume:Infinity });
    check(toRenderSettings(saved).shadowRes === 4096 && saved.msaa && saved.renderScale === 1 && saved.volume === 1,'ignore malformed preferences');
  }
  check(toRenderSettings(restoreSettings(MAX,{shadows:false})).shadowRes === 0,'legacy disabled shadows stay disabled');
  check(preferPerformance(4, 8, false) && preferPerformance(8, 4, false) && preferPerformance(6, undefined, true), 'modest and handheld device hints');
  check(!preferPerformance(8, 8, false) && !preferPerformance(undefined, undefined, false), 'desktop and unknown hints keep full controls');
  check(terrainWorkers(2, false, true) === 1 && terrainWorkers(8, true, true) === 2 && terrainWorkers(12, false, false) === 8, 'bounded terrain workers');
  check(!toRenderSettings({...MAX,webgpu:true,performanceMode:true}).webgpu && toRenderSettings({...MAX,webgpu:true}).webgpu, 'performance mode stays on the lightweight WebGL path');
  const light = new AutoQuality();
  const modest = { ...MAX, performanceMode: true };
  const first = light.apply(modest, 2);
  const dpr = canvasRatio(first, 3840, 2160);
  check(dpr * dpr * 3840 * 2160 <= 819201 && first.dpr === 1 && first.settings.renderScale === 0.8, '3D pixel budget at 4K');
  check(canvasRatio(first, 800, 600) === 0.8 && toRenderSettings(first.settings).renderScale === 1, 'resolution reduction applied exactly once');
  check(!first.settings.msaa && !first.settings.bloom && !first.settings.ssr && !first.settings.godrays &&
    !first.settings.clouds && first.settings.shadows === 'off' && modest.shadows === 'ultra', 'performance mode leaves preferences intact');
  light.frame(450);
  light.frame(16);
  check(light.level === 0, 'single hitches ignored');
  for (let i = 0; i < 4; i++) light.frame(350);
  light.frame(15_000);
  light.frame(350);
  check(light.level === 0, 'time away breaks a run of severe hitches');
  for (let i = 0; i < 4; i++) light.frame(350);
  check(light.apply(modest, 2).settings.renderScale < 0.8, 'persistent extreme slowness gets help');
  light.enabled = false;
  check(light.apply(modest, 2).settings.renderScale === 0.8 && light.apply(MAX, 2).settings.shadows === 'ultra', 'performance mode works independently of automatic quality');

  // Low starting settings can leave several consecutive options already off.
  // The first slow window must still reduce the load and the first recovery
  // window must restore the chosen cap. Mirror the runtime's reapply on change.
  for (const [performanceMode, scale, reduced] of [[true, 0.7, 0.6], [true, 0.5, 0.4], [false, 0.7, 0.6]] as const) {
    const settings = { ...MAX, performanceMode, renderScale: scale, shadows: 'off' as const, msaa: false,
      godrays: false, ssr: false, bloom: false, clouds: false };
    const auto = new AutoQuality();
    let rendered = auto.apply(settings, 1);
    for (let i = 0; i < 150; i++) if (auto.frame(32)) rendered = auto.apply(settings, 1);
    check(rendered.settings.renderScale === reduced, `first adjustment skips disabled options at ${scale}`);
    const saved = auto.level;
    const restored = new AutoQuality();
    restored.reset(saved);
    check(restored.apply(settings, 1).settings.renderScale === reduced && restored.level === saved, 'saved level restores the exact picture');
    for (let i = 0; i < 1000; i++) if (auto.frame(16)) rendered = auto.apply(settings, 1);
    check(rendered.settings.renderScale === scale && auto.level === 0, 'recovery skips redundant settings too');
    const capped = run(auto, 45, () => 33.4);
    check(auto.level === 0 && capped.includes(saved), 'a capped browser undoes the real changes and keeps the selected quality');
  }
  const minimum = new AutoQuality();
  minimum.apply({ ...modest, renderScale: 0.4 }, 1);
  check(run(minimum, 60, () => 160).length === 1, 'no repeated adjustments when already at the performance floor');

  const particles = new Particles(() => false);
  const geom = particles.points.geometry;
  particles.update(0.016);
  check(!particles.points.visible && Number(geom.drawRange.count) === 0, 'no draw for an idle emitter');
  particles.burstColor(0, 0, 0, [1, 0, 0], { count: 9, life: 0.01 });
  particles.burstColor(0, 0, 0, [0, 1, 0], { count: 3, life: 1, glow: 2 });
  particles.update(0.05);
  check(Number(geom.drawRange.count) === 3 && geom.attributes.color.getY(0) > 0 && geom.attributes.glow.getX(1) === 2, 'live particles compact with their colors and light');
  particles.burstColor(300, 0, 0, [0, 0, 1], { count: 1 });
  particles.update(0.01);
  check(Number(geom.drawRange.count) === 1 && particles.points.position.x === 300, 'rebasing clears stale points');
  particles.update(2);
  check(!particles.points.visible && Number(geom.drawRange.count) === 0, 'last particle retires');

  // A slow graphics chip: 50 ms a frame (20 fps) at full settings, each notch 15% cheaper. It settles
  // where frames make about 45 fps or better, and stays there.
  const gpu = new AutoQuality();
  gpu.reset();
  const cost = (l: number) => 50 * 0.85 ** l;
  const went = run(gpu, 60, cost);
  check(cost(gpu.level) <= 22 && cost(gpu.level - 1) > 17.5, `a slow chip settles where it keeps up: level ${gpu.level} (${cost(gpu.level).toFixed(1)} ms), via ${went.join(' → ')}`);
  check(went[1] === 2, `far too slow at first: two notches at once (${went[1]})`);
  const settled = gpu.level;
  run(gpu, 120, cost);
  check(gpu.level >= settled - 1 && gpu.level <= settled + 1, `and stays about there (${gpu.level})`);

  // What the notches do: never above the player's own settings; everything off and one pixel per point at the bottom.
  const top = gpu.apply(MAX, 2);
  gpu.reset(AutoQuality.notches);
  const bottom = gpu.apply(MAX, 2);
  check(bottom.dpr === 1 && !bottom.settings.msaa && !bottom.settings.bloom && !bottom.settings.ssr && !bottom.settings.godrays && bottom.settings.shadows === 'off' && bottom.settings.renderScale <= 0.6, `the bottom notch: ${JSON.stringify({ ...bottom.settings, dpr: bottom.dpr })}`);
  gpu.reset();
  check(JSON.stringify(gpu.apply(MAX, 2)) === JSON.stringify({ settings: MAX, dpr: 2 }) && top.settings.renderScale <= 1, 'at the top it is the player’s settings');
  const low = { ...MAX, msaa: false, renderScale: 0.5, shadows: 'low' as const };
  gpu.reset(3);
  const lowLook = gpu.apply(low, 1);
  check(lowLook.settings.renderScale === 0.5 && lowLook.settings.shadows === 'low', 'notches never raise what the player set lower');
  gpu.enabled = false;
  check(JSON.stringify(gpu.apply(MAX, 2).settings) === JSON.stringify(MAX), 'switched off: the settings as they are');

  // A browser capped at 30 fps: the frame time doesn't move whatever the level. It tries a few
  // notches, sees they bought nothing, puts them back and leaves the picture alone.
  const capped = new AutoQuality();
  capped.reset();
  const cappedWent = run(capped, 90, () => 33.4);
  check(capped.level === 0 && Math.max(...cappedWent) > 0, `capped at 30: tried ${Math.max(...cappedWent)} notches, back to ${capped.level} (${cappedWent.join(' → ')})`);

  // Graphics drawn in software: over a second a frame at full settings (every frame "a hitch"), a
  // tenth of that at the bottom. It goes all the way down rather than sitting at the top for good.
  const crawl = new AutoQuality();
  crawl.reset();
  const crawlWent = run(crawl, 120, (l) => 1200 * 0.8 ** l);
  check(crawl.level === AutoQuality.notches, `a frame a second: down to the bottom notch (${crawlWent.join(' → ')})`);
  // One long frame among good ones is still only a hitch.
  const hitchy = new AutoQuality();
  hitchy.reset();
  let n = 0;
  run(hitchy, 60, () => (++n % 40 === 0 ? 400 : 12));
  check(hitchy.level === 0, `a hitch now and then changes nothing (level ${hitchy.level})`);

  // A machine with room to spare starting low (last time's level, or a heavy scene that passed):
  // it climbs back to the player's settings.
  const room = new AutoQuality();
  room.reset(6);
  run(room, 120, () => 12);
  check(room.level === 0, `room to spare: back up to the top (${room.level})`);

  // A try up that's too much goes back down, and the next try waits longer.
  const edge = new AutoQuality();
  edge.reset(4);
  const edgeWent = run(edge, 300, (l) => (l >= 4 ? 16 : 26));
  const ups = edgeWent.filter((l, i) => i > 0 && l < edgeWent[i - 1]).length;
  check(edge.level === 4 && ups >= 2 && ups <= 6, `on the edge: ${ups} tries up in five minutes, back at ${edge.level}`);
  console.log(`  settles at ${settled} on a slow chip · capped browser left alone · climbs back with room · ${ups} tries up in 5 min on the edge`);
}
