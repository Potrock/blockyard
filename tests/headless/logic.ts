import { deepStrictEqual, throws } from 'node:assert';
import { readFileSync } from 'node:fs';
import { defineServer, readLogic, unusedLogic, counterData } from '@platform';
import { readScene } from '../../src/platform/api/scene';
import { storyGoal } from '../../src/platform/api/logic';
import { followReply, scriptIndex } from '../../src/platform/studio/logic/operations';
import { sceneMeta } from '../../src/platform/studio/scene-meta';
import { sceneContents, sceneSave } from '../../src/platform/studio/scene-save';
import { coursePlan, courseWorld } from '@platform/art';
import { mountScene } from '@platform/kits';
import { GameHost } from '../../src/platform/host/game';
import { archive, readArchive, generate, starter, sceneServer } from '../../src/platform/studio/project';
import { check } from './_harness';
import { arrange, available, byId, connect, eligible, makeNode, place, sample, unlink } from '../../src/platform/studio/logic/graph';

export default async function logic() {
  const objects = readScene([
    { id: 'guide', asset: 'Guide Classic Coast', x: 6.5, y: 70, z: -2, yaw: 0, scale: 1, components: [] },
    { id: 'star', asset: 'Crystal Classic Coast', x: -4.5, y: 70, z: -5, yaw: 0, scale: 0.7, components: [{ type: 'Pickup', value: 4 }] },
    { id: 'gate', asset: 'Gate Classic Coast', x: 4, y: 70, z: -8, yaw: 0, scale: 0.7, components: [{ type: 'Latch', value: 1 }] },
  ]);
  const example = sample(objects);
  check(
    example.nodes.some((n) => n.type === 'enter') && example.nodes.some((n) => n.type === 'collect') && !unusedLogic(example).length,
    'quest adapts to actors and pickups',
  );
  const blank = sample([]);
  const chain = (n: number) => Array.from({ length: n }, (_, i) => ({
    type: 'clear', id: 'a' + i, ...(i + 1 < n ? { next: 'a' + (i + 1) } : {}),
  }));
  throws(() => readLogic({ nodes: chain(65) }, objects), /single path/);
  const independent = [...chain(64), ...chain(64).map(n => ({ ...n, id: 'b' + n.id, next: n.next && 'b' + n.next }))];
  check(readLogic({ nodes: independent }, objects).nodes.length === 128, 'independent branches fit');
  throws(() => readLogic({ nodes: [...independent, { type: 'clear', id: 'tail' }] }, objects), /128 logic nodes/);
  const branches = readLogic({nodes: [
    {id:'a',type:'start',next:'sound'}, {id:'b',type:'enter',object:'star',next:'hint'},
    {id:'sound',type:'sound',sound:'pickup',next:'hint'}, {id:'hint',type:'toast',text:'Onwards'},
  ]},objects);
  deepStrictEqual(scriptIndex(branches).get('hint')!.map(n=>n.id), ['a','b']);
  deepStrictEqual(followReply(branches,'sound').map(n=>n.id), ['sound','hint']);
  const award = { id: 'prize', type: 'award', title: 'Postbird', text: 'Make a delivery' };
  const begin = { id: 'begin', type: 'start', next: award.id };
  const again = { id: 'visit', type: 'enter', object: 'guide', next: 'copy' };
  const copy = { ...award, id: 'copy' };
  for (const template of ['world', 'isles', 'hunt'] as const) {
    const p = starter(template);
    const old = generate(p)['meta.ts'];
    const story = { ...p, logic: readLogic({ nodes: [begin, award] }, []) };
    const next = generate(story)['meta.ts'];
    const rename = (s: string) => s.replace(/^  title: .+$/m, '  title: "A custom title",').replaceAll('\n', '\r\n');
    deepStrictEqual(sceneMeta(old, rename(old), next), rename(next));
    deepStrictEqual(sceneMeta(next, rename(next), old), rename(old));
    const custom = next.replace('    finish: ', '    finish: /* handwritten */ ');
    check(sceneMeta(next, custom, old) === undefined, 'never overwrite a custom completion rule');
    const line = next.split('\n').find((s) => s.includes('badge: '))!;
    check(sceneMeta(next, next + '\n' + line, old) === undefined, 'ambiguous badge cannot be safely updated');
    if (template === 'world') {
      const author = (s: string) => s.replace(/^  tagline: .+$/m, '  tagline: "My own pitch",');
      deepStrictEqual(sceneMeta(old, author(old), next), author(next));
    }
  }
  {
    const p = { ...starter('world'), scene: objects, logic: readLogic({ nodes: [begin, award] }, objects) };
    const snapshot = JSON.stringify(sceneContents(p));
    const changed = { ...p, logic: readLogic({ nodes: [begin, { ...award, text: 'Take the parcel home.' }] }, objects) };
    deepStrictEqual(sceneSave(snapshot, changed), {
      tool: 'edit_logic', args: { edits: [{ op: 'patch', id: award.id, fields: { text: 'Take the parcel home.' } }] },
    });
    const without = { ...p, logic: readLogic({ nodes: [award] }, objects) };
    deepStrictEqual(sceneSave(snapshot, without), { tool: 'set_logic', args: { logic: without.logic } });
    const moved = [{ ...objects[0], x: 10 }, ...objects.slice(1)];
    deepStrictEqual(sceneSave(snapshot, { ...p, scene: moved }), {
      tool: 'edit_objects', args: { edits: [{ op: 'update', id: 'guide', changes: { x: 10 } }] },
    });
    deepStrictEqual(sceneSave(snapshot, { ...changed, scene: moved }), {
      tool: 'update_scene', args: { objects: moved, logic: changed.logic },
    });
  }
  check(!storyGoal(readLogic({ nodes: [award] }, objects)), 'a disconnected reward has no effect');
  check(storyGoal(readLogic({ nodes: [begin, award, again, copy] }, objects))?.title === award.title, 'linked copies share a single achievement');
  throws(() => readLogic({ nodes: [begin, award, again, { ...copy, title: 'Other' }] }, objects), /one reward/);
  for (const type of ['hide', 'show'] as const) {
    const target = { id: 'prop', type, object: 'gate' };
    throws(() => readLogic({ nodes: [target] }, objects), /Decoration/);
    const decoration = readScene([{ ...objects[2], components: [{ type: 'Decoration', value: 1 }] }]);
    deepStrictEqual(eligible([...objects, ...decoration], type), decoration);
    deepStrictEqual(readLogic({ nodes: [target] }, decoration).nodes, [target]);
  }
  const wide = arrange(blank),
    narrow = arrange(blank, false, true);
  check(wide.get('join')![0] < wide.get('ask')![0] && narrow.get('join')![1] < narrow.get('ask')![1], 'responsive graph direction');
  check(
    !available(blank, 'spark').some((n) => n.id === 'ask' || n.id === 'earn') && eligible(objects, 'wave').length === 1,
    'hide cycles and invalid targets',
  );
  const layout = place(blank, true);
  deepStrictEqual(arrange(blank), layout);
  const act = makeNode('toast', blank, objects);
  blank.nodes.push(act);
  connect(blank, { id: 'ask', port: 'otherwise' }, act.id);
  deepStrictEqual(unusedLogic(blank), ['tip']);
  unlink(blank, 'earn');
  check(!byId(blank, 'ask')?.next, 'remove incoming links');
  deepStrictEqual(readLogic(blank, objects), blank);
  const graph = readLogic(
    {
      nodes: [
        { id: 'join', type: 'start', next: 'visit', pos: [-31, 124] },
        { id: 'visit', type: 'add', scope: 'profile', key: 'visits' },
        { id: 'near', type: 'enter', object: 'guide', once: true, next: 'hi' },
        { id: 'hi', type: 'wave', object: 'guide', next: 'ask' },
        { id: 'ask', type: 'choice', title: 'Mia', text: 'Go exploring?', yes: 'Yes', no: 'Later', next: 'track', otherwise: 'wait' },
        { id: 'wait', type: 'delay', seconds: 0.5, next: 'decline' },
        { id: 'decline', type: 'set', key: 'ready', value: -1 },
        { id: 'track', type: 'mark', object: 'star', text: 'Hidden star', next: 'accept' },
        { id: 'accept', type: 'add', key: 'ready' },
        { id: 'found', type: 'collect', object: 'star', next: 'star-count' },
        { id: 'star-count', type: 'add', scope: 'team', key: 'stars', next: 'stop' },
        { id: 'stop', type: 'clear', next: 'enough' },
        { id: 'enough', type: 'check', scope: 'team', key: 'stars', value: 1, next: 'unlock', otherwise: 'later' },
        { id: 'later', type: 'toast', text: 'Try again' },
        { id: 'unlock', type: 'open', channel: 1, seconds: 0.75, next: 'win' },
        { id: 'win', type: 'add', scope: 'world', key: 'trips' },
        { id: 'spare', type: 'banner', title: 'Fin', text: '/*! @live-end */' },
      ],
      panels: [
        { key: 'ready', title: 'Your turn' },
        { key: 'stars', title: 'Team stars', scope: 'team', style: 'ticks', goal: 4, at: 'left' },
        { key: 'trips', title: 'Total', scope: 'world', style: 'meter', goal: 2 },
      ],
    },
    objects,
  );
  deepStrictEqual(unusedLogic(graph), ['spare']);
  deepStrictEqual(readLogic(graph, objects), graph);
  const invalid = (node: unknown, match: RegExp) => throws(() => readLogic({ nodes: [node] }, objects), match);
  invalid({ id: 'loop', type: 'clear', next: 'loop' }, /Loop/);
  invalid({ id: 'hello', type: 'start', next: 'missing' }, /missing/);
  invalid({ id: 'hello', type: 'wave', object: 'star' }, /character/);
  invalid({ id: 'hello', type: 'collect', object: 'gate' }, /Pickup/);
  invalid({ id: 'hello', type: 'enter', object: 'star', code: 'surprise' }, /Unknown field/);
  invalid({ id: 't', type: 'delay', seconds: Infinity }, /number/);
  throws(() => readLogic(graph, objects.slice(1)), /guide/);
  throws(() => readLogic({ nodes: [], panels: [{ key: 'a', title: 'X', style: 'ticks', goal: 25 }] }, objects), /24 ticks/);
  throws(
    () =>
      readLogic(
        {
          nodes: [
            { id: 'evt', type: 'start' },
            { id: 'act', type: 'clear', next: 'evt' },
          ],
        },
        objects,
      ),
    /event/,
  );
  check(counterData(graph.panels![1], 999).ticks?.length === 4 && counterData(graph.panels![2], -1).fill === 0, 'bounded meter values');
  const base = starter('hunt');
  const p = { ...base, scene: objects, logic: graph };
  const rules = generate(p)['server.ts'];
  const rebuilt = await readArchive(await archive(p));
  deepStrictEqual(rebuilt.logic, graph);
  check(
    !rules.includes('[-31,124]') && rules === generate(rebuilt)['server.ts'] && rules.includes('Go exploring?'),
    'archive and runtime data',
  );
  const edited = rules.replace('// Add live rules here.', '// My custom rules.');
  check(
    !!sceneServer(rules, edited, generate(base)['server.ts'])?.includes('// My custom rules.'),
    'merge custom rules with a removed scene and literal marker text',
  );
  let currentGraph = graph;
  const def = defineServer(courseWorld({ id: 'garden-test', title: 'Garden' }, coursePlan('hunt', 6)), {
    start(game) {
      scene = mountScene(game, objects, [], [], {}, currentGraph);
    },
  });
  let scene!: ReturnType<typeof mountScene>;
  const host = new GameHost(def, {
    engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
    remote: true,
    seed: 1,
    radius: 2,
    budget: Infinity,
    player: { id: 'p1', name: 'Player' },
  });
  try {
    const step = (n = 5) => {
      for (let i = 0; i < n; i++) host.step(1 / 30);
    };
    const join = (name: string) => {
      const c = host.connect(name, { account: { id: name.toLowerCase(), name, avatar: null } });
      host.command(c.id, { t: 'start' });
      return c.id;
    };
    const ann = join('Ann'),
      bob = join('Bob');
    const game = host.sim.ctx;
    step(10);
    const player = (id: string) => game.players.find((p) => p.name === (id === ann ? 'Ann' : 'Bob'))!;
    const prompt = (id: string) => player(id).hud.widgetHandle('studioChoice');
    const count = (id: string, i: number) => player(id).hud.widgetHandle('studioCounter' + i).data.value;
    const reply = (id: string, action: string, value: string) =>
      host.command(id, { t: 'message', msg: { t: 'widgetAction', player: '', widget: 'studioChoice', action, value } });
    check(player(ann).store.get('studio:visits') === 1 && count(bob, 1) === 0, 'initialize both players once');
    const meet = () => {
      for (const id of [ann, bob]) player(id).teleport({ x: 6.5, y: 70.25, z: -0.75 });
      step();
    };
    meet();
    const first = String(prompt(ann).data.id),
      second = String(prompt(bob).data.id);
    check(prompt(ann).shown && prompt(bob).shown && first !== second, 'private dialogue prompts');
    reply(ann, 'yes', second);
    step();
    check(prompt(ann).shown && count(ann, 0) === 0, 'ignore a response with another player’s token');
    reply(ann, 'yes', first);
    reply(ann, 'yes', first);
    reply(bob, 'no', second);
    step();
    check(!prompt(ann).shown && !prompt(bob).shown && count(ann, 0) === 1 && count(bob, 0) === 0, 'only one immediate response');
    step(14);
    check(count(bob, 0) === -1, 'delayed alternate response');
    player(ann).teleport({ x: -4.5, y: 70.25, z: -5 });
    step(7);
    check(!scene.prop('star')!.visible && count(ann, 1) === 1 && count(bob, 1) === 1, 'one pickup, one shared score');
    check(
      scene.active(1) && game.store.get('studio:trips') === 1 && count(bob, 2) === 1,
      'check opens a shared gate and increments world record',
    );
    step(30);
    meet();
    check(!scene.active(1) && !prompt(ann).shown, 'gate closes and once-only dialogue stays closed');
    host.command(ann, { t: 'restart' });
    step(10);
    check(
      count(ann, 0) === 0 && count(bob, 1) === 0 && count(ann, 2) === 1 && player(bob).store.get('studio:visits') === 2,
      'round counters reset while profile and world remain',
    );
    meet();
    reply(ann, 'yes', first);
    step();
    check(prompt(ann).shown && count(ann, 0) === 0, 'previous round responses expire');
    currentGraph = readLogic(
      {
        nodes: [
          { id: 'a', type: 'start', next: 'first' },
          { id: 'b', type: 'start', next: 'second' },
          { id: 'first', type: 'choice', title: 'First', text: 'Read me' },
          { id: 'second', type: 'choice', title: 'Second', text: 'And me', next: 'yay' },
          { id: 'yay', type: 'add', key: 'success' },
        ],
        panels: [{ key: 'success', title: 'Stars' }],
      },
      objects,
    );
    host.command(ann, { t: 'restart' });
    step(6);
    check(prompt(ann).data.title === 'First', 'first prompt wins without discarding later questions');
    host.command(ann, { t: 'message', msg: { t: 'widgetClosed', player: '', widget: 'studioChoice' } });
    step();
    check(prompt(ann).data.title === 'Second' && prompt(bob).data.title === 'First', 'closing a prompt advances only the current player');
    reply(ann, 'yes', String(prompt(ann).data.id));
    step();
    check(count(ann, 0) === 1 && !prompt(ann).shown, 'queued action completed');
    // Reusing the first slot must not also reuse a player's local event state.
    currentGraph = readLogic({
      nodes:[
        {id:'start',type:'start',next:'team'},
        {id:'team',type:'add',key:'visits',scope:'team',next:'ask'},
        {id:'ask',type:'choice',title:'A new arrival',text:'Accept?',next:'wait'},
        {id:'wait',type:'delay',seconds:1,next:'gift'},
        {id:'gift',type:'add',key:'reward',scope:'profile'},
        {id:'talk',type:'talk',object:'guide',next:'reply'},
        {id:'reply',type:'toast',text:'Hello!'},
      ],
      panels:[{key:'visits',title:'Together',scope:'team'}],
    },objects);
    host.command(ann,{t:'restart'});
    step(6);
    const original=player(ann);
    const token=String(prompt(ann).data.id);
    reply(ann,'yes',token);
    original.teleport({x:6.5,y:70.25,z:-.75});
    step(9);
    check(original.hud.widgetHandle('studioTalk').shown,'original guest sees talk prompt');
    host.disconnect(ann);
    const cam=join('Cam');
    step(6);
    const newcomer=game.players.find(p=>p.name==='Cam')!;
    const next=newcomer.hud.widgetHandle('studioChoice');
    check(newcomer.id===original.id && next.shown && next.data.id!==token,'replacement guest gets fresh dialogue in the same slot');
    check(count(bob,0)===3 && newcomer.hud.widgetHandle('studioCounter0').data.value===3,'team progress survives guest changes');
    reply(cam,'no',token);
    step(24);
    check(next.shown && newcomer.store.get('studio:reward')===undefined,'old choice token and delayed reward cannot cross visits');
    reply(cam,'no',String(next.data.id));
    newcomer.teleport({x:6.5,y:70.25,z:-.75});
    step(8);
    check(newcomer.hud.widgetHandle('studioTalk').shown,'replacement guest also sees the unchanged talk prompt');

    const parcel = { asset: 'post/parcel Harbor', hand: 'right', mount: 'both' };
    const lamp = { asset: 'pocket/beacon Harbor', hand: 'left', mount: 'handle' };
    currentGraph = readLogic({
      nodes: [
        { id: 'join', type: 'start', next: 'lamp' },
        { id: 'lamp', type: 'carry', prop: lamp, share: true, next: 'pickup' },
        { id: 'pickup', type: 'carry', prop: parcel, share: true, next: 'pause' },
        { id: 'pause', type: 'delay', seconds: 0.5, next: 'deliver' },
        { id: 'deliver', type: 'stow', hand: 'left', next: 'again' },
        { id: 'again', type: 'delay', seconds: 0.5, next: 'second' },
        { id: 'second', type: 'carry', prop: parcel, share: true, next: 'swap' },
        { id: 'swap', type: 'carry', prop: lamp, share: true, next: 'later' },
        { id: 'later', type: 'delay', seconds: 0.5, next: 'private' },
        { id: 'private', type: 'carry', prop: parcel },
      ],
    }, objects);
    host.command(cam, { t: 'restart' });
    const carried = () => host.sim.players.find(p => p.name === 'Cam')!.frame().carried;
    step(7);
    deepStrictEqual(carried(), { right: 'pickup' });
    step(15);
    deepStrictEqual(carried(), undefined);
    step(15);
    deepStrictEqual(carried(), { left: 'swap' });
    step(15);
    deepStrictEqual(carried(), undefined);
  } finally {
    host.dispose();
  }
}
