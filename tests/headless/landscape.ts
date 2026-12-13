import { deepStrictEqual, throws } from 'node:assert';
import { readFileSync } from 'node:fs';
import { defineServer, type Prop } from '@platform';
import {
  landscapePlan,
  landscapeWorld,
  landscapeMap,
  readLandscape,
  editLandscape,
  groundAt,
  landscapes,
  type LandKind,
} from '@platform/art';
import { mountScene } from '@platform/kits';
import { indexOfCell, landSide } from '../../src/platform/art/landscape/settings';
import { landscapeGround, copyGround, paintGround, groundChanges } from '../../src/platform/art/landscape/plan';
import { GameHost } from '../../src/platform/host/game';
import { MemoryStore } from '../../src/platform/host/store';
import { Dynamics } from '../../src/platform/sim/physics';
import { check } from './_harness';
import { LandSession } from '../../src/platform/studio/land/session';
import { starter } from '../../src/platform/studio/project';
import { landscapeScenery, landscapeSites, landmarkKinds, type Landmark } from '@platform/art';
import { dimensions, readSites, sitesFor } from '../../src/platform/art/landscape/sites';
import { changeWorld, worldPatch } from '../../src/platform/studio/world';

function landmarks() {
  for (const preset of Object.keys(landscapes) as LandKind[]) {
    const sites = sitesFor({ preset });
    deepStrictEqual(readSites(sites), sites);
    check(!!sites.length === (preset !== 'flat'), 'empty flat ground');
  }
  for (const kind of landmarkKinds)
    for (const yaw of [0, 90, 180, 270] as const) {
      const a: Landmark = { id: 'one', kind, x: -15, z: 12, yaw };
      const plan = landscapePlan({ preset: 'flat', sites: [a] });
      const { rx, rz } = dimensions(a);
      check(plan.buildings.sites[0].y === 70, 'keep the original anchor when grading');
      for (const [x, y, z, w, h, d] of plan.buildings.blocks) {
        check(
          x >= a.x - rx && z >= a.z - rz && x + w - 1 <= a.x + rx && z + d - 1 <= a.z + rz && w > 0 && d > 0 && h > 0 && y >= 49,
          'bounds for ' + kind + ' at ' + yaw,
        );
      }
      const props = landscapeScenery(plan);
      check(
        props.length > 0 &&
          props.every(
            (item) => Number.isFinite(item.yaw) && Math.abs(item.x - a.x - 0.5) < rx + 1 && Math.abs(item.z - a.z - 0.5) < rz + 1,
          ),
        'model on site',
      );
    }
  const valley = readLandscape();
  const sites = landscapeSites(valley);
  const bridge = landscapePlan({ ...valley, spawn: { x: 7, z: -10, yaw: 0 } });
  const middle = indexOfCell(7, -10);
  check(
    bridge.physics.heights[middle] === 70 && bridge.ground.heights[middle] <= 68 && bridge.spawn.y === 70.08,
    'keep channel and spawn on deck',
  );
  throws(() => editLandscape(valley, { spawn: { x: -5, z: -15 } }), /outside/);
  throws(() => editLandscape(valley, { spawn: { x: 7, z: -8 } }), /outside/);
  throws(() => editLandscape(valley, { sites: [...sites, { kind: 'beacon', id: 'o', x: -7, z: -14 }] }), /overlaps/);
  throws(() => editLandscape(valley, { sites: [sites[0], sites[0]] }), /unique/);
  throws(() => editLandscape(valley, { sites: [{ kind: 'bridge', x: 41, z: 0, id: 'b' }] }), /closer/);
  throws(() => readSites([{ kind: 'bridge', x: 0, z: 0, id: 'b', yaw: 45 }]), /degrees/);
  const empty = changeWorld(starter('world'), { sites: [] });
  const s = new LandSession(empty);
  s.tool = 'site';
  s.siteKind = 'pier';
  s.begin({ x: 20, z: 0 });
  s.updateSite({ yaw: 90 });
  s.placement = 'copy';
  s.begin({ x: -20, z: 0 });
  s.placement = 'move';
  s.begin({ x: 24, z: 24 });
  check(s.sites.length === 2 && s.current?.x === 24 && s.current.yaw === 90, 'copied and moved a rotated landmark');
  s.updateSite(null);
  deepStrictEqual(
    s.sites.map((o) => o.id),
    ['pier'],
  );
  s.history();
  check(s.sites.length === 2, 'undo removal');
  s.configure({ sites: undefined });
  const reset = s.result();
  deepStrictEqual(landscapeSites(reset.landscape!), sites);
  deepStrictEqual(changeWorld(empty, worldPatch(reset)!).landscape, reset.landscape);
}

function brushes() {
  const settings = readLandscape({ preset: 'flat' });
  const session = new LandSession({ ...starter('world'), landscape: settings });
  session.amount = 2;
  session.begin({ x: 5, z: 5 });
  session.move({ x: 22, z: 5 });
  session.move({ x: 7, z: 5 });
  session.end();
  check(session.canUndo && session.changed && groundAt(session.ground, 10, 5).y === 72, 'smooth repeated pointer motion lifts once');
  session.history();
  check(!session.changed && !session.canUndo && session.canRedo, 'entire stroke is one undo');
  session.history(true);
  session.begin({ x: -5, z: 4 });
  session.end(true);
  check(groundAt(session.ground, -5, 4).y === 70, 'pointer cancellation restores the previous ground');
  session.configure({ preset: 'peaks' });
  check(groundAt(session.ground, 10, 5).y === 72, 'retain old edits through procedural regeneration');
  deepStrictEqual(landscapeGround(session.result().landscape!), session.ground);
  const g = landscapeGround(settings);
  const base = copyGround(g);
  const seen = new Set<number>();
  for (let x = 0; x < 8; x++) paintGround(g, base, { tool: 'raise', x, z: -7, radius: 2, amount: 3 }, seen);
  check(groundAt(g, 3, -7).y === 73, 'a multi-sample stroke raises each block once');
  const edit = editLandscape(settings, { changes: groundChanges(g, base) });
  deepStrictEqual(landscapeGround(edit), g);
  const erased = editLandscape(edit, { brushes: [{ tool: 'restore', x: 4, z: -7, radius: 9 }] });
  deepStrictEqual(erased, settings);
  const paint = editLandscape(settings, {
    brushes: [
      { tool: 'level', x: -14, z: 9, height: 65, to: { x: 32, z: 9 }, radius: 0, material: 'snow' },
      { tool: 'water', x: 20, z: 20, radius: 2 },
      { tool: 'paint', x: -15, z: -15, radius: 2, shape: 'square', material: 'paving' },
    ],
  });
  const edited = landscapeGround(paint);
  deepStrictEqual(
    paint.changes!.find((r) => r[1] === 9),
    [-14, 9, 47, 65, 'snow', 0],
  );
  check(groundAt(edited, 20, 20).water === 3 && groundAt(edited, -13, -13).material === 'paving', 'depth and paint');
  deepStrictEqual(editLandscape(paint, { changes: null }), settings);
  throws(() => editLandscape(settings, { brushes: [{ tool: 'water', x: 0, z: 0 }] }), /underwater/);
  throws(() => editLandscape(settings, { brushes: [{ tool: 'raise', x: -50, z: 0 }] }), /number/);
  throws(() => editLandscape(settings, { brushes: [{ tool: 'level', x: 1, z: 1, height: 100 }] }), /height/);
  throws(() => editLandscape(settings, { brushes: [{ tool: 'paint', x: 0, z: 0 }] }), /material/);
  throws(() => readLandscape({ changes: [[48, 3, 2, 64, 'turf', 1]] }), /length/);
  throws(
    () =>
      readLandscape({
        changes: [
          [0, 0, 5, 64, 'turf', 0],
          [4, 0, 2, 88, 'snow', 1],
        ],
      }),
    /overlap/,
  );
  throws(() => readLandscape({ jitter: 7 }), /Unknown/);
}
function physics() {
  const sim = new Dynamics();
  const samples = Array.from({ length: 60 }, (_, i) => (Math.floor(i / 10) >= 3 ? 2 : i % 10 < 5 ? 5 : 7));
  const patch = { x: -3, z: -2, width: 10, depth: 6, heights: samples };
  const ground = sim.ground(patch);
  const points = [
    [-1, -1, 5],
    [4, -1, 7],
    [3, 2, 2],
  ];
  const balls = points.map(([x, z]) => sim.body({ position: { x, y: 8.8, z }, size: { x: 1, y: 1, z: 1 }, shape: 'sphere', mass: 1 }));
  for (let i = 0; i < 140; i++) sim.step(1 / 60);
  for (const [i, b] of balls.entries())
    check(Math.abs(b.position.y - 0.5 - points[i][2]) < 0.025, 'height field XZ rotation ' + JSON.stringify(b.position));
  ground.remove();
  ground.remove();
  throws(() => sim.ground({ ...patch, heights: [1] }), /grid/);
  throws(() => sim.ground({ ...patch, heights: samples.map(() => Infinity) }), /parameter/);
  for (let i = 0; i < 8; i++) sim.ground(patch);
  throws(() => sim.ground(patch), /eight/);
}

const engine = readFileSync('engine/pkg/voxel_engine_bg.wasm');
function actual(preset: LandKind) {
  const s = editLandscape(readLandscape({ preset, build: true, persist: true }), {
    brushes: [
      { tool: 'water', x: 9, z: -2, radius: 2 },
      { tool: 'level', x: 4, z: -8, height: 74, material: 'paving', radius: 4 },
    ],
  });
  const plan = landscapePlan(s);
  const map = landscapeMap(plan);
  const def = landscapeWorld({ id: 'world-check', title: 'New world' }, plan);
  let ball: Prop | undefined;
  const game = defineServer(def, {
    start(game) {
      const api = mountScene(
        game,
        [
          {
            id: 'ball',
            asset: 'Ball Classic Coast',
            x: 4.5,
            y: 77,
            z: -8.5,
            yaw: 0,
            scale: 1,
            components: [{ type: 'Pushable', value: 2 }],
          },
        ],
        plan.physics,
      );
      ball = api.prop('ball');
    },
  });
  const store = new MemoryStore();
  const open = () => {
    const h = new GameHost(game, { engine, remote: true, seed: 14, budget: Infinity, radius: 5, store });
    const client = h.connect('Pat', { account: { name: 'Pat', id: 'pat', avatar: null } });
    h.command(client.id, { t: 'start' });
    for (let i = 0; i < 45; i++) h.step(1 / 30);
    return h;
  };
  let h = open();
  try {
    const world = h.sim.ctx.world;
    check(h.seed === s.seed && map.width === landSide, 'deterministic world seed');
    check(Math.abs(h.sim.ctx.players[0].position.y - 70) < 0.1, 'safe landing ' + preset);
    check(!!ball && ball.position.y > 74 && ball.position.y < 75.5, 'prop hits the raised platform ' + ball?.position.y);
    check(world.getBlock(9, 62, -2) === world.blockId('water'), 'real water');
    check(world.getBlock(5, 73, -8) === world.blockId('vale_paving'), 'surface material');
    if (preset === 'valley') {
      check(world.getBlock(9, 69, -10) === world.blockId('vale_timber'), 'real bridge deck');
      check(world.getBlock(-5, 71, -15) === world.blockId('vale_frame'), 'mill collides');
      check(world.getBlock(17, 71, -15) === world.blockId('air'), 'rotated open door');
      check(world.getBlock(18, 71, -15) === world.blockId('air'), 'walkable inside');
    }
    let missed = 0;
    for (let z = -36; z <= 36; z++)
      for (let x = -36; x <= 36; x++) {
        const i = indexOfCell(x, z);
        const cell = groundAt(plan.ground, x, z);
        check(map.heights[i] === cell.y * 256, 'height map alignment');
        if (!world.blockInfo(world.getBlock(x, cell.y - 1, z))?.solid) missed++;
      }
    check(!missed, preset + ' lost ground at ' + missed + ' cells');
    check(world.setBlock(2, 71, -1, 'vale_clay'), 'world edit placed');
    h.persist();
  } finally {
    h.dispose();
  }
  h = open();
  try {
    const w = h.sim.ctx.world;
    check(w.getBlock(2, 71, -1) === w.blockId('vale_clay'), 'reopened public world keeps builds');
  } finally {
    h.dispose();
  }
}
function horizons() {
  const fresh = starter('world');
  const scene = (p: ReturnType<typeof starter>) =>
    landscapeWorld({ id: 'ridge', title: 'Ridge' }, landscapePlan(p.landscape, p.theme)).world?.lighting?.backdrop;
  deepStrictEqual(scene(fresh), 'hills');
  deepStrictEqual(scene(changeWorld(fresh, { theme: 'canyon' })), 'mesa');
  deepStrictEqual(scene(changeWorld(fresh, { preset: 'peaks' })), 'alpine');
  deepStrictEqual(scene(changeWorld(fresh, { preset: 'coast' })), undefined);
  deepStrictEqual(scene({ ...fresh, landscape: readLandscape({}) }), undefined);
  throws(() => readLandscape({ backdrop: 'unknown' }), /backdrop/);
  const session = new LandSession(fresh);
  session.configure({ backdrop: 'open' });
  const clear = session.result();
  deepStrictEqual(scene(clear), undefined);
  deepStrictEqual(changeWorld(fresh, worldPatch(clear)!).landscape, clear.landscape);
  session.configure({ backdrop: 'alpine' });
  deepStrictEqual(scene(session.result()), 'alpine');
}

export default function landscape() {
  horizons();
  landmarks();
  physics();
  brushes();
  for (const p of Object.keys(landscapes) as LandKind[]) actual(p);
}
