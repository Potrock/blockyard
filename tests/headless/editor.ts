import { deepStrictEqual, rejects } from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { AssetPack } from '../../src/platform/api/asset-pack';
import { Accounts } from '../../src/platform/host/accounts';
import { GameLibrary } from '../../src/platform/host/library';
import { smokeTest } from '../../src/platform/host/packaged';
import { serve } from '../../src/platform/host/server';
import { readGameZip } from '../../src/platform/package/zip';
import { buildGame } from '../../src/platform/package/build';
import { decode } from '../../src/platform/net/codec';
import type { ServerWelcome } from '../../src/platform/net/protocol';
import { authorizeEditor } from './_editor-auth';
import { studioChat } from './_studio-chat';
import { check, games, roomWorker } from './_harness';

export default async function remoteEditor() {
  const root = mkdtempSync(join(tmpdir(), 'blockyard-edit-'));
  const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
  const publicUrl = 'https://game.example';
  const site = 'https://studio.example';
  const accounts = Accounts.open(':memory:');
  const alice = accounts.fromDiscord({ id: '87198861512146944', username: 'Alice' });
  const bob = accounts.fromDiscord({ id: '112164261760876544', username: 'Bob' });
  const cookie = 'session=' + accounts.startSession(alice.id);
  let tests = 0,
    builds = 0,
    rooms = 0;
  const lib = GameLibrary.open({
    root,
    publicUrl,
    platform: 'test',
    taken: (id) => games.some((g) => g.id === id),
    build: (folder, out, id, staged) => {
      builds++;
      return buildGame(folder, { out, id, staged });
    },
    smoke: (dir, plan) => {
      if (!plan) tests++;
      return smokeTest(dir, wasm, { publicUrl, seconds: 1, plan });
    },
  });
  const server = await serve({
    games: [games[0]],
    library: lib,
    accounts,
    uploaders: [alice.id, bob.id],
    discord: { id: 'editor-test', secret: 'test-only' },
    uploadTerms: { version: 1, url: site + '/upload-terms.html' },
    port: 0,
    sites: [site],
    wasm,
    worker: (data) => {
      if (!('voxelWorker' in data)) rooms++;
      return roomWorker(data);
    },
    log: () => {},
  });
  const host = 'http://localhost:' + server.port;
  const endpoint = new URL(host + '/mcp');
  const clients: Client[] = [];
  const sockets: WebSocket[] = [];
  const open = async (token: string, url = endpoint) => {
    const c = new Client({ name: 'editor-test', version: '1.0' });
    clients.push(c);
    await c.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: 'Bearer ' + token } } }));
    return c;
  };
  const post = async (path: string, body: object) =>
    fetch(host + path, {
      method: 'POST',
      headers: { origin: site, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const welcome = (id: string) =>
    new Promise<ServerWelcome>((resolve, reject) => {
      const s = new WebSocket('ws://localhost:' + server.port + '/' + id);
      sockets.push(s);
      const timeout = setTimeout(() => reject(new Error('no preview welcome')), 15000);
      s.onmessage = (e) => {
        const msg = decode<ServerWelcome | { t?: undefined }>(String(e.data));
        if (msg.t === 'welcome') {
          clearTimeout(timeout);
          resolve(msg);
        }
      };
    });
  try {
    check((await fetch(endpoint)).status === 401, 'MCP requires a bearer credential');
    check((await fetch(endpoint, { headers: { cookie } })).status === 401, 'browser session alone cannot call MCP');
    accounts.acceptTerms(bob.id, 1);
    const grant = await authorizeEditor(host, publicUrl, cookie, accounts, alice.id);
    const token = ((await (await post('/uploads/editor/token', {})).json()) as { token: string }).token;
    check(!accounts.uploadToken(token), 'editor tokens cannot manage uploads or the account');
    check(
      (await fetch(endpoint, { headers: { authorization: 'Bearer ' + token, origin: 'null' } })).status === 403,
      'opaque frames cannot call MCP',
    );
    const c = await open(grant.access);
    const release = await open(accounts.newEditorToken(alice.id, true));
    const other = await open(accounts.newEditorToken(bob.id, true));
    const catalog = (await c.listTools()).tools;
    const names = catalog.map((t) => t.name);
    check(names.includes('edit_file') && !names.includes('publish_game'), 'default token cannot publish');
    let game = 'sky-trail';
    const request = async (name: string, args: object, fail = false, client = c) => {
      const response = await client.callTool({ name, arguments: { ...args } });
      const body = response.structuredContent as Record<string, unknown>;
      check(!!response.isError === fail, name + ' ' + JSON.stringify(body)?.slice(0, 480));
      return { body, content: response.content };
    };
    const call = async (name: string, args: object, fail = false, client = c) =>
      (await request(name, { game, ...args }, fail, client)).body;
    const exact = (await request('tool_schema',{tool:'create_game'})).body.inputSchema;
    const listed = catalog.find(t => t.name === 'create_game')!.inputSchema;
    check(JSON.stringify(exact).length > JSON.stringify(listed).length*2,'repeated schemas available on demand');
    const field=(await request('tool_schema',{tool:'create_game',field:'landscape'})).body;
    check(!field.required&&JSON.stringify(field.schema).includes('brushes'),'discover exact optional arguments');
    await request('tool_schema',{tool:'publish_game'},true);
    await request('tool_schema',{tool:'create_game',field:'__proto__'},true);
    await request('create_game',{template:'world',landscape:{fake:true}},true);
    const simple=await open(grant.access,new URL('?focus=playtest',endpoint));
    const subset=(await simple.listTools()).tools;
    check(subset.length<catalog.length/2&&subset.some(t=>t.name==='playtest_game')&&!subset.some(t=>t.name==='edit_file'),'short test menu');
    await request('tool_schema',{tool:'edit_file'},true,simple);
    const full=await open(grant.access,new URL('?schemas=full',endpoint));
    const complete=(await full.listTools()).tools;
    check(complete.length===catalog.length&&JSON.stringify(complete).length>1.2*JSON.stringify(catalog).length,'complete tool schemas for typed clients');
    const art = (await c.callTool({ name: 'read_api', arguments: { section: 'landmarks', query: 'function balloon(' } }))
      .structuredContent as Record<string, unknown>;
    check(art.found && String(art.text).includes('BalloonColor'), 'MCP exposes scenery recipes');
    const draft = (await c.callTool({ name: 'create_game', arguments: { template: 'hunt', title: 'Sky Trail' } }))
      .structuredContent as Record<string, unknown>;
    check(draft.game === game, 'title automatically chooses a game ID');
    const id = String(draft.previewId);
    const stage = join(root, '.incoming', 'preview', 'game');
    check(
      draft.ready &&
        draft.play === site + '/?game=' + id + '&server=wss%3A%2F%2Fgame.example' &&
        draft.studio === site + '/?studio=' + id + '&server=wss%3A%2F%2Fgame.example' &&
        draft.hosting === 'live' &&
        !lib.record(game),
      'tested playable, no public release',
    );
    check(lib.usage(alice.id).games === 0, 'preview does not consume a published game slot');
    check((await fetch(host + '/g/' + id + '/server.ts')).status === 404, 'no public source');
    await call('list_files', {}, true, other);
    const loaded = await call('read_file', { path: 'server.ts' });
    const revision = draft.revision;
    check(names.includes('studio_next') && names.includes('studio_reply') && names.includes('studio_propose') &&
      !names.includes('chat_send') && !names.includes('chat_apply'), 'assistant receives requests and proposes, browser approves');
    await studioChat(host, game, String(revision), cookie, site, token, call, other);
    check(builds === 4 && tests === 1 && lib.current(id)?.version === draft.version, 'three isolated proposal builds preserved the live preview');
    check(names.includes('capture_preview') && !names.includes('preview_reply'), 'MCP may ask for a frame but cannot answer');
    await call('capture_preview', { revision }, true);
    const inspector = host + '/uploads/editor/inspector?game=' + game;
    check((await fetch(inspector, { headers: { authorization: 'Bearer ' + token } })).status === 401, 'capture needs a website session');
    const captureStream = await fetch(inspector, { headers: { cookie, origin: site } });
    const reader = captureStream.body!.getReader();
    const receive = async () => new TextDecoder().decode((await reader.read()).value).trim().replace(/^data: /, '');
    check(await receive() === 'connected' && (await call('list_files', {})).captureConnected, 'Studio opted into preview capture');
    await call('capture_preview', { revision }, true, other);
    const frameSample = call('capture_preview', { revision, image: false });
    const challenge = JSON.parse(await receive()) as { request: string; revision: string; version: string; image: boolean };
    check(challenge.revision === revision && challenge.version === draft.version && !challenge.image, 'request scoped to current build and draft');
    await call('capture_preview', { revision }, true);
    const metrics = { mode: 'playing', fps: 59.94, cpuMs: 4, drawCalls: 117, triangles: 17000, players: 1, entities: 2,
      health: 20, camera: { x: 1, y: 3, z: 5 }, position: null, width: 900, height: 600 };
    const respond = (id: string, sample: object) => post('/uploads/editor', {
      tool: 'preview_reply', arguments: { game, revision, request: id, sample },
    });
    check(!(await respond('0'.repeat(32), { metrics })).ok, 'another tab cannot answer this capture');
    check(!(await respond(challenge.request, { metrics, chat: 'no' })).ok, 'reject fields outside the narrow capture protocol');
    check((await respond(challenge.request, { metrics })).ok, 'answer the outstanding capture');
    check(isDeepStrictEqual((await frameSample).metrics, metrics), 'only the requested frame metrics cross the boundary');
    check(!(await respond(challenge.request, { metrics })).ok, 'capture challenges are single use');
    await reader.cancel();
    const view = await request('inspect_world', { game, revision, radius: 12, probes: [{ x: 0, y: 69, z: 0 }, { x: 9900, y: 1, z: 9900 }] });
    const world = (view.body.report as { world: { blocks: { solid: boolean | null }[]; grid: { rows: string[] } } }).world;
    check(world.grid.rows.length === 25 && world.blocks[0].solid && world.blocks[1].solid === null, 'test room loaded terrain and exact block probes');
    check((view.content as { type: string }[]).some((c) => c.type === 'image') && !('image' in view.body), 'map is returned once as MCP image content');
    const play = { revision, players: 2, steps: [{ ticks: 15 }, { ticks: 34, inputs: [{ keys: ['KeyW'] }, { keys: ['KeyA'] }] }],
      checks: [{ metric: 'distance', min: 1 }, { metric: 'distance', player: 2, min: 1 }] };
    const trial = (await call('playtest_game', play)).report as { passed: boolean; frames: { tick: number; players: { x: number; z: number }[] }[] };
    const end = trial.frames.at(-1)!;
    check(trial.passed && end.tick === 49 && end.players[0].z < 0 && end.players[1].x < 0, 'independent remote inputs per player');
    const missed = await call('playtest_game', { revision, steps: [{ ticks: 1 }], checks: [{ metric: 'health', max: -1 }] });
    check((missed.report as { passed: boolean }).passed === false && (await call('list_files', {})).revision === revision, 'failed checks are data and leave the preview untouched');
    await call('playtest_game', { ...play, players: 1 }, true);
    await call('playtest_game', { ...play, steps: Array(4).fill({ ticks: 300 }) }, true);
    await call('playtest_game', { ...play, steps: [{ ticks: 1, command: 'test' }] }, true);
    await call('playtest_game', play, true, other);
    check(subset.some(t=>t.name==='run_playtest')&&!subset.some(t=>t.name==='save_playtest'),'test-only menu can replay but cannot edit a test');
    const planForBoth = {
      players: 2, steps: [{ticks:15,label:'Wait at spawn'},play.steps[1]],
      checks:[
        {metric:'distance',player:1,min:1},
        {metric:'distance',step:1,player:2,max:1},
        {metric:'alive',step:0,min:1},
      ]
    };
    const save = {revision,title:'Crossing paths',plan:planForBoth};
    const newTest = await call('save_playtest',save);
    const initial = {id:newTest.id,testRevision:newTest.testRevision};
    const selected=await call('list_playtests',{revision,id:initial.id},false,simple);
    check(isDeepStrictEqual(newTest,selected.test) && newTest.ticks===49,'read back a named test from a second connection');
    const renamed=await call('save_playtest',{...save,title:'Pier approach',savedTest:initial});
    const savedTest={id:renamed.id,testRevision:renamed.testRevision};
    check(renamed.id===initial.id&&renamed.testRevision!==initial.testRevision,'test revision changed independently');
    for(const tool of ['run_playtest','delete_playtest','save_playtest']){
      const args=tool==='save_playtest'?save:{revision};
      await call(tool,{...args,savedTest:initial},true);
      await call(tool,{...args,savedTest},true,other);
    }
    await call('list_playtests',{revision},true,other);
    await call('save_playtest',{...save,plan:{...planForBoth,checks:[{metric:'health',step:3,min:1}]}},true);
    await call('save_playtest',{...save,plan:{...planForBoth,checks:[{metric:'health',min:1,contains:'hi'}]}},true);
    const replay = await request('run_playtest',{game,revision,savedTest,timeline:true},false,simple);
    const run = replay.body.report as import('../../src/platform/studio/playtest-model').TestReport;
    check(run.passed && run.checks.map(c=>c.tick).join(',')==='49,15,0' && run.trail?.length===11 && run.trail.at(-1)?.tick===49 &&
      (replay.content as {type:string}[]).some(c=>c.type==='image'),'checkpoint order, exact trail and one terrain image '+JSON.stringify(run.checks));
    check((await call('list_files',{})).revision===revision && !('trail' in trial),'editing tests leaves the project alone and normal results compact');
    check(!(await call('list_files', {})).captureConnected, 'closing Studio stops sharing');
    await call('capture_preview', { revision }, true);
    check(String(loaded.content).includes('Hearts'), 'server-side sources available to author');
    check(
      (await call('write_file', { revision, path: 'server.ts', content: loaded.content })).revision === revision && builds === 4,
      'restoring original content reuses the original simulation',
    );
    await call('write_file', { revision, path: '../outside.ts', content: 'x' }, true);
    await call(
      'apply_edits',
      {
        revision,
        edits: [
          { op: 'write', path: 'temp.ts', content: 'x' },
          { op: 'delete', path: 'missing.ts' },
        ],
      },
      true,
    );
    await call('read_file', { path: 'temp.ts' }, true);
    const original = statSync(join(stage, 'server.ts')).mtimeMs;
    const changes = await fetch(host + '/uploads/editor/changes?game=' + game, { headers: { cookie, origin: site } });
    const revisions = changes.body!.getReader();
    check(new TextDecoder().decode((await revisions.read()).value).includes(String(revision)), 'private revision stream starts current');
    const add = await call('write_file', { revision, path: 'lib/temp.ts', content: 'foo foo', preview: false });
    await call('run_playtest',{revision:add.revision,savedTest},true);
    await call('delete_playtest',{revision,savedTest},true);
    await call('playtest_game', play, true);
    await call('inspect_world', { revision: add.revision }, true);
    check(new TextDecoder().decode((await revisions.read()).value).includes(String(add.revision)), 'even a staged change reaches Studio');
    await revisions.cancel();
    const download = host + '/uploads/editor/export?game=' + game + '&revision=' + add.revision;
    check((await fetch(download)).status === 401, 'no anonymous source downloads');
    const zip = await fetch(download, { headers: { cookie, origin: site } });
    check(zip.ok && readGameZip(new Uint8Array(await zip.arrayBuffer())).files.has('lib/temp.ts'), 'downloaded all remote files');
    await call('delete_file', { revision, path: 'lib/temp.ts' }, true);
    await call('edit_file', { revision: add.revision, path: 'lib/temp.ts', oldText: 'foo', newText: 'bar' }, true);
    const fixed = await call('apply_edits', {
      revision: add.revision,
      edits: [
        { op: 'edit', path: 'lib/temp.ts', oldText: 'foo', newText: '$&', replaceAll: true },
        { op: 'move', path: 'lib/temp.ts', to: 'temp.ts' },
        { op: 'write', path: 'icon.bin', content: 'AAH/', encoding: 'base64' },
      ],
    });
    check((await call('read_file', { path: 'temp.ts' })).content === '$& $&', 'literal replacements');
    const rerun=await call('run_playtest',{revision:fixed.revision,savedTest});
    check((rerun.report as {passed:boolean}).passed && isDeepStrictEqual(rerun.savedTest,savedTest),'replay a saved test after a newer passing build');
    await call('delete_playtest',{revision:fixed.revision,savedTest});
    check(isDeepStrictEqual((await call('list_playtests',{revision:fixed.revision})).tests,[]),'test removed');
    check((await call('read_file', { path: 'icon.bin', encoding: 'base64' })).content === 'AAH/', 'binary round trip');
    check(
      statSync(join(stage, 'server.ts')).mtimeMs === original && existsSync(join(stage, 'temp.ts')),
      'unchanged source reused in place',
    );
    check(
      fixed.version === draft.version && Number(builds) === 5 && tests === 1,
      'one build per batch, no restart or retest for unchanged output',
    );
    const removed = await call('delete_file', { revision: fixed.revision, path: 'temp.ts', preview: false });
    await call('publish_game', { revision: removed.revision }, true, release);
    const before = await welcome(id);
    const event = await fetch(host + '/g/' + id + '/live');
    const stream = event.body!.getReader();
    check(new TextDecoder().decode((await stream.read()).value).includes(String(draft.version)), 'initial event');
    const clientChange = await call('edit_file', {
      revision: removed.revision,
      path: 'client.ts',
      oldText: "icon: 'heart'",
      newText: "icon: 'health_potion'",
    });
    check(clientChange.version !== draft.version && tests === 1, 'client-only build reuses the verified simulation');
    check(!existsSync(join(stage, 'temp.ts')), 'deleted source cannot leak into the next preview');
    check(new TextDecoder().decode((await stream.read()).value).includes(String(clientChange.version)), 'reload notification');
    const after = await welcome(id);
    check(
      rooms === 1 && before.seed === after.seed && after.package?.version === clientChange.version,
      'new clients get the updated package in the existing simulation',
    );
    const playing = sockets.at(-1)!;
    let sawHearts = false,
      sawGems = false;
    playing.addEventListener('message', (e) => {
      const data = String(e.data);
      if (data.includes('Hearts')) sawHearts = true;
      if (data.includes('Gems')) sawGems = true;
    });
    playing.send(JSON.stringify({ t: 'start', name: 'Builder' }));
    for (let i = 0; !sawHearts && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
    check(sawHearts, 'active player sees initial goal');
    const bad = await call(
      'edit_file',
      { revision: clientChange.revision, path: 'server.ts', oldText: "'Hearts'", newText: "'Oops" },
      true,
    );
    check(
      bad.revision !== clientChange.revision &&
        !bad.ready &&
        bad.hosting === 'last_good_build' &&
        bad.play === draft.play &&
        bad.studio === draft.studio &&
        lib.current(id)?.version === clientChange.version &&
        String(bad.problems).includes('server.ts'),
      'edits recoverable and failed builds never go live',
    );
    const good = await call('edit_file', { revision: bad.revision, path: 'server.ts', oldText: "'Oops", newText: "'Gems'" });
    check(
      good.ready && Number(tests) === 2 && (await welcome(id)).package?.version === good.version && Number(rooms) === 1,
      'compatible rule update keeps the room running',
    );
    for (let i = 0; !sawGems && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
    check(sawGems && playing.readyState === WebSocket.OPEN, 'same player sees new goal with no second start');
    await stream.cancel();
    const publish = await call('publish_game', { revision: good.revision }, false, release);
    check(lib.record(game)?.current === publish.published && !lib.record(game)?.listed, 'explicit link-only launch');
    const report = await call('game_analytics', {});
    check(report.game === game && report.version === publish.published && report.activity === null, 'an owner can inspect their release without exposing private previews');
    await call('game_analytics', {}, true, other);
    await call('open_game', {}, true, other);
    check((await call('read_scene', {})).editable, 'frame-only source edits preserve the scene editor');
    const moved = await call('update_scene', {
      revision: good.revision,
      objects: [{ id: 'bench', asset: 'Bench Tall Orchard', x: 3, y: 70, z: 2, yaw: 45, scale: 1, components: [] }],
    });
    check(
      moved.ready && (await welcome(id)).package?.version === moved.version && Number(rooms) === 2,
      'new setup replaces the preview room',
    );
    check(String((await call('read_file', { path: 'server.ts' })).content).includes('Gems'), 'scene changes preserve manual rules');
    const manual = await call('edit_file', {
      revision: moved.revision,
      path: 'server.ts',
      oldText: 'game.hud.banner(shared.title, shared.tagline);',
      newText: "game.hud.banner('Hello', shared.tagline);",
      preview: false,
    });
    check(!(await call('read_scene', {})).editable, 'custom setup locks regeneration');
    await call('update_scene', { revision: manual.revision, objects: [] }, true);
    await call('delete_draft', { revision: manual.revision });
    check(!existsSync(stage), 'deleting a draft also drops its cached sources');
    check(!lib.record(id) && lib.record(game)?.current === publish.published, 'removing a draft preserves its release');
    const copy = await call('open_game', { preview: false });
    check(String((await call('read_file', { path: 'server.ts' })).content).includes('Gems'), 'current hosted sources restored');
    const web = await post('/uploads/editor', { tool: 'preview_game', arguments: { game, revision: copy.revision } });
    check(web.ok && ((await web.json()) as { ready: boolean }).ready, 'Studio works on the same draft');
    lib.setCurrent(game, null);
    await call('publish_game', { revision: copy.revision }, true, release);
    const second = (await c.callTool({ name: 'create_game', arguments: { title: 'Sky Trail', preview: false } }))
      .structuredContent as Record<string, unknown>;
    check(
      second.game === 'sky-trail-2' && !second.play && second.hosting === 'offline' && second.studio !== draft.studio,
      'new drafts avoid collisions',
    );
    const key = { game: second.game };
    const v0 = second.revision;
    const v1 = (await call('apply_edits', { ...key, revision: v0, preview: false, edits: [
      { op: 'write', path: 'assets/marble.bin', encoding: 'base64', content: 'AAH/' },
      { op: 'write', path: 'empty.txt', content: '' },
      { op: 'write', path: 'notes.md', content: 'one\ntwo\nthree' },
    ] })).revision;
    const v2 = (await call('apply_edits', { ...key, revision: v1, preview: false, edits: [
      { op: 'move', path: 'assets/marble.bin', to: 'token.bin' },
      { op: 'write', path: 'empty.txt', content: 'filled' },
      { op: 'edit', path: 'notes.md', oldText: 'two', newText: 'Two' },
    ] })).revision;
    const list = await call('list_versions', key);
    check((list.versions as { revision: string }[]).map((v) => v.revision).join() === [v2, v1, v0].join(), 'one version per batch, newest first');
    const compare = await call('compare_version', { ...key, version: v1, revision: v2, path: 'notes.md' });
    check((compare.files as object[]).length === 4 && JSON.stringify(compare.file).includes('"old":null,"current":2,"text":"Two"'), 'compares file moves and source lines');
    check((await call('read_file', { ...key, version: v1, path: 'assets/marble.bin', encoding: 'base64' })).content === 'AAH/', 'read previous binary');
    await call('read_file', { ...key, version: v0, path: 'empty.txt' }, true);
    await call('read_file', { ...key, version: revision, path: 'server.ts' }, true);
    await call('restore_version', { ...key, revision: v0, version: v1 }, true);
    await call('restore_version', { ...key, revision: v2, version: v1, path: 'token.bin' }, true);
    const partial = await call('restore_version', { ...key, revision: v2, version: v1, path: 'empty.txt', preview: false });
    check((await call('read_file', { ...key, path: 'empty.txt' })).content === '' &&
      (await call('read_file', { ...key, path: 'notes.md' })).content === 'one\nTwo\nthree', 'recover a single empty file');
    const resetVersion = await call('restore_version', { ...key, revision: partial.revision, version: v0, preview: false });
    check(resetVersion.revision !== v0 && !(resetVersion.files as { path: string }[]).some((f) => f.path === 'token.bin'), 'restore makes a new revision');
    const restored = await call('restore_version', { ...key, revision: resetVersion.revision, version: v1 });
    check(restored.ready && (await call('read_file', { ...key, path: 'assets/marble.bin', encoding: 'base64' })).content === 'AAH/', 'recover a complete draft including models and rebuild');
    await call('delete_draft', { ...key, revision: restored.revision });
    await call('list_versions', key, true);
    game = 'shared-testing';
    const fresh = await call('create_game', { template: 'sprint', preview: false });
    const invite = async (revoke: boolean) =>
      (await post('/uploads/editor', { tool: 'invite_editor', arguments: { game, revision: fresh.revision, revoke } })).json() as Promise<{
        code: string;
      }>;
    const { code } = await invite(false);
    const joined = await other.callTool({ name: 'join_project', arguments: { code } });
    check(!joined.isError && !(joined.structuredContent as { owner: boolean }).owner, 'invited editor joins');
    const bobCookie = 'session=' + accounts.startSession(bob.id);
    const follow = async (session: string) => {
      const r = await fetch(host + '/uploads/editor/changes?presence=1&game=' + game, { headers: { cookie: session, origin: site } });
      const reader = r.body!.getReader();
      const decoder = new TextDecoder();
      let buffered = '';
      const event = async (type: string, has = '') => {
        for (;;) {
          let end = buffered.indexOf('\n\n');
          while (end < 0) {
            const packet = await reader.read();
            if (packet.done) throw Error('Missing event ' + type);
            buffered += decoder.decode(packet.value, { stream: true });
            end = buffered.indexOf('\n\n');
          }
          const part = buffered.slice(0, end);
          buffered = buffered.slice(end + 2);
          if (part.includes(type) && part.includes(has)) return part.split('data: ').at(-1)!;
        }
      };
      return { reader, event, key: await event('event: seat') };
    };
    const aliceHere = await follow(cookie), bobHere = await follow(bobCookie);
    const active = await aliceHere.event('event: editors', 'Bob');
    check(!active.includes(bobHere.key) && !active.includes('cursor') && !active.includes(bob.id), 'private seat, cursor initially hidden');
    const sendCursor = async (session: string, cursor: object | null) =>
      fetch(host + '/uploads/editor/cursor', {
        method: 'POST', headers: { cookie: session, origin: site, 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: bobHere.key, cursor }),
      });
    const location = { revision: fresh.revision, path: 'client.ts', line: 17, column: 2, text: 'unsaved' };
    check(!(await sendCursor(cookie, location)).ok, 'one editor cannot move another editor’s cursor');
    check(!(await sendCursor(bobCookie, { ...location, path: 'absent.ts' })).ok, 'cursor restricted to a file in this revision');
    check((await sendCursor(bobCookie, location)).ok, 'editor shares a cursor');
    const row = await aliceHere.event('event: editors', 'client.ts');
    check(row.includes('"line":17') && !row.includes('unsaved'), 'only location is shared');
    check((await sendCursor(bobCookie, null)).ok && !(await aliceHere.event('event: editors', 'Bob')).includes('cursor'), 'stop sharing');
    await call('delete_draft', { revision: fresh.revision }, true, other);
    await call('publish_game', { revision: fresh.revision }, true, other);
    const scene = await call('read_scene', {}, false, other);
    check(scene.editable, 'shared scene readable');
    const change = await call(
      'update_scene',
      {
        revision: fresh.revision,
        objects: [{ id: 'tree', asset: 'Oak Tall Orchard', x: 2, y: 70, z: 2, scale: 1, yaw: 90, components: [] }],
        preview: false,
      },
      false,
      other,
    );
    check((await call('read_scene', {})).revision === change.revision, 'same shared revision');
    await call('list_versions', {}, true, other);
    await call('read_file', { path: 'server.ts', version: fresh.revision }, true, other);
    await call('restore_version', { revision: change.revision, version: fresh.revision }, true, other);
    check((await call('list_versions', {})).versions instanceof Array, 'owner can review shared edits');
    await invite(false).then((result) => check(!result.code, 'stale invite rejected'));
    const rev = await post('/uploads/editor', { tool: 'invite_editor', arguments: { game, revision: change.revision, revoke: true } });
    check(rev.ok, 'revoke editing');
    check(await bobHere.event('data: stopped') === 'stopped', 'revocation closes the presence stream');
    check(!(await sendCursor(bobCookie, location)).ok, 'revocation ends cursor sharing');
    await aliceHere.reader.cancel();
    await bobHere.reader.cancel();
    await call('list_files', {}, true, other);
    const reset = await call('update_scene', { revision: change.revision, objects: [], preview: false });
    check((await call('read_scene', {})).revision === reset.revision, 'scene reset');
    const makeBench = { op: 'add', object: { id: 'seat', asset: 'Bench Tall Orchard', x: 1, y: 70, z: 2 } };
    const beforeObjects = await call('list_files', {});
    await call('edit_objects', { revision: reset.revision, edits: [makeBench, makeBench], preview: false }, true);
    check((await call('list_files', {})).revision === beforeObjects.revision, 'object edits roll back as a batch');
    const seats = await call('edit_objects', {
      revision: reset.revision, preview: false, edits: [
        makeBench, { op: 'duplicate', id: 'seat', as: 'extra', changes: { x: -2 } },
        { op: 'update', id: 'seat', changes: { yaw: 45 } },
      ],
    });
    const placed = (await call('read_scene', {})).objects as { id: string; yaw: number; x: number; scale: number }[];
    check(placed.length === 2 && placed[0].yaw === 45 && placed[0].scale === 1 &&
      placed[1].id === 'extra' && placed[1].x === -2 && placed[1].yaw === 0, 'partial changes and duplicate affect just their IDs');
    await call('edit_objects', { revision: reset.revision, preview: false, edits: [makeBench] }, true);
    await call('edit_objects', { revision: seats.revision, preview: false, edits: [{ op: 'update', id: 'extra', changes: { scale: 44 } }] }, true);
    const emptyScene = await call('edit_objects', { revision: seats.revision, preview: false,
      edits: [{ op: 'remove', id: 'extra' }, { op: 'remove', id: 'seat' }] });

    // A creator can prototype privately, save a reusable model and ship a self-contained scene.
    const pack = (await request('asset_pack_guide', { example: 'starter' })).body.pack as AssetPack;
    {
      const id = 'single-pack';
      const input = { ...pack, id };
      const token = await grant.packAccess(id);
      const create = await open(token);
      check((await create.listTools()).tools.map(t => t.name).join() === 'upload_asset_pack', 'new pack approval only allows creation');
      await request('upload_asset_pack', { pack }, true, create);
      const saved = (await request('upload_asset_pack', { pack: input }, false, create)).body;
      check(!accounts.editorToken(token), 'the server closes a successful grant');
      const packRevision = String(saved.packRevision);
      const key = await grant.packAccess(id, packRevision);
      const revise = await open(key, new URL('?schemas=full', endpoint));
      check((await revise.listTools()).tools.map(t => t.name).sort().join() === 'read_asset_pack,upload_asset_pack', 'update excludes game tools and other packs');
      await request('read_asset_pack', { id }, true, revise);
      await request('read_asset_pack', { id: 'other', source: true }, true, revise);
      await request('read_asset_pack', { id, source: true }, false, revise);
      await request('upload_asset_pack', { pack: input }, true, revise);
      await request('upload_asset_pack', { pack: input, packRevision: '000000000000000000000000' }, true, revise);
      const current = (await request('upload_asset_pack', { pack: input, packRevision })).body;
      await request('read_asset_pack', { id, source: true }, true, revise);
      await request('upload_asset_pack', { pack: input, packRevision: current.packRevision }, true, revise);
      await request('upload_asset_pack', { pack: input, packRevision }, true, revise);
      await request('delete_asset_pack', { id, packRevision: current.packRevision });
      grant.disconnect(key);
      check(!accounts.editorToken(key) && accounts.editorToken(grant.access), 'disconnect only the stale pack grant');
    }
    for (const [section, query] of [['hands', 'firstPerson.attachment('], ['tides', 'function seaMarks('], ['park', 'function parkTree('], ['playtests', 'capture_preview']]) {
      const info = await request('read_api', { section, query });
      check(String(info.body.text).includes(query), 'local assistant can read ' + section);
    }
    const guide = await request('read_api', { section: 'style_guide', query: 'silhouette' });
    check(String(guide.body.text).includes('optional'), 'creator guidance is available independently of uploads');
    for (const [section, path] of [['glb_example', 'scripts/orrery.mjs'], ['upload_helper', 'scripts/assets.mjs']]) {
      const { body } = await request('read_api', { section });
      check(body.text === readFileSync(path, 'utf8'), 'MCP supplies the entire ' + path + ' without a checkout');
    }
    const packId = { id: pack.id };
    const light = pack.assets[0];
    check(pack.id === 'quay' && light.id === 'light', 'MCP gives assistants the worked example');
    const { body: sheet, content } = await request('preview_asset_pack', { pack, view: 'back', finish: 'Festival' });
    const image = Array.isArray(content) && content.find((item) => item.type === 'image');
    check(image?.mimeType === 'image/png' && image.data.startsWith('iVBORw0KGgo'), 'MCP returns a PNG thumbnail sheet');
    check(
      sheet.view === 'back' && sheet.finish === 'Festival' && Array.isArray(sheet.assets) &&
        sheet.assets[0]?.key === 'quay/light Festival' && sheet.assets[0].metres.join(',') === '0.75,1.5,0.75' &&
        sheet.assets[0].warnings.length === 0,
      'preview includes placement key and real dimensions',
    );
    const invalid = { ...pack, assets: [{ ...light, boxes: [[0, 0, 0, 65, 1, 1, 'wood']] }] };
    await request('upload_asset_pack', { pack: invalid }, true);
    const proposed = {
      pack, pose: 'all',
      hands: [{ hand: 'left', asset: 'quay/light Coast' }, { hand: 'right', asset: 'quay/light Festival' }],
    };
    const tryPack = await request('preview_hands', proposed);
    {
      const sample = (await request('asset_pack_guide', { example: 'parcel' })).body;
      check(sample.open === site + '/?studio=example&pack=parcel', 'share a public example without a token or draft ID');
      const post = sample.pack as AssetPack;
      const parcel = { hand: 'left', asset: 'post/parcel Harbor' };
      const first = (await request('preview_hands', { pack: post, hands: [parcel], pose: 'all' })).body;
      check(Array.isArray(first.hands) && first.hands.length === 1 && first.hands[0].mount === 'both', 'a parcel fits on both palms');
      const hands = [{ ...parcel, mount: 'both' }];
      const fit = (await request('preview_hands', { pack: post, hands, image: false, fit: true })).body;
      deepStrictEqual(first.hands, fit.hands);
      await request('preview_hands', { pack: post, hands: [...hands, { ...parcel, hand: 'right' }] }, true);
      const { packRevision } = (await request('upload_asset_pack', { pack: post })).body;
      const saved = (await request('save_hand_fit', {
        pack: post.id, id: 'parcel', packRevision, fit: { ...post.assets[0].handFit, span: 0.28 },
      })).body;
      const test = (await request('preview_hands', { hands: [parcel], image: false })).body;
      check(Array.isArray(test.hands) && test.hands[0].span === 0.28, 'saved spacing survives reloading a private pack');
      await request('delete_asset_pack', { id: post.id, packRevision: saved.packRevision });
    }
    const comparison = await request('preview_asset_pack', { pack, reference:'light', view:'side', scale:2 });
    check(comparison.body.asset === 'quay/light Harbor' && Array.isArray(comparison.body.metres) &&
      comparison.body.metres.join(',') === '1.5,3,1.5' && Number(comparison.body.heightRatio) > 1 &&
      Array.isArray(comparison.content) && comparison.content.some(c => c.type === 'image'), 'compare a proposed asset to the shared avatar');
    for(const query of [{scale:2},{view:'side'},{reference:'missing'},{reference:'light',prefab:'door'},{reference:'light',scale:4}])
      await request('preview_asset_pack', {pack,...query}, true);
    check(tryPack.body.saved === false && tryPack.body.pack === pack.id &&
      Array.isArray(tryPack.body.frames) && tryPack.body.frames.length === 3 &&
      Array.isArray(tryPack.content) && tryPack.content.some(c => c.type === 'image'), 'try both hands on unsaved art');
    await request('preview_hands', { ...proposed, game }, true);
    await request('preview_hands', { ...proposed, pack: invalid }, true);
    await request('preview_hands', { pack }, true);
    await request('preview_hands', { packRevision: 'bad000000000000000000000' }, true);
    const packs = async (client = c) => (await request('list_asset_packs', {}, false, client)).body.packs as { id: string }[];
    check(!(await packs()).length, 'preview and invalid upload leave library empty');
    const saved = (await request('upload_asset_pack', { pack })).body;
    const firstPack = { ...packId, packRevision: saved.packRevision };
    await request('preview_asset_pack', packId, true, other);
    check((await request('preview_asset_pack', packId)).body.id === pack.id, 'preview a saved pack without resending its files');
    check((await packs())[0]?.id === pack.id && !(await packs(other)).length, 'only owner sees private pack');
    check(!names.includes('buy_market_pack') && !names.includes('publish_asset_pack') && names.includes('get_market_pack'),
      'standard editor tokens cannot spend or publish');
    const forSale = { ...firstPack, price: 0, description: 'Lamps by the shore', confirmRights: true };
    await request('publish_asset_pack', { ...forSale, confirmRights: false }, true, release);
    await request('publish_asset_pack', forSale, true, other);
    const shared = (await request('publish_asset_pack', forSale, false, release)).body;
    const ticket = { listing: shared.listing, version: shared.version };
    const shelf = (await request('browse_asset_market', { search: 'SHORE' }, false, other)).body;
    check(Array.isArray(shelf.packs) && shelf.packs.length === 1 && shelf.packs[0].open.includes('?studio=market') &&
      !JSON.stringify(shelf).includes('boxes') && !JSON.stringify(shelf).includes(String(saved.packRevision)),
      'search includes a deep link and no source material or private revision');
    const photo = (await request('preview_market_pack', ticket, false, other)).content;
    check(Array.isArray(photo) && photo.some((i) => i.type === 'image'), 'MCP pack preview');
    const copyTo = { ...ticket, saveAs: 'shore' };
    const acquired = (await request('get_market_pack', copyTo, false, other)).body;
    check(acquired.id === 'shore' && acquired.packRevision !== saved.packRevision &&
      (await request('get_market_pack', copyTo, false, other)).body.packRevision === acquired.packRevision,
      'free copy is idempotent and gets a separate revision');
    await request('publish_asset_pack', { ...forSale, id: 'shore', packRevision: acquired.packRevision }, true, other);
    await request('unlist_asset_pack', ticket, true, other);
    await request('unlist_asset_pack', ticket, false, release);
    const afterHide = (await request('browse_asset_market', {}, false, other)).body;
    check(Array.isArray(afterHide.packs) && !afterHide.packs.length, 'owner unlisted the public copy');
    check(!!(await request('get_market_pack', copyTo, false, other)).body.existing, 'original copy survives removal');
    await request('read_asset_pack', packId, true, other);
    await request('delete_asset_pack', firstPack, true, other);
    const loadedPack = (await request('read_asset_pack', packId)).body;
    check(loadedPack.packRevision === saved.packRevision && isDeepStrictEqual(loadedPack.pack, pack), 'reusable pack round trips');
    await request('upload_asset_pack', { pack: { ...pack, name: 'Replacement' } }, true);
    const place = [{ id: 'pier-1', asset: 'light', x: 1, y: 70, z: 2, yaw: 90, finish: 'Festival' }];
    await call('install_asset_pack', { ...firstPack, revision: change.revision, place }, true);
    const installed = await call('install_asset_pack', { ...firstPack, revision: emptyScene.revision, place });
    check(
      installed.ready && (await welcome(String(installed.previewId))).package?.version === installed.version,
      'install builds a playable preview with the custom object',
    );
    const replacement = { ...pack, assets: [{ ...light, name: 'New light' }] };
    const resaved = (await request('upload_asset_pack', { pack: replacement, packRevision: saved.packRevision })).body;
    const pinned = (await request('read_asset_pack', { id: 'shore' }, false, other)).body;
    check((pinned.pack as AssetPack).assets[0].name === light.name, 'market copy is independent of the author’s private edits');
    const latest = { ...packId, packRevision: resaved.packRevision };
    check(latest.packRevision !== firstPack.packRevision, 'model edits advance the library revision');
    await request('upload_asset_pack', { pack, packRevision: saved.packRevision }, true);
    await request('delete_asset_pack', firstPack, true);
    await call('install_asset_pack', { ...firstPack, revision: installed.revision, preview: false }, true);
    const refreshed = await call('install_asset_pack', { ...latest, revision: installed.revision, preview: false });
    await request('delete_asset_pack', latest);
    check(!(await packs()).length, 'library copy removed');
    const snapshot = await call('read_scene', { includePacks: true });
    check(
      snapshot.revision === refreshed.revision && Array.isArray(snapshot.objects) && snapshot.objects.length === 1 &&
        snapshot.objects[0].asset === 'quay/light Festival' && snapshot.objects[0].yaw === 90 &&
        Array.isArray(snapshot.packs) && snapshot.packs[0]?.assets[0].name === 'New light',
      'refresh keeps placement and finish, game snapshot survives deletion',
    );
    const kept = await call('update_scene', { revision: refreshed.revision, objects: snapshot.objects, preview: false });

    // Drive the standalone helper against this temporary server. The assistant only needs the summary.
    const glb = 'src/games/arena/monsters/models/bat.glb';
    {
      const helper = async (...args: string[]) => {
        const { stdout } = await promisify(execFile)(process.execPath, [
          'scripts/assets.mjs', ...args, '--upload', endpoint.href,
        ], { env: { BLOCKYARD_EDITOR_TOKEN: token } });
        check(!stdout.includes(token) && stdout.length < 1024, 'only the compact CLI summary goes to the assistant');
        return JSON.parse(stdout);
      };
      const id = 'sky-mail';
      const original = await helper('src/platform/studio/model/airmail.json', glb, '--id', id, '--animation', 'bat=idle');
      const snapshot = async () => (await request('read_asset_pack', { id })).body.pack as AssetPack;
      const before = await snapshot();
      const extend = ['--extend', id, '--revision', original.packRevision];
      const ball = 'src/games/blockjam/models/ball.glb';
      const hoop = 'src/games/blockjam/models/hoop.glb';
      await rejects(helper(...extend, '--replace', 'bat=' + ball), /no such animation/);
      const added = await helper(...extend, hoop);
      await rejects(helper(...extend, '--name', 'Old version'), /Pack changed/);
      const next = await snapshot();
      check(isDeepStrictEqual(next.models?.slice(0, before.models?.length), before.models) &&
        isDeepStrictEqual(next.prefabs, before.prefabs), 'adding a local GLB preserves original bytes, editable designs and interactions');
      const replaced = await helper('--extend', id, '--revision', added.packRevision,
        '--replace', 'bat=' + ball, '--animation', 'bat=');
      const after = await snapshot();
      const updated = after.models?.find(m => m.id === 'bat');
      check(updated?.glb === readFileSync(ball).toString('base64') && !updated.animation &&
        isDeepStrictEqual(after.models?.filter(m => m.id !== 'bat'), next.models?.filter(m => m.id !== 'bat')),
        'update only the selected GLB and preserve all unrelated files');
      await request('delete_asset_pack', { id, packRevision: replaced.packRevision });
    }
    const local = join(root, 'museum.json');
    const { stdout } = await promisify(execFile)(process.execPath, [
      'scripts/assets.mjs', 'src/platform/api/harbor.json', glb, '--id', 'museum', '--animation', 'bat=idle',
      '--out', local, '--upload', endpoint.href,
    ], { env: { BLOCKYARD_EDITOR_TOKEN: token } });
    const summary = JSON.parse(stdout);
    check(summary.id === 'museum' && summary.assets.length === 4 && !stdout.includes(token) && stdout.length < 1024, 'compact CLI result');
    const model = JSON.parse(readFileSync(local, 'utf8')).models[0];
    check(model.animation === 'idle' && Buffer.from(model.glb, 'base64').equals(readFileSync(glb)), 'original GLB in local pack');
    const compact=(await request('read_asset_pack',{id:summary.id,source:true})).body;
    const reference={pack:compact.pack,packRevision:compact.packRevision};
    check(JSON.stringify(reference).includes('"@bat"') && !JSON.stringify(reference).includes(model.glb), 'compact source references the original GLB');
    await request('preview_asset_pack',reference);
    const measure = { ...reference, reference:'bat', image:false };
    const scaleCheck = (await request('preview_asset_pack',measure)).body;
    check(scaleCheck.asset === 'museum/bat' && !scaleCheck.image && Array.isArray(scaleCheck.metres) &&
      !JSON.stringify(scaleCheck).includes(model.glb), 'inspect dimensions of a private GLB without transmitting its contents');
    await request('preview_asset_pack', measure, true, other);
    await request('preview_asset_pack', {...measure, packRevision:'bad000000000000000000000'}, true);
    const fromSource = { ...reference, hands: [{ hand:'left', asset:'museum/bat' }], image:false };
    const uncommitted = (await request('preview_hands', fromSource)).body;
    check(uncommitted.saved === false && !uncommitted.image && Array.isArray(uncommitted.hands), 'inspect a GLB by reference before saving');
    await request('preview_hands', fromSource, true, other);
    await request('preview_hands', {...fromSource, packRevision:'bad000000000000000000000'}, true);
    await request('preview_hands', {...proposed, hands:fromSource.hands}, true);
    await request('preview_asset_pack',{pack:reference.pack},true);
    await request('preview_asset_pack',reference,true,other);
    await request('preview_asset_pack',{...reference,packRevision:'bad000000000000000000000'},true);
    const mixed = await call('install_asset_pack', {
      revision: kept.revision, id: summary.id, packRevision: summary.packRevision,
      place: [{ id: 'resident', asset: 'bat', x: 8, y: 70, z: 3 }],
    });
    check(mixed.ready && (await welcome(String(mixed.previewId))).package?.version === mixed.version, 'mixed scene loads in a room');
    const file = await call('read_file', { path: 'packs/museum/bat.glb', encoding: 'base64', limit: 262144 });
    check(file.content === model.glb && file.next === null, 'draft retains the original bytes after the build');
    const copySource = { pack: 'museum', id: 'bat', finish: 'Harbor' };
    await request('preview_voxel_copy', copySource, true, other);
    const privateCopy = (await request('preview_voxel_copy', { ...copySource, image: false, includeDesign: false })).body;
    check(
      privateCopy.packRevision === summary.packRevision && !('design' in privateCopy) && !('image' in privateCopy),
      'measure the private model without source or image',
    );
    const candidate = await request('preview_voxel_copy', { game, ...copySource });
    const batDesign = candidate.body.design as { id: string; finish: string };
    check(
      candidate.body.revision === mixed.revision &&
        batDesign.id === 'bat-vox' &&
        batDesign.finish === copySource.finish &&
        Number(candidate.body.boxes) <= 256 &&
        Array.isArray(candidate.content) &&
        candidate.content.some((c) => c.type === 'image'),
      'preview a separate editable design from an installed compressed model',
    );
    const createCopy = { pack: 'museum', revision: mixed.revision, createOnly: true, preview: false };
    await call('update_model', { ...createCopy, design: { ...batDesign, id: 'bat' } }, true);
    await call('update_model', { ...createCopy, createOnly: false, design: batDesign }, true);
    const copied = await call('update_model', { ...createCopy, design: batDesign });
    await call('update_model', { ...createCopy, revision: copied.revision, design: batDesign }, true);
    check(
      (await call('read_file', { path: 'packs/museum/bat.glb', encoding: 'base64', limit: 262144 })).content === model.glb &&
        isDeepStrictEqual((await call('read_model', { pack: 'museum', id: batDesign.id })).design, batDesign),
      'createOnly adds a sculptable model and preserves the animated original',
    );
    const hands = [
      { hand: 'left', mount: 'support', asset: 'museum/bat', scale: .25 },
      { hand: 'right', mount: 'handle', asset: 'quay/light Coast', scale: .26, angle: [-12, 0, 6] },
    ];
    {
      const query = { hands: [{ hand: 'left', asset: 'museum/bat' }], pose: 'all', portrait: true, gloves: 'padded' };
      const test = await request('preview_hands', query);
      check(Array.isArray(test.content) && test.content.some(c => c.type === 'image'), 'private GLB on a hand before install');
      check(Array.isArray(test.body.frames) && test.body.frames.length === 3 && test.body.aspect === '9:16', 'all three motions on a phone');
      check(Array.isArray(test.body.hands) && test.body.hands[0].scale > 0 && !!test.body.hands[0].mount, 'ready-to-apply placement');
      await request('preview_hands', query, true, other);
      await request('preview_hands', { ...query, game }, true, other);
      await call('preview_hands', { hands: [hands[0],hands[0]] }, true);
      const fitted = await call('preview_hands', { hands, image: false });
      check(fitted.revision === copied.revision && !fitted.image && Array.isArray(fitted.hands) &&
        fitted.hands[0].scale === 0.25 && fitted.hands[1].angle[0] === -12, 'preview respects authored fits and leaves revision alone');
      const estimate = await call('preview_hands', { hands, fit: true, image: false });
      check(Array.isArray(estimate.hands) && estimate.hands[1].mount === 'handle' && estimate.hands[1].scale !== hands[1].scale, 'refit an explicit mount');
      const save = { pack: 'museum', id: 'bat', packRevision: summary.packRevision, fit: { mount: 'palm', scale: .17, offset: [1,0,0] } };
      await request('save_hand_fit', save, true, other);
      await request('save_hand_fit', { ...save, id: 'missing' }, true);
      await request('save_hand_fit', { ...save, fit: { ...save.fit, offset: [129,0,0] } }, true);
      const saved = (await request('save_hand_fit', save)).body;
      check(saved.packRevision !== save.packRevision, 'pack fit has its own revision');
      await request('save_hand_fit', save, true);
      const preset = (await request('preview_hands', { hands: query.hands, image: false })).body;
      check(Array.isArray(preset.assets) && preset.assets[0].fit === 'pack' && Array.isArray(preset.hands) &&
        preset.hands[0].mount === 'palm' && preset.hands[0].scale === .17, 'preview defaults to the library placement');
      const installedHand = await call('preview_hands', { hands: query.hands, image: false });
      check(Array.isArray(installedHand.assets) && installedHand.assets[0].fit === 'choose', 'installed copy stays independent');
      const clear = (await request('save_hand_fit', { ...save, packRevision: saved.packRevision, fit: null })).body;
      const oldPack = (await request('read_asset_pack', { id: 'museum', source: true })).body;
      check(oldPack.packRevision === clear.packRevision && isDeepStrictEqual(oldPack.pack, compact.pack), 'remove just the pack fit');
      check(catalog.find(t=>t.name==='preview_hands')?.annotations?.readOnlyHint, 'MCP previews are read-only');
    }
    await call('configure_hands', { revision: kept.revision, hands }, true);
    await call('configure_hands', { revision: copied.revision, hands: [hands[0], hands[0]] }, true);
    const bind = await call('configure_hands', { revision: copied.revision, hands });
    check(bind.ready && (await welcome(String(bind.previewId))).package?.version === bind.version, 'voxel and GLB attachments build and host');
    const equipped = await call('read_scene', {});
    check(isDeepStrictEqual((await call('preview_hands',{ image:false })).hands,equipped.hands), 'default preview reads the installed hands');
    check(Array.isArray(equipped.hands) && equipped.hands.length === 2 && equipped.hands[0].asset === hands[0].asset, 'read installed hand props');
    const gameClient = String((await call('read_file', { path: 'client.ts' })).content);
    check(gameClient.includes('bat.glb?url') && gameClient.includes('firstPerson.attachment('), 'imports in client entry');
    await call('update_scene', { revision: bind.revision, objects: [], packs: [], preview: false }, true);
    const manualClient = await call('edit_file', { revision: bind.revision, path: 'client.ts',
      oldText: 'figures.humanoid()', newText: 'figures.humanoid() /* keep this */', preview: false });
    const stripped = await call('configure_hands', { revision: manualClient.revision, hands: [] });
    const rewritten = String((await call('read_file', { path: 'client.ts' })).content);
    check(stripped.ready && !rewritten.includes('heldLeft') && rewritten.includes('/* keep this */'), 'clear props, preserve other client edits');
    const customHands = await call('edit_file', { revision: stripped.revision, path: 'client.ts', oldText: '...firstPerson.standard(),',
      newText: '...firstPerson.standard({ hands: "single" }),', preview: false });
    await call('configure_hands', { revision: customHands.revision, hands }, true);
    check((await call('read_scene', {})).revision === customHands.revision, 'never overwrite a custom hand setup');
    {
      const target = { pack: 'river', id: 'cloud-koi' };
      const { design } = (await request('read_model', { example: 'koi' })).body;
      const poses = await request('preview_model', { design });
      const sculpt = [{part:'body',tool:'paint',paint:'#47b3b3',from:[2,9,12],to:[2,11,12],mirror:{axis:'x',plane:0}}];
      const edit = await request('preview_model',{design,sculpt,time:0});
      check(Array.isArray(edit.content) && edit.content.some(c=>c.type==='image') &&
        Number(edit.body.changedCells)>0 && !isDeepStrictEqual(edit.body.design,design),'sculpt a mirrored stripe and return source with preview');
      await request('preview_model',{design,sculpt:[...sculpt,{...sculpt[0],part:'missing'}]},true);
      await request('preview_model',{design,sculpt:[{...sculpt[0],paint:'#zzzzzz'}]},true);
      check(Array.isArray(poses.content) && poses.content.some(c => c.type === 'image') && (poses.body.times as number[]).length === 4 && !('image' in poses.body),
        'MCP animation sheet includes four poses without duplicating the image');
      await request('preview_model', { design, time: -1 }, true);
      await request('preview_model', { design, example: 'koi' }, true);
      const first = (await request('save_model', { pack: target.pack, design })).body;
      check(first.key === 'river/cloud-koi' && first.animated, 'save animated GLB directly into a private pack');
      const sourcePack=(await request('read_asset_pack',{id:target.pack,source:true})).body.pack;
      check(!JSON.stringify(sourcePack).includes('"glb"') && JSON.stringify(sourcePack).includes('"design"'), 'compact source contains the editable design');
      const rebuiltPack=await request('preview_asset_pack',{pack:sourcePack});
      check(rebuiltPack.body.illustrated==='cloud-koi' && Array.isArray(rebuiltPack.content) && rebuiltPack.content.some(c=>c.type==='image'),
        'directly preview the whole model source pack');
      {
        const game = 'airmail-hill';
        const { pack, tryIt } = (await request('asset_pack_guide', { example: 'airmail' })).body;
        const { template, instances, plan } = tryIt as { template: string; instances: object[]; plan: object };
        const combined = await request('preview_asset_pack', { pack, prefab: 'delivery' });
        check(!combined.body.omitted && !JSON.stringify(pack).includes('"glb"') && Array.isArray(combined.content) &&
          combined.content.some(c => c.type === 'image'), 'render the animated courier and lighthouse together from source');
        const created = await call('create_game', { game, template, preview: false });
        const { id, packRevision } = (await request('upload_asset_pack', { pack })).body;
        const installed = await call('install_asset_pack', { game, revision: created.revision, id, packRevision, instances });
        const result = await call('playtest_game', { game, revision: installed.revision, ...plan });
        const report = result.report as { passed: boolean; checks: unknown[] };
        check(report.passed && report.checks.length === 12, 'the guide runs both dialogue paths and confirms delivery by one player in a fresh draft');
        const glb = { game, asset: id + '/clover', actor: { model: { clips: { wave: 'Greet', walk: 'Hop' } } } };
        const walk = await request('preview_actor', { ...glb, pose: 'walk' });
        const guide = await request('preview_actor', { ...glb, pose: 'wave' });
        const source = { game, pack: id, id: 'clover' };
        const motion = await request('preview_model', { ...source, clip: 'Greet' });
        check(walk.body.motion === 'Hop' && walk.body.clip === 'Hop' && walk.body.duration === 0.65 &&
          guide.body.clip === 'Greet' && guide.body.duration === 1.6 &&
          (motion.body.animations as string[]).includes('Chirp'), 'MCP renders the exact slot and duration in an installed pack');
        await request('preview_model', { ...source, clip: 'Hop', time: 0.8 }, true);
        await request('preview_model', { ...source, clip: 'Missing' }, true);
        await request('delete_asset_pack', { id, packRevision });
      }
      const fishPreview={asset:'river/cloud-koi',pose:'wave',actor:{name:'Sol',model:{width:0.55,height:0.85,clips:{wave:'Loop'}}}};
      const animal=await request('preview_actor',fishPreview);
      check(animal.body.motion==='Loop'&&animal.body.packRevision===first.packRevision&&Array.isArray(animal.content)&&animal.content.some(c=>c.type==='image'),
        'preview private pack character and its named gesture');
      await request('preview_actor',fishPreview,true,other);
      await request('preview_actor',{...fishPreview,actor:{model:{clips:{wave:'Not here'}}}},true);
      await request('read_model', target, true, other);
      await request('save_model', { pack: target.pack, design }, true);
      const copy = (await request('read_model', target)).body;
      const fromPack=await request('preview_model',{...target,sculpt});
      check(isDeepStrictEqual(fromPack.body.design,edit.body.design) &&
        isDeepStrictEqual((await request('read_model',target)).body,copy),'previewing strokes on a saved pack is read-only');
      check(isDeepStrictEqual(copy.design, design) && copy.packRevision === first.packRevision && !JSON.stringify(copy).includes('glb'),
        'read editable JSON without transferring model bytes');
      const { design: mill } = (await request('read_model', { example: 'mill' })).body;
      const save = { pack: target.pack, design: mill, packRevision: first.packRevision };
      const second = (await request('save_model', save)).body;
      await request('save_model', save, true);
      const preview = await request('preview_model', { ...target, view: 'side', time: 0 });
      check((preview.body.times as number[]).length === 1 && preview.body.id === 'cloud-koi', 'saving another model retains its neighbour');
      const game='lily-lake';
      const created = await call('create_game',{game,template:'hunt',preview:false});
      const planted=await call('install_asset_pack',{game,revision:created.revision,id:target.pack,packRevision:second.packRevision,
        place:[{id:'pond',asset:target.id,x:1,y:71,z:-4}],preview:false});
      const opening=(await request('read_model',{game,...target})).body;
      const installedNpc=await request('preview_actor',{game,...fishPreview,image:false});
      check(installedNpc.body.revision===planted.revision && installedNpc.body.idle==='Loop' &&
        !('glb' in installedNpc.body), 'inspect animation bindings for an installed character');
      await request('preview_actor',{game,...fishPreview},true,other);
      check(opening.revision===planted.revision && isDeepStrictEqual(opening.placements,['pond']), 'inspect the actual draft copy and placements');
      await request('read_model',{game,...target},true,other);
      const nextDesign={...design as object,name:'Golden koi',duration:4};
      const change={game,pack:target.pack,revision:planted.revision,design:nextDesign};
      await request('update_model',{...change,design:{...nextDesign,id:'missing'}},true);
      const updated=(await request('update_model',change)).body;
      check(updated.ready && !!updated.play,'the hosted game refreshes from a single model edit');
      await request('update_model',change,true);
      check(isDeepStrictEqual((await request('read_model',{game,...target})).body.design,nextDesign),'edit the game copy');
      check(isDeepStrictEqual((await request('read_model',target)).body.design,design),'library stays pinned');
      await request('delete_asset_pack', { id: target.pack, packRevision: second.packRevision });
    }
    {
      const game = 'aurora-crossing';
      const guide = await request('read_api', { section: 'courses', query: 'configure_course' });
      check(guide.body.found && names.includes('configure_course'), 'MCP exposes course authoring');
      const newCourse = await call('create_game', { game, template: 'jumps',
        course: { theme: 'midnight', count: 6, palette: { paint: '#C083F0' } }, preview: false });
      const scene = await call('read_scene', { game });
      check(scene.courseEditable && (scene.points as unknown[]).length === 6, 'editable generated course with resolved tile coordinates');
      const modified = await call('edit_file', { game, revision: newCourse.revision, path:'server.ts', preview:false,
        oldText:'// Add live rules here.', newText:'// My live rules.' });
      const points = [0,2,2,0,-2,-1].map((x,i)=>({x,z:-(i+1)*5}));
      await call('configure_course',{game,revision:newCourse.revision,course:{points}},true);
      await call('configure_course',{game,revision:modified.revision,course:{points:[{x:4,z:-5},...points.slice(1)]}},true);
      const updated = await call('configure_course',{game,revision:modified.revision,course:{points,scenery:'course',time:0}});
      check(updated.ready && !!updated.play, 'custom course built, tested and hosted');
      const resolved = await call('read_scene',{game});
      check(isDeepStrictEqual(resolved.points,points) && isDeepStrictEqual(resolved.objects,scene.objects), 'keep authored layout and objects');
      const map = String((await call('read_file',{game,path:'shared.ts'})).content);
      const logic = String((await call('read_file',{game,path:'server.ts'})).content);
      check(map.includes('#c083f0') && map.includes('"time": 0') && logic.includes('My live rules.'), 'changes preserve palette and source');
      const reset = await call('update_scene',{game,revision:updated.revision,objects:resolved.objects,course:{points:null,palette:null},preview:false});
      check(isDeepStrictEqual((await call('read_scene',{game})).points,scene.points),'scene editor restores default track');
      const handEdited = await call('edit_file', {game,revision:reset.revision,path:'shared.ts',preview:false,
        oldText:'// Edit the route here.', newText:'// A custom map.'});
      check(!(await call('read_scene',{game})).courseEditable,'custom map read-only in the visual editor');
      await call('configure_course',{game,revision:handEdited.revision,course:{theme:'meadow'}},true);
      check((await call('read_scene',{game})).revision===handEdited.revision,'custom map protected');
    }
    {
      const game='lantern-garden';
      const guide = await request('read_api', { section:'logic',query:'set_logic' });
      check(guide.body.found && names.includes('set_logic'),'MCP exposes dialogue and HUD authoring');
      const objects=[{id:'star',asset:'Crystal Classic Coast',x:-4.5,y:70,z:-5,yaw:0,scale:.7,components:[{type:'Pickup',value:4}]}];
      const nodes=[{id:'found',type:'collect',object:'star',next:'score'},{id:'score',type:'add',key:'stars',scope:'team',value:1}];
      const minimal=objects.map(({yaw,...o})=>o);
      const initial=await call('create_game',{game,template:'hunt',objects:minimal,logic:{nodes},preview:false});
      const first=await call('read_scene',{game});
      check(isDeepStrictEqual(first.logic,{nodes}),'complete initial rule graph');
      const edit=await call('edit_file',{game,revision:initial.revision,path:'server.ts',oldText:'// Add live rules here.',newText:'// Count only blue stars.',preview:false});
      await call('set_logic',{game,revision:initial.revision,logic:{nodes:[]}},true);
      await call('edit_objects',{game,revision:edit.revision,edits:[{op:'remove',id:'star'}]},true);
      await call('set_logic',{game,revision:edit.revision,logic:{nodes:[{id:'x',type:'delay',next:'x'}]}},true);
      const graph={nodes:[...nodes,{id:'ask',type:'choice',title:'First star',text:'Next level?',pos:[40,50]}],
        panels:[{title:'Found',key:'stars',scope:'team',style:'meter',goal:8}]};
      const example = (text: unknown, contains: string) => {
        const block = String(text).split('```json').slice(1).map(part=>part.split('```')[0]).find(part=>part.includes(contains));
        if (!block) throw Error('Missing example with '+contains);
        return JSON.parse(block) as Record<string, unknown>;
      };
      const teams=(await request('read_api',{section:'teams'})).body.text;
      await request('preview_actor',example(teams,'"jerseyNumber"'));
      const manual=(await request('read_api',{section:'actors'})).body.text;
      await request('preview_actor',example(manual,'"routine"'));
      const [updated, parallel] = await Promise.all([
        call('set_logic',{game,revision:edit.revision,logic:graph}),
        call('create_game',{...example(manual,'Lantern Hill'),game:'bonus-lanterns'}),
      ]);
      check(parallel.ready && !!parallel.play, 'two projects can request a build at the same time');
      const plan=example((await request('read_api',{section:'playtests',query:'Try both answers'})).body.text,'"KeyG"');
      const remote=await call('playtest_game',{...plan,game:'bonus-lanterns',revision:parallel.revision});
      check((remote.report as {passed:boolean}).passed && JSON.stringify(remote.report).includes('until sunset'),'the guide works as written');
      await call('delete_draft',{game:'bonus-lanterns',revision:parallel.revision});
      check(updated.ready&&!!updated.play,'preview with visual dialogue and HUD compiled');
      const read=await call('read_scene',{game});
      check(isDeepStrictEqual(read.disconnected,['ask'])&&isDeepStrictEqual(read.objects,objects),'unreachable actions reported without dropping them');
      const source=String((await call('read_file',{game,path:'server.ts'})).content);
      check(source.includes('Next level?')&&!source.includes('[40,50]')&&source.includes('Count only blue stars.'),'runtime data and custom source preserved');
      const actor = { name:'Mara', look:{hat:'beanie', topColor:'#4e86c1'}, routine:{type:'face',seconds:2,range:6} };
      const villager = {id:'mara', asset:'Guide Classic Coast', x:1.5, y:70, z:-1.5, actor};
      const preview = await request('preview_actor',{actor,asset:villager.asset,options:true});
      check(!!preview.body.styles && isDeepStrictEqual(preview.body.actor,actor) &&
        (preview.content as {type:string}[]).some(c=>c.type==='image'),'check clothing and a routine without saving');
      await request('preview_actor',{actor:{routine:{type:'go'}}},true);
      const wave=(await request('preview_actor',{actor,pose:'wave',view:'front'})).body;
      check(Array.isArray(wave.times)&&wave.times.length===4&&Number(wave.triangles)>4000,'gesture sheet uses close-up geometry');
      const uniform = { top:'sweater', outerwear:'jersey', jerseyNumber:'07', hat:'hockey', emblem:'wings' };
      const lineup = await request('preview_actor',{actor:{look:uniform},pose:'lineup',view:'back',options:true});
      check(isDeepStrictEqual(lineup.body.times,[.44,1.16,1.94,2.7]) &&
        (lineup.content as {type:string}[]).some(c=>c.type==='image'),'print the numbered jersey at each team portrait pose');
      await request('preview_actor',{actor:{look:{...uniform,jerseyNumber:'789'}}},true);
      const instant=(await request('preview_actor',{actor,pose:'speak',time:.5,image:false})).body;
      check(isDeepStrictEqual(instant.times,[.5])&&!instant.image,'one sample at the requested time');
      await request('preview_actor',{actor,pose:'wave',time:23},true);
      await request('preview_actor',{asset:'Bench Tall Orchard',actor},true);
      await call('edit_objects',{game,revision:updated.revision,edits:[{op:'add',object:{...villager,actor:{speed:77}}}]},true);
      const put = await call('edit_objects',{game,revision:updated.revision,edits:[{op:'add',object:villager}],preview:false});
      const meet = await call('set_logic',{game,revision:put.revision,logic:{nodes:[
        {id:'meet', type:'talk', object:'mara', range:5, next:'ask'},
        {id:'ask', type:'choice', title:'Mara', text:'Climb the hill?', yes:'Come along', no:'Later', next:'hill', otherwise:'bye'},
        {id:'hill', type:'toast', text:'Find the lookout'},
        {id:'bye', type:'toast', text:'See you soon'},
      ]}});
      check(meet.ready && String((await call('read_file',{game,path:'meta.ts'})).content).includes('KeyG'),'talk bound to controls');
      const result = await call('playtest_game',{game,revision:meet.revision,players:3,checks:[
        {metric:'talk',step:1,player:3,contains:'MARA',min:1},
        {metric:'dialogue',step:2,player:1,contains:'the hill',min:1},
        {metric:'dialogue',step:3,player:1,max:0},
        {metric:'messages',step:2,player:1,contains:'lookout',max:0},
        {metric:'messages',player:1,contains:'lookout',min:1},
        {metric:'messages',player:2,contains:'soon',min:1},
        {metric:'messages',player:3,contains:'soon',max:0},
      ],steps:[
        {ticks:13},{ticks:4,inputs:Array(3).fill({keys:['KeyG']})},
        {ticks:9,inputs:[{answer:'yes'},{answer:'no'},{answer:'close'}]},
      ]});
      const report = result.report as import('../../src/platform/studio/playtest-model').TestReport;
      check(report?.passed && report.frames[1].characters?.[0].id==='mara' && report.frames[1].players.every(p=>p.talk==='Mara') &&
        report.frames[2].players.every(p=>p.dialogue?.yes==='Come along') && report.frames[3].players.every(p=>!p.dialogue),
        'MCP reports character positions, prompts and dialogue '+JSON.stringify(result.errors));
      check(report.events.some(e=>e.player===1&&e.text.includes('Find the lookout')) &&
        report.events.some(e=>e.player===2&&e.text.includes('See you soon')) &&
        !report.events.some(e=>e.player===3&&e.name==='toast'&&/lookout|soon/.test(e.text)), 'independent answers and dismissal');
      const miss=await call('playtest_game',{game,revision:meet.revision,steps:[{ticks:3,inputs:[{answer:'yes'}]}]});
      check(!(miss.report as {passed:boolean}).passed&&String(miss.errors).includes('no open dialogue'),'no invisible answers');
      await call('update_scene',{game,revision:meet.revision,logic:{nodes:[]},objects:[],preview:false});
      const reset=await call('read_scene',{game});
      check(isDeepStrictEqual(reset.logic,{nodes:[]})&&isDeepStrictEqual(reset.objects,[]),'remove a rule and its target in one revision');
    }
    {
      const game='willow-lane',copy='spring-lane';
      check(names.includes('read_prefabs')&&names.includes('edit_prefabs')&&names.includes('copy_prefab')&&
        (await request('read_api',{section:'prefabs',query:'read_prefabs'})).body.found,'prefab guide');
      const lamp={id:'lamp',asset:'Lamp Classic Orchard',x:1};
      const square={id:'square',parts:[lamp,{id:'bench',asset:'Bench Classic Orchard',x:-1}]};
      const start=await call('create_game',{game,template:'hunt',preview:false,prefabs:{definitions:[square],instances:[{id:'high',prefab:'square',x:-5,z:-2}]}});
      const source=await call('edit_file',{game,revision:start.revision,path:'server.ts',preview:false,oldText:'// Add live rules here.',newText:'// My live playground.'});
      const edits=[{op:'capture',id:'block',objects:['high__lamp']},{op:'place',instance:{id:'south',prefab:'block',x:8,yaw:90}}];
      const proposed=await request('read_prefabs',{game,id:'block',proposal:edits});
      check(proposed.body.revision===source.revision&&proposed.body.objectCount===4&&Array.isArray(proposed.content)&&
        proposed.content.some(item=>item.type==='image'),'nested prefabs proposal and image');
      check((await call('read_prefabs',{game})).objectCount===2,'no writes on proposal');
      await call('edit_prefabs',{game,revision:start.revision,edits},true);
      const build=await call('edit_prefabs',{game,revision:source.revision,edits});
      check(build.ready&&build.play&&
        String((await call('read_file',{game,path:'server.ts'})).content).includes('My live playground.'),'hosted nested elements with custom rules');
      const scene=await call('read_scene',{game,includePrefabs:true});
      check(isDeepStrictEqual(scene.prefabs,proposed.body.prefabs),'linked metadata survives save');
      await call('edit_objects',{game,revision:build.revision,edits:[{op:'update',id:'high__lamp',changes:{y:71}}]},true);
      const target=await call('create_game',{game:copy,template:'hunt',preview:false});
      await call('copy_prefab',{game:copy,revision:target.revision,from:game,sourceRevision:source.revision,id:'block',preview:false},true);
      const imported=await call('copy_prefab',{game:copy,revision:target.revision,from:game,sourceRevision:build.revision,id:'block',preview:false});
      const placed=await call('edit_prefabs',{game:copy,revision:imported.revision,preview:false,
        edits:[{op:'place',instance:{id:'east',prefab:'block',x:3}},{op:'detach',id:'east'}]});
      const result=await call('read_scene',{game:copy,includePrefabs:true});
      check((result.objects as unknown[]).length===2&&!(result.instances as unknown[]).length,'shared definition places and detaches cleanly');
      const crossing=(await request('asset_pack_guide',{example:'crossing'})).body.pack;
      const shelf=(await request('upload_asset_pack',{pack:crossing})).body;
      const listing=(await request('publish_asset_pack',{...forSale,id:shelf.id,packRevision:shelf.packRevision},false,release)).body;
      const card={listing:listing.listing,version:listing.version};
      const review=(await request('preview_market_pack',{...card,prefab:'post'},false,other)).body;
      check(review.selected==='post'&&!JSON.stringify(review).includes('tide is turning'),'review a nested part before acquiring');
      const harbor=(await request('get_market_pack',{...card,saveAs:'port'},false,other)).body;
      const port=(await request('read_asset_pack',{id:'port'},false,other)).body;
      check(harbor.id==='port'&&JSON.stringify(port.pack).includes('port/signal Harbor'),'renaming a market pack rewrites its dependencies');
      await request('unlist_asset_pack',card,false,release);
      const sheet=await request('preview_asset_pack',{id:'crossing',prefab:'ferry'});
      check(sheet.body.selected==='ferry'&&Array.isArray(sheet.content)&&sheet.content.some(item=>item.type==='image'),'preview a nested pack by ID');
      const install={game:copy,revision:placed.revision,preview:false,id:'crossing',packRevision:shelf.packRevision};
      const west={id:'west',prefab:'ferry',x:-8,y:70,z:8};
      await call('install_asset_pack',{...install,instances:[west,west]},true);
      check((await call('read_prefabs',{game:copy})).revision===placed.revision,'invalid pair rolls back pack installation');
      const kit=await call('install_asset_pack',{...install,instances:[west,{...west,id:'bank',x:8,channelOffset:7}]});
      const linked=await call('read_prefabs',{game:copy,id:'crossing__ferry'});
      check(linked.objectCount===14&&linked.revision===kit.revision,'installed a pair of interactive groups in one revision');
      const share={game:copy,id:'docks',prefab:'crossing__ferry',revision:kit.revision};
      await call('save_prefab_pack',{...share,revision:placed.revision},true);
      const savedKit=await call('save_prefab_pack',share);
      check((savedKit.prefabs as {rules:number}[])[0].rules===7,'saved only the selected interaction');
      await call('save_prefab_pack',share,true);
      const nextKit=await call('save_prefab_pack',{...share,name:'My docks',packRevision:savedKit.packRevision});
      const raw=JSON.stringify((await request('read_asset_pack',{id:'docks'})).body.pack);
      check(raw.includes('docks/signal Harbor')&&!raw.includes('crossing/signal')&&!raw.includes('Bench Classic'),'remapped art and removed unrelated objects');
      const more=await call('install_asset_pack',{...install,id:'docks',revision:kit.revision,packRevision:nextKit.packRevision});
      const proposal=[{op:'import',pack:'docks',prefab:'crossing__ferry',as:'station'}];
      check((await call('read_prefabs',{game:copy,id:'station',proposal})).objectCount===14,'review an import without placing it');
      const final=await call('edit_prefabs',{game:copy,revision:more.revision,edits:proposal,preview:false});
      await call('delete_draft',{game:copy,revision:final.revision});
      for(const item of [shelf,nextKit])await request('delete_asset_pack',{id:item.id,packRevision:item.packRevision});
      await call('delete_draft',{game,revision:build.revision});
    }
    {
      const game = 'postbird-sample';
      const start = await call('create_game', { game, template: 'postbird' });
      const address = { game, revision: start.revision };
      const scene = await call('read_scene', { game });
      check(start.ready && scene.editable && scene.terrainEditable && scene.title === 'Postbird Bay', 'hosted story remains editable');
      for (const [section,query] of [['painted','class PixelModel'],['rewards','configure_reward']]) {
        check((await request('read_api', { section, query })).body.found, section + ' is discoverable through MCP');
      }
      for (const reward of ['pack', 'crown']) {
        const preset = await call('preview_reward', { game, reward, image: false });
        check(Number(preset.boxes) > 40 && preset.revision === start.revision, 'a new hosted draft uses the painted prize art');
      }
      const locker = await request('preview_reward', {game, build: 'heavy', view: 'side', pose: 'wave'});
      check(locker.body.name === 'Postbird Satchel' && locker.body.slot === 'back' && locker.body.revision === start.revision &&
        Array.isArray(locker.content) && locker.content.some(c => c.type === 'image'), 'preview the shared avatar wearing the authored model');
      const distant = await call('preview_reward', { game, build: 'heavy', view: 'side', distant: true });
      check(distant.distant && Number(distant.itemTriangles) < Number(locker.body.itemTriangles) &&
        Number(distant.itemTextureBytes) < Number(locker.body.itemTextureBytes), 'check the compact mesh and texture cost before shipping');
      const hat = { slot: 'hat', asset: 'airmail/parcel', size: 4.5, turn: 90, hair: 'keep', name: 'Birthday hat' };
      const planned = await call('preview_reward', { game, reward: hat, image: false });
      check(planned.slot === 'hat' && planned.name === hat.name && planned.revision === start.revision &&
        (await call('read_scene', {game})).revision === start.revision, 'a proposed wearable leaves the draft untouched');
      await call('preview_reward', {game}, true, other);
      await call('configure_reward', {...address, reward: {...hat, asset: 'missing/present'}}, true);
      await call('configure_reward', {...address, reward: {...hat, turn: 75}}, true);
      const { tests } = await call('list_playtests', address) as unknown as import('../../src/platform/studio/playtest-model').TestList;
      check(tests.length === 1 && tests[0].players === 2 && tests[0].checks === 16, 'story seeds one private multiplayer test');
      const { id, testRevision } = tests[0];
      const args = { ...address, savedTest: { id, testRevision } };
      await call('run_playtest', args, true, other);
      const result = (await call('run_playtest', args)).report as import('../../src/platform/studio/playtest-model').TestReport;
      const [courier, visitor] = result.frames.at(-1)!.players;
      check(result.passed && courier.finished && !visitor.finished, 'only the courier earns the reward ' + JSON.stringify(result.checks));
      const reply = await call('read_logic', { game, linesOnly: true, query: 'Keep it a secret' });
      const old = reply.nodes as { id: string; next?: string; title: string }[];
      check(reply.revision === start.revision && reply.total === 52 && old.length === 1 && old[0].id === 'secret', 'search reply text');
      const edits = [
        { op: 'patch', id: 'secret', fields: { no: 'I’ll come back', otherwise: 'note' } },
        { op: 'add', node: { id: 'note', type: 'toast', text: 'See you soon.' } },
      ];
      for (const fields of [{ next: 'secret' }, { title: '' }, { id: 'conflict' }, { other: false }])
        await call('edit_logic', { ...address, edits: [...edits, { op: 'patch', id: 'secret', fields }] }, true);
      check((await call('read_logic', { game, id: 'note' })).total === 52, 'failed batches leave no new rules');
      const changed = await call('edit_logic', { ...address, edits });
      const edited = await call('read_logic', { game, id: 'secret' });
      const line = (edited.nodes as { next: string; otherwise: string; title: string }[])[0];
      check(changed.ready && edited.total === 53 && line.next === old[0].next && line.title === old[0].title && line.otherwise === 'note',
        'targeted reply edits preserve the other branch and speaker');
      await call('edit_logic', { ...address, edits }, true);
      const restored = await call('edit_logic', { game, revision: changed.revision, edits: [{ op: 'remove', id: 'note' }] });
      const final = await call('read_logic', { game });
      check(restored.ready && (final.panels as unknown[]).length === 1 && (final.nodes as { id: string; otherwise?: string }[]).some(n => n.id === 'secret' && !n.otherwise),
        'removing a rule disconnects its incoming links and retains the HUD');
      await call('delete_draft', { game, revision: restored.revision });
      const fresh = await call('create_game', { game, idea: 'A delivery quest called Snow Valley', preview: false });
      const freshAddress = { game, revision: fresh.revision };
      const next = await call('read_scene', { game });
      check(next.title === 'Snow Valley' && (next.terrain as { preset: string }).preset === 'coast', 'a title preserves the story route');
      check((await call('list_playtests', freshAddress) as unknown as { tests: { id: string }[] }).tests.length === 1,
        'new story has one fresh test after deletion');
      const tagged = await call('edit_file', { ...freshAddress, path: 'meta.ts', oldText: 'Snow Valley', newText: 'Snow Crossing', preview: false });
      const fitted = await call('configure_reward', { game, revision: tagged.revision, reward: hat });
      const source = String((await call('read_file', {game,path:'meta.ts'})).content);
      check(fitted.ready && source.includes('Snow Crossing') && source.includes('Birthday hat'), 'live reward fit preserves a custom title');
      await call('configure_reward', { ...freshAddress, reward: 'title' }, true);
      const customized = await call('edit_file', { game, revision: fitted.revision, path: 'meta.ts', oldText: 'Birthday hat', newText: 'Custom cap', preview: false });
      await call('configure_reward', {game, revision: customized.revision, reward: 'title'}, true);
      check((await call('read_scene', {game})).revision === customized.revision, 'reward conflict does not change settings');
      await call('delete_draft', { game, revision: customized.revision });
    }
    {
      const game='cliff-house';
      check(names.includes('configure_terrain') && (await request('read_api',{section:'terrain',query:'read_terrain'})).body.found,'landscape reference');
      const objects=[{id:'tree',asset:'Pine Classic Garden',x:-4.5,y:70,z:-5,yaw:0,scale:1,components:[]}];
      const start=await call('create_game',{game,landscape:{preset:'flat',build:true,persist:true},objects,preview:false});
      const edit=await call('edit_file',{game,revision:start.revision,path:'server.ts',preview:false,
        oldText:'// Add live rules here.',newText:'// Keep custom goals here.'});
      const proposal={backdrop:'mesa',sites:[{id:'wharf',kind:'pier',x:18,z:-20,yaw:90}],
        brushes:[{tool:'level',x:-5,z:-5,to:{x:-10,z:-6},radius:3,height:73,material:'clay'}]};
      const args={game,points:[{x:-5,z:-5},{x:-7,z:-6}]};
      const proposed=await request('read_terrain',{...args,proposal});
      check(Array.isArray(proposed.content)&&proposed.content.some(c=>c.type==='image')&&
        proposed.body.revision===edit.revision&&(proposed.body.samples as {y:number}[])[0].y===73,'render proposed edit');
      const old=await call('read_terrain',{...args,image:false});
      check((old.samples as {y:number}[])[0].y===70,'proposed edits are read-only');
      await call('configure_terrain',{game,revision:edit.revision,landscape:{brushes:[{tool:'water',x:0,z:0}]}},true);
      const build=await call('configure_terrain',{game,revision:edit.revision,landscape:proposal});
      check(build.ready&&!!build.play,'hosted open world');
      const current=await request('read_terrain',args);
      check((current.body.settings as {backdrop:string}).backdrop==='mesa' &&
        (old.settings as {backdrop?:string}).backdrop!=='mesa','backdrop saved only on configure');
      check(isDeepStrictEqual(current.body.sites,proposal.sites),'landmarks round trip without computed fields');
      const deck=await call('read_terrain',{game,image:false,points:[{x:18,z:-20}],proposal:{sites:current.body.sites}});
      check((deck.samples as {deck:number}[])[0].deck===70&&(deck.siteDetails as {rx:number}[])[0].rx===6,'preview structure deck and rotation');
      check(Array.isArray(current.content)&&isDeepStrictEqual(current.body.samples,proposed.body.samples)&&isDeepStrictEqual(current.content[1],proposed.content[1]),'proposal matches the saved map');
      const now=await call('read_scene',{game,includeTerrain:true});
      check(now.terrainEditable&&(now.objects as typeof objects)[0].y===73&&(now.settings as {landscape:{build:boolean}}).landscape.build,
        'reposition props on sculpted land and preserve building settings');
      check(String((await call('read_file',{game,path:'server.ts'})).content).includes('Keep custom goals here.'),'custom server rules preserved');
      await call('configure_terrain',{game,revision:edit.revision,landscape:{seed:2}},true);
      const hand=await call('edit_file',{game,revision:build.revision,path:'shared.ts',preview:false,
        oldText:'// Sculpt in Studio',newText:'// Custom land'});
      check(!(await call('read_scene',{game})).terrainEditable,'protect manual terrain');
      await call('configure_terrain',{game,revision:hand.revision,landscape:{seed:10}},true);
      await call('delete_draft',{game,revision:hand.revision});
    }
    const voyageGame = 'ginger-isles';
    const islandDraft = await call('create_game', { game: voyageGame, islands: {
      seed: 310, count: 3, home: 'Pepper Port', guide: 'June', stops: [{ kind: 'lagoon', name: 'Salt' }],
    } });
    check(islandDraft.ready && !!islandDraft.play, 'generated island game built and hosted');
    const route = await call('read_scene', { game: voyageGame });
    const islands = route.route as { name: string; kind: string; cache: { x: number } }[];
    check(islands.length === 4 && islands[0].name === 'Pepper Port' && islands[1].name === 'Salt' &&
      islands[1].kind === 'lagoon' && Number.isFinite(islands[1].cache.x), 'MCP gets route and chest positions');
    const customLoop = await call('edit_file', { game: voyageGame, revision: islandDraft.revision, path: 'server.ts',
      oldText: '// Edit here to add live rules while the crew is playing.', newText: 'if (dt > 0.5) game.hud.toast("Long frame");', preview: false });
    const updatedMap = await call('configure_islands', { game: voyageGame, revision: customLoop.revision,
      islands: { seed: 9, count: 4, endurance: 0, guide: 'Mae' } });
    check(updatedMap.ready && (await welcome(String(updatedMap.previewId))).package?.version === updatedMap.version, 'new islands are playable');
    const rules = String((await call('read_file', { game: voyageGame, path: 'server.ts' })).content);
    check(rules.includes('Mae') && rules.includes('Long frame'), 'template changes preserve the handwritten frame loop');
    await call('configure_islands', { game: voyageGame, revision: islandDraft.revision, islands: { seed: 12 } }, true);
    const changedSource = await call('edit_file', { game: voyageGame, revision: updatedMap.revision, path: 'shared.ts',
      oldText: 'const { plan, shared }', newText: 'const /* custom */ { plan, shared }', preview: false });
    await call('configure_islands', { game: voyageGame, revision: changedSource.revision, islands: { bounty: 5 } }, true);
    check((await call('read_scene', { game: voyageGame })).revision === changedSource.revision, 'manual source protected');
    async function testRemix() {
      // A remix must be based on the released archive and an exact, voluntary offer.
      const original = 'summer-voyage', remix = 'dusk-voyage';
      check(!names.includes('share_remix') && !names.includes('unshare_remix') && names.includes('remix_game'),'sharing needs publishing permission');
      const first = await call('create_game',{game:original,template:'isles',title:'Summer Voyage'});
      check(lib.current(String(first.previewId))?.meta.cover === '/studio/templates/isles.webp','template cover on a remote draft');
      await call('set_game_cover',{game:original,revision:first.revision,source:'jpeg',jpeg:'aW52YWxpZA=='},true);
      await call('set_game_cover',{game:original,revision:first.revision,source:'preview'},true);
      check((await call('list_files',{game:original})).revision === first.revision,'bad covers and disconnected captures never mutate a draft');
      await call('review_remix',{game:first.previewId},true);
      const published = await call('publish_game',{game:original,revision:first.revision},false,release);
      const unpublished = await call('write_file',{game:original,revision:first.revision,path:'private.txt',content:'draft only',preview:false});
      const review = await call('review_remix',{game:original});
      await call('review_remix',{game:original},true,other);
      check(!review.listed && !review.enabled && review.version === published.published &&
        !JSON.stringify(review).includes('private.txt') && !JSON.stringify(review).includes(String(unpublished.revision)), 'exact archive, no private draft');
      const sourceKey = {game:original,version:review.version,snapshot:review.snapshot};
      const share = {...sourceKey,confirmRights:true,listInDirectory:true};
      await call('remix_game',{...sourceKey,newGame:remix},true,other);
      await call('share_remix',{...share,confirmRights:false},true,release);
      await call('share_remix',{...share,listInDirectory:false},true,release);
      await call('share_remix',share,true,other);
      await call('share_remix',share,false,release);
      const catalog = (await request('browse_remixes',{search:'summer'},false,other)).body.games;
      check(Array.isArray(catalog) && catalog[0].creator === alice.name && catalog[0].snapshot === review.snapshot &&
        catalog[0].open.includes('studio=remix') && !JSON.stringify(catalog).includes('private.txt'),'discover shared snapshot');
      const publicInfo = await (await fetch(host+'/g/'+original+'/remix')).json() as { shared: { snapshot:string } };
      check(publicInfo.shared.snapshot === review.snapshot, 'hub metadata');
      await call('remix_game',{...sourceKey,newGame:remix,snapshot:'a'.repeat(24)},true,other);
      const forked = await call('remix_game',{...sourceKey,newGame:remix,title:'Dusk Voyage'},false,other);
      check(forked.ready && forked.play && forked.studio && !forked.published && forked.previewId !== first.previewId &&
        (forked.origin as {game:string}).game === original && !lib.record(remix),'independent hosted preview with credit');
      const meta = await call('read_file',{game:remix,path:'meta.ts'},false,other);
      check(String(meta.content).includes('"dusk-voyage"') && String(meta.content).includes('Dusk Voyage'), 'remix has its own identity');
      await call('read_file',{game:remix,path:'private.txt'},true,other);
      await call('read_file',{game:remix,path:'meta.ts'},true);
      check((await call('read_scene',{game:remix},false,other)).editable, 'remix can still use visual scene tools');
      await call('unshare_remix',sourceKey,true,other);
      await call('unshare_remix',sourceKey,false,release);
      await call('remix_game',{...sourceKey,newGame:'new-dusk'},true,other);
      check((await call('read_file',{game:remix,path:'blockyard.credit.json'},false,other)).content, 'portable credit survives unsharing');
      await call('publish_game',{game:remix,revision:forked.revision},false,other);
      check(lib.record(remix)?.origin?.game === original && lib.record(original)?.owners[0] === alice.id, 'separate ownership, original credit');
      await call('share_remix',share,false,release);
      await call('preview_game',{game:original,revision:unpublished.revision});
      await call('publish_game',{game:original,revision:unpublished.revision},false,release);
      const changed = await call('review_remix',{game:original});
      check(changed.version === review.version && changed.snapshot !== review.snapshot && !changed.enabled, 'source-only update revokes sharing');
      await call('share_remix',share,true,release);
      await call('remix_game',{...sourceKey,newGame:'new-dusk'},true,other);
      check((await call('list_files',{game:original})).revision === unpublished.revision,'remixing never mutates the original draft');
      const cover = readFileSync('public/og.jpg');
      const art = await call('set_game_cover',{game:remix,revision:forked.revision,source:'jpeg',jpeg:cover.toString('base64')},false,other);
      const image = lib.current(String(art.previewId))?.meta.cover;
      check(art.ready && image?.startsWith(publicUrl+'/g/'+art.previewId+'/assets/blockyard.cover-') &&
        lib.current(remix)?.meta.cover !== image,'custom cover on preview leaves the release unchanged');
      const file = await fetch(host+new URL(image!).pathname);
      check(file.ok && Buffer.from(await file.arrayBuffer()).equals(cover),'cover bytes served');
      const reset = await call('set_game_cover',{game:remix,revision:art.revision,source:'remove'},false,other);
      check(reset.ready && lib.current(String(reset.previewId))?.meta.cover === '/studio/templates/isles.webp','remove returns to starter cover');
    }
    await testRemix();
    const revoke = await fetch(host + '/uploads/editor/token', { method: 'DELETE', headers: { cookie, origin: site } });
    check(
      revoke.ok && !accounts.editorToken(grant.access) && (await grant.refresh()).status === 400,
      'Studio disconnects OAuth access and refresh tokens',
    );
    check((await fetch(endpoint, { headers: { Authorization: 'Bearer ' + token } })).status === 401, 'revocation is immediate');
    console.log(
      '  MCP + Studio · remote CRUD · private asset packs and preview · conflicts, failed build recovery · client refresh and live rule replacement · explicit release',
    );
  } finally {
    for (const s of sockets) s.close();
    for (const c of clients) await c.close();
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
}
