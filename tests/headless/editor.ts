import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Accounts } from '../../src/platform/host/accounts';
import { GameLibrary } from '../../src/platform/host/library';
import { smokeTest } from '../../src/platform/host/packaged';
import { serve } from '../../src/platform/host/server';
import { readGameZip } from '../../src/platform/package/zip';
import { buildGame } from '../../src/platform/package/build';
import { decode } from '../../src/platform/net/codec';
import type { ServerWelcome } from '../../src/platform/net/protocol';
import { authorizeEditor } from './_editor-auth';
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
    smoke: (dir) => {
      tests++;
      return smokeTest(dir, wasm, { publicUrl, seconds: 1 });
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
      rooms++;
      return roomWorker(data);
    },
    log: () => {},
  });
  const host = 'http://localhost:' + server.port;
  const endpoint = new URL(host + '/mcp');
  const clients: Client[] = [];
  const sockets: WebSocket[] = [];
  const open = async (token: string) => {
    const c = new Client({ name: 'editor-test', version: '1.0' });
    clients.push(c);
    await c.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { Authorization: 'Bearer ' + token } } }));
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
    const names = (await c.listTools()).tools.map((t) => t.name);
    check(names.includes('edit_file') && !names.includes('publish_game'), 'default token cannot publish');
    let game = 'sky-trail';
    const call = async (name: string, args: object, fail = false, client = c) => {
      const response = await client.callTool({ name, arguments: { game, ...args } });
      const body = response.structuredContent as Record<string, unknown>;
      check(!!response.isError === fail, name + ' ' + JSON.stringify(body)?.slice(0, 480));
      return body;
    };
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
    check(String(loaded.content).includes('Hearts'), 'server-side sources available to author');
    check(
      (await call('write_file', { revision, path: 'server.ts', content: loaded.content })).revision === revision && builds === 1,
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
    check((await call('read_file', { path: 'icon.bin', encoding: 'base64' })).content === 'AAH/', 'binary round trip');
    check(
      statSync(join(stage, 'server.ts')).mtimeMs === original && existsSync(join(stage, 'temp.ts')),
      'unchanged source reused in place',
    );
    check(
      fixed.version === draft.version && Number(builds) === 2 && tests === 1,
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
      oldText: "'heart'",
      newText: "'health_potion'",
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
    await call('delete_draft', { game: second.game, revision: second.revision });
    game = 'shared-testing';
    const fresh = await call('create_game', { template: 'sprint', preview: false });
    const invite = async (revoke: boolean) =>
      (await post('/uploads/editor', { tool: 'invite_editor', arguments: { game, revision: fresh.revision, revoke } })).json() as Promise<{
        code: string;
      }>;
    const { code } = await invite(false);
    const joined = await other.callTool({ name: 'join_project', arguments: { code } });
    check(!joined.isError && !(joined.structuredContent as { owner: boolean }).owner, 'invited editor joins');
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
    await invite(false).then((result) => check(!result.code, 'stale invite rejected'));
    const rev = await post('/uploads/editor', { tool: 'invite_editor', arguments: { game, revision: change.revision, revoke: true } });
    check(rev.ok, 'revoke editing');
    await call('list_files', {}, true, other);
    const reset = await call('update_scene', { revision: change.revision, objects: [], preview: false });
    check((await call('read_scene', {})).revision === reset.revision, 'scene reset');
    const revoke = await fetch(host + '/uploads/editor/token', { method: 'DELETE', headers: { cookie, origin: site } });
    check(
      revoke.ok && !accounts.editorToken(grant.access) && (await grant.refresh()).status === 400,
      'Studio disconnects OAuth access and refresh tokens',
    );
    check((await fetch(endpoint, { headers: { Authorization: 'Bearer ' + token } })).status === 401, 'revocation is immediate');
    console.log(
      '  MCP + Studio · remote CRUD · access, conflicts, failed build recovery · client refresh and live rule replacement · explicit release',
    );
  } finally {
    for (const s of sockets) s.close();
    for (const c of clients) await c.close();
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
}
