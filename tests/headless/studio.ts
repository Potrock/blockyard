import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame } from '../../src/platform/package/build';
import { unzipGame } from '../../src/platform/package/zip';
import { Headless } from '../../src/platform/host/headless';
import { loadPackaged, smokeTest } from '../../src/platform/host/packaged';
import {
  archive,
  codingBrief,
  readArchive,
  describe,
  files,
  layout,
  lanternSquare,
  projectFiles,
  projectFromFiles,
  restore,
  rewardFor,
  sources,
  starter,
  templates,
  type Template,
  valid,
} from '../../src/platform/studio/project';
import { assetModel, library, readScene } from '../../src/platform/api/scene';
import { changeIslands, islandPlan, islandSettings } from '../../src/platform/studio/isles';
import { Dynamics } from '../../src/platform/sim/physics';
import { check } from './_harness';

export default async function studio() {
  for (const template of Object.keys(templates) as Template[]) {
    const settings = projectFiles(starter(template))['blockyard.studio.json'];
    const again = projectFromFiles(settings,()=>undefined);
    check(again && settings===projectFiles(again)['blockyard.studio.json'], 'no changes from reopening '+template);
  }
  const dir = mkdtempSync(join(tmpdir(), 'blockyard-workshop-'));
  const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
  try {
    const physics = new Dynamics();
    const size = { x: 1, y: 1, z: 1 };
    const anchor = physics.body({ position: { x: 0, y: 0, z: 0 }, size: { x: 12, y: 1, z: 12 } });
    const cube = physics.body({ position: { x: 0, y: 3, z: 0 }, size, mass: 2 });
    for (let i = 0; i < 120; i++) physics.step(1 / 60);
    check(Math.abs(cube.position.y - 1) < 0.03, 'box rests on static ground');
    cube.impulse({ x: 4, y: 5, z: 0 });
    physics.step(1 / 30);
    check(cube.position.y > 1 && cube.position.x > 0, 'impulse moves the sleeping box');
    cube.move({ x: 0, y: 4, z: 0 });
    const links = physics.rope(anchor, cube, 4);
    check(links.length === 3, 'rope has intermediate bodies');
    for (const link of links) link.remove();
    const axle = physics.wheel(anchor, cube, { x: 0, y: 4, z: 0 });
    axle.motor(6);
    for (let i = 0; i < 60; i++) physics.step(1 / 60);
    check(Math.abs(cube.position.y - 4) < 0.1, 'powered hinge holds axle');
    axle.remove();
    cube.remove();
    check(library.length === 2376 && new Set(library).size === library.length, 'asset keys are unique');
    for (const key of library) {
      const { w, h, d, pieces } = assetModel(key);
      const cells = new Set<number>();
      for (const [x, y, z, a, b, c] of pieces)
        for (let i = x; i < x + a; i++)
          for (let j = y; j < y + b; j++)
            for (let k = z; k < z + c; k++) {
              const offset = (j * d + k) * w + i;
              check(!cells.has(offset), 'no overlapping geometry for ' + key);
              cells.add(offset);
            }
      check(w * h * d > 0 && pieces.every((p) => p[3] > 0 && p[4] > 0 && p[5] > 0), 'valid geometry for ' + key);
    }
    const demo = lanternSquare();
    const path = unzipGame(await archive(demo), join(dir, 'demo'));
    const built = await buildGame(path, { out: join(dir, 'showcase') });
    const square = new Headless(await loadPackaged(built.dir, 'http://localhost', { fresh: true }), { wasm, wire: true });
    square.start();
    square.run(0.4);
    const objects = () => square.sim.props.frame();
    const gate = objects()[2].p[1];
    const crate = objects()[0].p[2];
    check(square.ctx.entities.all('scene-welcome').length === 1, 'guide uses the common avatar rig');
    for (let i = 0; i < 43; i++) square.step(1 / 30, { down: ['KeyW'], yaw: 0 });
    square.run(1.8);
    check(objects()[0].p[2] < crate - 1.5 && Math.abs(objects()[0].p[2] + 5) < 0.8, 'walking pushes the crate and it settles on the plate');
    check(square.me.api.position.z > -4 && objects()[2].p[1] > gate + 2, 'crate alone keeps the gate raised');
    square.ctx.restart();
    square.run(0.3);
    check(objects()[2].p[1] === gate && square.ctx.entities.all('scene-welcome').length === 1, 'round resets physics and characters');
    square.host.dispose();
    const track = starter('hunt');
    track.scene = readScene([
      { id: 'car', asset: 'Rover Classic Festival', x: 0.5, y: 70, z: -1.6, yaw: 0, scale: 1, components: [{ type: 'Remote', value: 4 }] },
    ]);
    const trackBuild = await buildGame(unzipGame(await archive(track), join(dir, 'track')), { out: join(dir, 'test-drive') });
    const driving = new Headless(await loadPackaged(trackBuild.dir, 'http://localhost', { fresh: true }), { wasm, wire: true });
    driving.start();
    driving.run(0.5);
    const car = () => driving.sim.props.frame()[0].p;
    driving.step(1 / 30, { pressed: ['KeyE'] });
    for (let i = 0; i < 32; i++) driving.step(1 / 30, { down: ['KeyW'] });
    check(driving.me.api.frozen && car()[2] < -3, 'remote rover drives forward ' + car().join(','));
    for (let i = 0; i < 20; i++) driving.step(1 / 30, { down: ['KeyD', 'KeyW'] });
    check(driving.sim.props.frame()[0].q[1] < -0.4, 'right-hand change in heading');
    for (let i = 0; i < 15; i++) driving.step(1 / 30, { down: ['KeyW'] });
    check(car()[0] > 1.5, 'rover moves in the new direction ' + car().join(','));
    driving.step(1 / 30, { pressed: ['KeyE'] });
    driving.run(0.2);
    check(!driving.me.api.frozen, 'pilot releases remote');
    driving.host.dispose();
    const remix = describe(starter('hunt'), 'A rover relay with 6 pads');
    const fixed = describe(starter('sprint'), 'A midnight treasure hunt with 10 hearts called Night Watch', 'sprint');
    check(fixed?.template==='sprint' && fixed.count===10 && fixed.theme==='midnight' && fixed.title==='Night Watch', 'an explicit starter keeps the other requested settings');
    check(
      remix?.template === 'rover' && remix.count === 6 && remix.scene[0].components[0].type === 'Remote',
      'idea creates a playable rover course',
    );
    const first = starter();
    const cover = readFileSync('public/og.jpg');
    const credit = JSON.stringify({ original: { game:'skies',title:'Skies',creator:'Ink' } });
    const withArt = { ...first,cover:cover.toString('base64'),credits:{'blockyard.credit.json':credit} };
    const poster = await archive(withArt);
    const imported = await readArchive(poster);
    check(imported.cover === withArt.cover && imported.credits?.['blockyard.credit.json'] === credit,
      'the cover and portable credit survive export and reimport');
    const build = await buildGame(unzipGame(poster,join(dir,'poster')),{out:join(dir,'test-poster')});
    check(build.manifest.cover && build.manifest.assets.includes(build.manifest.cover) &&
      readFileSync(join(build.dir,'..','assets',build.manifest.cover)).equals(cover), 'served cover has a content-addressed URL');
    check(build.manifest.starter === '/studio/templates/jumps.webp','template backup cover in manifest');
    const second = describe(
      first,
      'a sunset treasure hunt with 12 hearts, a blue jacket and red gloves with a crown reward called Hot Rocks',
    )!;
    check(
      second.template === 'hunt' &&
        second.title === 'Hot Rocks' &&
        second.id === 'hot-rocks' &&
        second.theme === 'canyon' &&
        second.count === 12,
      'a description yields editable settings',
    );
    check(
      second.uniform.gloves === 'padded' && second.uniform.top === 'jacket' && first.template === 'jumps',
      'a description changes clothing without mutating the original',
    );
    check(
      second.reward === 'crown' && rewardFor(second).slot === 'hat' && rewardFor(first).slot === 'title',
      'awards are wearable across games',
    );
    const remixed = describe(second, 'a gate race')!;
    check(remixed.title === second.title && remixed.uniform.top === 'jacket', 'changing modes keeps custom names and clothing');
    check(describe(first, 'anything') === null && !valid({ ...first, id: 'oops!' }), 'invalid inputs');
    second.edits['server.ts'] = sources(second)['server.ts'] + '// my edits\n';
    check(sources(restore(JSON.parse(JSON.stringify(second)))!)['server.ts'].endsWith('// my edits\n'), 'manual edits survive saving');
    const { zipSync, strToU8 } = await import('fflate');
    for (const zip of [new Uint8Array([1, 2]), zipSync({ 'unexpected.ts': strToU8('extra') })]) {
      const result = await readArchive(zip).then(
        () => false,
        () => true,
      );
      check(result, 'reject partial or unsupported imports');
    }
    for (const kind of Object.keys(templates) as Template[]) {
      const p = kind === 'hunt' ? second : starter(kind);
      if (kind === 'world') {
        const idea=describe(starter(),'A flat creative sandbox with flight and persistent building. Seed 73.');
        check(idea?.template==='world'&&idea.landscape?.preset==='flat'&&idea.landscape.seed===73&&
          idea.landscape.build&&idea.landscape.fly&&idea.landscape.persist,'open world idea');
        p.landscape={...p.landscape!,build:true,changes:[[-3,-3,7,72,'timber',0]]};
        p.scene=readScene([{id:'car',asset:'Rover Classic Festival',x:.5,y:70,z:-1.2,yaw:0,scale:1,components:[{type:'Remote',value:4}]}]);
      }
      if (kind === 'isles') {
        const idea = describe(starter(), 'A multiplayer pirate adventure with 3 islands and treasure. Seed 5321, no hunger.');
        check(idea?.template === 'isles' && idea.count === 3 && idea.islands?.seed === 5321 && idea.islands.endurance === 0, 'island idea');
        p.count = 3;
        p.islands = islandSettings({ ...idea.islands, guide: 'Dot', stops: [{ kind: 'temple', name: 'Golden Gate' }], challenges: false });
        p.scene = readScene([{ id: 'port', asset: 'Guide Classic Coast', x: -1, y: 65, z: 1.5, scale: 1, yaw: 0, components: [{ type: 'Greet', value: 5 }] }]);
      }
      if (kind === 'isles') {
        const isle = islandPlan(p).islands[3];
        const built = { ...p, scene: [...p.scene, { ...p.scene[0], id: 'hiya', x: isle.x + 1, z: isle.z + 4 }] };
        const changed = changeIslands(built, { seed: 11, moveObjects: true });
        const dest = islandPlan(changed).islands[3];
        check(changed.scene[0] === p.scene[0] && changed.scene[1].x === dest.x + 1 && changed.scene[1].z === dest.z + 4, 'move a custom object with its island');
        let refused = false;
        try { changeIslands(built, { count: 2, moveObjects: true }); } catch { refused = true; }
        check(refused && built.count === 3, 'refuse to drop an occupied island while moving objects');
        check(changeIslands(built, { seed: 3 }).scene[1].x === isle.x + 1, 'retain fixed positions when moving objects is disabled');
      }
      if (kind === 'sprint') {
        p.reward = 'pack';
        p.scene = readScene([
          { id: 'host', asset: 'Guide Classic Coast', x: -1, y: 70, z: 1.5, scale: 1, yaw: 0, components: [{ type: 'Greet', value: 4 }] },
          {
            id: 'box',
            asset: 'Crate Classic Orchard',
            x: 2.5,
            y: 73,
            z: 1.5,
            scale: 1,
            yaw: 15,
            components: [{ type: 'Pushable', value: 2 }],
          },
          {
            id: 'lift',
            asset: 'Platform Low Coast',
            x: -3,
            y: 70,
            z: 1.5,
            scale: 0.5,
            yaw: 0,
            components: [
              { type: 'Lift', value: 2 },
              { type: 'Spin', value: 20 },
            ],
          },
        ]);
        p.alternatives.push({ name: 'Moon runner', uniform: { gloves: 'wraps', hat: 'beanie' } }, { name: 'As you are', uniform: {} });
      }
      if (kind==='world') {
        const area=layout(p);
        check(!area.points.length&&'landscape' in area&&area.landscape?.ground.heights.length===97*97,'open canvas has ground and no fixed objectives');
      } else for (let count = 4; count <= 16; count++) {
        const { boxes, points } = layout({ ...p, count });
        check(points.length === count && new Set(points.map(String)).size === count, 'one distinct marker per objective');
        for (const [x, z] of points) {
          const above = boxes.some(([a, y, b, w, h, d]) => y < 72 && y + h > 70 && x >= a && x < a + w && z >= b && z < b + d);
          check(!above, 'clear marker ' + [kind, x, z].join(' '));
        }
      }
      const zip = await archive(p);
      const copy = await readArchive(zip);
      check(JSON.stringify(copy.scene) === JSON.stringify(p.scene), 'scene round trip');
      check(copy.title === p.title && copy.reward === p.reward && copy.uniform.top === p.uniform.top, 'visual settings survive ZIP import');
      check(
        Object.keys(copy.edits).length === Object.keys(p.edits).length && files.every((f) => sources(copy)[f] === sources(p)[f]),
        'reopened ZIP keeps edited files and regenerates the others',
      );
      check(
        files.every((f) => codingBrief(copy).includes(sources(p)[f])),
        'coding brief includes all four files',
      );
      const path = unzipGame(zip, join(dir, kind));
      for (const f of files) check(readFileSync(join(path, f), 'utf8') === sources(p)[f], kind + ' source file ' + f);
      const result = await buildGame(path, { out: join(dir, 'build') });
      const smoke = await smokeTest(result.dir, wasm, { seconds: 2 });
      check(
        smoke.ok && (smoke.meta?.uniform ?? smoke.meta?.wardrobe?.[0]?.uniform)?.top === p.uniform.top,
        smoke.errors.join('\n') || 'uniform survives packaging',
      );
      check(smoke.meta?.cosmetics?.badge.slot === rewardFor(p).slot, 'award survives packaging');
      const instance = new Headless(await loadPackaged(result.dir, 'http://localhost', { fresh: true }), { wasm, wire: true });
      instance.start();
      instance.run(0.6);
      if (kind === 'sprint') {
        check(copy.alternatives.length === 2 && smoke.meta?.wardrobe?.length === 3, 'all wardrobe selections survive packaging');
        check(instance.me.uniform?.top === p.uniform.top, 'starting outfit');
        const choose = (value: string) =>
          instance.send({ t: 'widgetAction', widget: 'gameOutfits', action: 'choose', value, player: instance.me.id });
        choose('10');
        check(instance.me.uniform?.top === p.uniform.top, 'missing choice ignored');
        choose('1');
        instance.run(0.1);
        check(instance.me.uniform?.gloves === 'wraps' && instance.me.uniform.top === undefined, 'choose a second outfit independently');
        instance.step(1 / 30, { pressed: ['KeyO'], down: ['KeyO'] });
        instance.run(0.1);
        choose('2');
        check(!Object.keys(instance.me.uniform ?? {}).length, 'can wear personal clothes again');
      }
      if (kind === 'isles') {
        const route = islandPlan(p);
        check(instance.ctx.entities.count() === 5, 'placed an additional NPC on the island');
        check(route.islands[1].name === 'Golden Gate' && copy.islands?.guide === 'Dot', 'route and guide survive export');
        for (const island of route.islands.slice(1)) {
          for (const pos of [island.cache, island.timber, island.beacon]) {
            instance.me.api.teleport(pos);
            instance.step(1 / 30, { pressed: ['KeyE'] });
          }
        }
        check(instance.me.api.achieved('finish'), 'a packaged expedition can be completed');
        instance.host.dispose();
        console.log('  ' + smoke.summary + ' · island voyage, scene and completion checks passed');
        continue;
      }
      if(kind==='world'){
        check(copy.landscape?.changes?.[0]?.[4]==='timber','sculpted columns survive the archive');
        const w=instance.ctx.world;
        check(w.getBlock(0,71,-3)===w.blockId('vale_timber'),'world setup survives packaging');
        instance.step(1/30,{pressed:['KeyE']});
        check(!instance.me.api.frozen,'open block picker does not capture rover controls');
        instance.step(1/30,{pressed:['KeyF']});
        check(instance.me.api.frozen,'control rover while building');
        instance.step(1/30,{pressed:['KeyF']});
        check(!instance.me.api.frozen,'release world rover');
        instance.me.api.teleport({x:33.5,y:95,z:.5});
        instance.run(1.2);
        check(instance.me.api.achieved('finish'),'earn the exploration reward');
        instance.host.dispose();
        continue;
      }
      const points = layout(p).points;
      const at = (i: number) => {
        const [x, z] = points[i];
        instance.me.api.teleport({ x: x + 0.5, y: 70.1, z: z + 0.5 });
        instance.run(0.42);
      };
      if (kind === 'rover') {
        const car = () => instance.sim.props.frame()[0];
        at(0);
        check(!instance.me.api.achieved('finish'), 'driver required');
        instance.me.api.teleport({ x: 0.5, y: 70.1, z: 0.5 });
        instance.run(0.2);
        instance.step(1 / 30, { pressed: ['KeyE'] });
        check(instance.me.api.frozen, 'pilot holds remote');
        for (let i = 0; i < points.length; i++) {
          const [x, z] = points[i];
          for (let frame = 0; frame < 300; frame++) {
            const { p, q } = car();
            const dx = x + 0.5 - p[0],
              dz = z + 0.5 - p[2];
            const yaw = Math.atan2(2 * (q[0] * q[2] + q[3] * q[1]), 1 - 2 * (q[0] * q[0] + q[1] * q[1]));
            const delta = Math.atan2(-dx, -dz) - yaw;
            const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
            const down: string[] = [];
            if (Math.abs(angle) < 0.42) down.push('KeyW');
            if (Math.abs(angle) > 0.15) down.push(angle < 0 ? 'KeyD' : 'KeyA');
            instance.step(1 / 30, { down });
            if (Math.hypot(dx, dz) < 1.5) break;
            if (frame === 299) throw Error('Rover lost pad ' + i + ' at ' + p.join(',') + ' vs ' + x + ',' + z);
          }
        }
        instance.run(0.2);
      } else if (kind !== 'hunt') {
        at(points.length - 1);
        check(!instance.me.api.achieved('finish'), 'cannot skip checkpoints');
        at(0);
        instance.me.api.teleport({ x: 0, y: 58, z: 0 });
        instance.run(0.2);
        check(Math.abs(instance.me.api.position.z - points[0][1] - 0.5) < 0.3, 'a fall returns to the last checkpoint');
      }
      if (kind !== 'rover') for (let i = 0; i < points.length; i++) at(i);
      check(instance.me.api.achieved('finish'), kind + ' can be completed');
      check(instance.find('hud', 'screen').length === 1, 'one finish screen');
      instance.host.dispose();
      console.log('  ' + smoke.summary + ' · checkpoint and completion checks passed');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
