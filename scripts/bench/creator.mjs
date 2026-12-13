// One end-to-end journey on disposable loopback services. The client speaks
// MCP, but follows a fixed script. No model, external account or real release.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import WebSocket from 'ws';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { modules, save } from './local.mjs';

const { values } = parseArgs({
  options: {
    mobile: { type: 'boolean' },
    story: { type: 'boolean' },
    packs: { type: 'boolean' },
    parcel: { type: 'boolean' },
    hosted: { type: 'boolean' },
    connect: { type: 'boolean' },
    slow: { type: 'boolean' },
    screenshots: { type: 'string' },
    json: { type: 'string' },
  },
});
const web = resolve(process.env.BENCH_WEB_DIR || 'dist');
const entry = resolve(process.env.BENCH_SERVER_DIR || 'dist-server', 'serve.js');
if (!existsSync(join(web, 'index.html')) || !existsSync(entry)) throw Error('Build the site and server before running this test.');
const mobile = !!values.mobile;
const viewport = mobile ? { width: 390, height: 844 } : { width: 1432, height: 860 };
if (values.screenshots) mkdirSync(values.screenshots, { recursive: true });
const root = mkdtempSync(join(tmpdir(), 'by-studio-'));
const game = 'orchard-trail';
const address = '127.0.0.1';
const clients = [];
const steps = [];
const errors = [];
let server, accounts, site, host, vite, browser, page, started;
const mark = (name) => {
  const elapsedMs = Math.round(performance.now() - started);
  steps.push({ name, elapsedMs });
  console.log(elapsedMs + ' ms   ' + name);
};
// Add a second real guest to the released game. Approach from the front
// so the browser sees the avatar, the props and their world lighting.
async function meetGuest(origin) {
  const load = (part) => vite.ssrLoadModule('/src/platform/net/' + part + '.ts');
  const [codec, { FrameReader }, { initialEvents }] = await Promise.all([load('codec'), load('delta'), load('initial')]);
  const reader = new FrameReader();
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/' + game + '?content=1', { origin: site });
  let first = true, id, seq = 0, rate = 20, stopped = 0;
  let timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Two guests did not meet')), 9000);
      ws.on('error', reject);
      ws.on('close', (code, reason) => reject(Error('Guest closed ' + code + ' ' + reason)));
      ws.on('message', data => {
        try {
          const packet = codec.decode(data.toString());
          if (packet.t === 'welcome') {
            rate = packet.tickRate;
            ws.send(codec.encode({ t: 'start', name: 'Luca' }));
            return;
          }
          const events = first ? initialEvents(packet) : packet.events;
          first = false;
          for (const e of events) if (e.t === 'joined') id = e.player;
          if (packet.f === undefined) return;
          const frame = reader.read(packet.f);
          if (!id) return;
          const guest = frame.players.find(p => p.id === id);
          const camera = frame.players.find(p => p.id !== id);
          if (!guest || !camera) return;
          const x = camera.x - Math.sin(camera.view.yaw) * 2.9 - guest.x;
          const z = camera.z - Math.cos(camera.view.yaw) * 2.9 - guest.z;
          const distance = Math.hypot(x, z);
          const moving = !stopped && distance > 0.45;
          const yaw = moving ? Math.atan2(x, z) : Math.atan2(guest.x - camera.x, guest.z - camera.z);
          const input = { active: true, down: moving ? ['KeyS'] : [], pressed: [], buttons: 0, clicked: 0, mouseX: 0, mouseY: 0,
            wheel: 0, yaw, pitch: 0, viewSeq: guest.view.seq };
          ws.send(codec.encode({ t: 'input', input, seq: ++seq, dt: 1 / rate }));
          if (!moving && ++stopped === rate) {
            assert(!guest.carried && !camera.carried, 'Shared defaults need no extra per-player data');
            resolve();
          }
        } catch (error) { reject(error); }
      });
    });
    await shot('peer');
  } finally {
    clearTimeout(timer);
    ws.close();
  }
}

async function shot(name) {
  if (values.screenshots && page && !page.isClosed()) await page.screenshot({ path: join(values.screenshots, name + '.png') });
}

// The library needs an absolute address before the server starts.
async function localPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, address, resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function start() {
  host = await preview({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    build: { outDir: web },
    preview: { host: address, port: 0, cors: false },
  });
  site = 'http://' + address + ':' + host.httpServer.address().port;
  vite = await modules();
  const load = (name) => vite.ssrLoadModule('/src/' + name + '.ts');
  const [{ serve }, { games }, { GameLibrary, smokeInThread }, { Accounts }, { buildGame }] = await Promise.all([
    load('platform/host/server'),
    load('games/server'),
    load('platform/host/library'),
    load('platform/host/accounts'),
    load('platform/package/build'),
  ]);
  const port = await localPort();
  const origin = 'http://' + address + ':' + port;
  const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
  const worker = (workerData) =>
    new Worker(entry, { workerData, resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 8 } });
  accounts = Accounts.open(':memory:');
  const owner = accounts.fromDiscord({ id: '87198861512146944', username: 'Robin' });
  const friend = accounts.fromDiscord({ id: '112164261760876544', username: 'Wren' });
  accounts.acceptTerms(friend.id, 1);
  if (values.hosted || values.connect) accounts.acceptTerms(owner.id, 1);
  const library = GameLibrary.open({
    root,
    publicUrl: origin,
    platform: 'creator-test',
    taken: (id) => games.some((g) => g.id === id),
    build: (folder, out, id, staged) => buildGame(folder, { out, id, staged }),
    smoke: smokeInThread(worker, wasm, origin),
  });
  server = await serve({
    games,
    library,
    wasm,
    worker,
    accounts,
    publicUrl: origin,
    port,
    bind: address,
    sites: [site],
    frame: { dir: process.env.BENCH_FRAME_DIR || web, publicUrl: origin, sites: [site] },
    uploaders: [owner.id, friend.id],
    uploadTerms: { version: 1, url: site + '/upload-terms.html' },
    discord: { id: 'test-only', secret: 'test-only' },
    log: (s) => {
      if (/crash|failed|error/i.test(s)) console.error(s);
    },
  });
  const editor = async (account) => {
    const client = new Client({ name: 'creator-check', version: '1.0' });
    clients.push(client);
    const token = accounts.newEditorToken(account.id, !!(values.packs || values.hosted) && account.id === friend.id);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + token } },
      }),
    );
    return async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError)
        throw Error(name + ' failed: ' + String(result.structuredContent?.error || 'unexpected tool error').slice(0, 200));
      return { ...result.structuredContent, image: result.content?.find((c) => c.type === 'image') };
    };
  };
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : ['--enable-unsafe-swiftshader'],
  });
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  await ctx.addCookies([{ name: 'session', value: accounts.startSession(owner.id), url: origin, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.route(/^https?:/, (r) => ([site, origin].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort()));
  await ctx.addInitScript(() => {
    if (self === top)
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (t) => {
            window.testCopy = t;
          },
        },
      });
  });
  page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
  return { connect: () => Promise.all([editor(owner), editor(friend)]), library, origin };
}

const btn = (name) => page.getByRole('button', { name, exact: true }).last();
const status = (text) => page.waitForFunction((t) => document.querySelector('.chat-status')?.textContent === t, text);
const callAndRead = async (client, session, input) => {
  const next = client('studio_next', session);
  await status('Listening');
  await input.press('Enter');
  const request = await next;
  assert.equal(request.status, 'request');
  return request;
};

/** Compare an edit made on the canvas with the same brush stroke over MCP. */
async function sculpt(owner) {
  const pack = page.locator('.pack-window');
  await pack.getByRole('button', { name: 'Creator guide', exact: true }).click();
  const starter = pack.getByRole('link', { name: 'Get creator kit' });
  const guide = await owner('asset_pack_guide', {});
  assert.equal(await starter.evaluate(a => a.href), guide.creatorKit);
  const [kit] = await Promise.all([page.waitForEvent('download'), starter.click()]);
  assert.equal(kit.suggestedFilename(), 'Blockyard-Creator-Kit.zip');
  assert(readFileSync(await kit.path()).equals(readFileSync(join(web, kit.suggestedFilename()))));
  await pack.getByRole('button', { name: 'Preview', exact: true }).click();
  await pack.getByRole('button', { name: guide.pack.name, exact: true }).click();
  const measured = await compareSize('light', true);
  const scale = await owner('preview_asset_pack', { pack: guide.pack, reference: 'light', view: 'front', scale: 1.25 });
  assert(scale.image?.mimeType === 'image/png');
  assert.deepEqual(measured.metres, [0.9375, 1.875, 0.9375]);
  assert.deepEqual(scale.metres, measured.metres);
  assert.equal(scale.asset, measured.asset);
  mark('Compare a voxel asset to an avatar, resize it and verify the same measurements over MCP');
  await pack.getByRole('button', { name: 'New model pack', exact: true }).click();
  const studio = page.locator('.model-studio');
  const button = (name) => studio.getByRole('button', { name, exact: true });
  const read = async () => {
    await button('Model JSON').click();
    await button('Copy JSON').click();
    const source = JSON.parse(await page.evaluate(() => window.testCopy));
    await button('Close JSON').click();
    return source;
  };
  const initial = await read();
  await button('Model').click();
  await studio.locator('.ms-examples:visible').selectOption('blank');
  const design = await read();
  await button('Sculpt voxels').click();
  await studio.getByLabel('Set view').selectOption('front');
  await button('Paint').click();
  await studio.getByLabel('Mirror', { exact: true }).selectOption('X');
  const box = await studio.locator('.ms-viewport canvas').boundingBox();
  const x = box.x + box.width / 2 + 3;
  const y = box.y + box.height / 2 - 3;
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const edited = await read();
  const pair = { tool: 'paint', part: 'body', from: [0, 4, 3], paint: 'accent', mirror: { axis: 'x', plane: 0 } };
  const preview = await owner('preview_model', { design, sculpt: [pair] });
  assert.equal(preview.changedCells, 2);
  assert(preview.image);
  assert.deepEqual(edited, preview.design);
  await shot('sculpt');
  await button('Undo model edit').click();
  assert.deepEqual(await read(), design);
  await button('Undo model edit').click();
  assert.deepEqual(await read(), initial);
  await button('Close model studio').click();
  await studio.waitFor({ state: 'detached' });
  mark('Compare a mirrored brush stroke with MCP and undo back to a clean model');
}

async function compareSize(name, edit = false) {
  await page.locator('.pack-window').getByRole('button', { name: 'Compare size', exact: true }).first().click();
  const pane = page.getByRole('dialog', { name: 'Compare size', exact: true });
  const action = (name) => pane.getByRole('button', { name, exact: true, disabled: false });
  await action('Copy measurements').waitFor();
  assert(await pane.evaluate(d => d.scrollWidth <= d.clientWidth + 1), 'Size preview fits the panel');
  await shot('size-' + name);
  if (edit) {
    await pane.getByLabel('Preview scale', { exact: true }).press('End');
    await action('Side').click();
    const field = pane.getByLabel('Scene scale', { exact: true });
    await field.fill('1.25');
    await field.press('Enter');
    await action('Front').click();
    await action('Copy measurements').waitFor();
    await shot('scaled-' + name);
    const [png] = await Promise.all([page.waitForEvent('download'),action('Save comparison').click()]);
    const image = readFileSync(await png.path());
    assert.equal(image.readUInt32BE(16),864);
    assert.equal(image.readUInt32BE(20),512);
  }
  await action('Copy measurements').click();
  const result = JSON.parse(await page.evaluate(() => window.testCopy));
  assert.equal(result.scale, edit ? 1.25 : 1);
  if (edit) assert.equal(result.view,'front');
  assert(result.visiblePixels > 20);
  assert(!('glb' in result || 'frame' in result));
  await action('Close comparison').click();
  await pane.waitFor({state:'detached'});
  return result;
}

let discardPack = false;
let discardDefinition = false;
async function voxelCopy(friend) {
  const pack = page.locator('.pack-window');
  const click = (name) => pack.getByRole('button', { name, exact: true }).click();
  const buffer = readFileSync('src/games/blockjam/models/ball.glb');
  await pack.getByLabel('Import pack files').setInputFiles({ name: 'Ball.glb', mimeType: 'model/gltf-binary', buffer });
  const ball = await compareSize('ball');
  await click('Voxel copy');
  const dialog = page.locator('dialog.voxel-copy');
  const edit = dialog.getByRole('button', { name: 'Edit copy', exact: true });
  await page.waitForFunction(() => document.querySelector('.voxel-copy .primary:enabled'));
  await shot('voxel-copy');
  await dialog.getByLabel('Colour source').selectOption('Harbor');
  await dialog.getByLabel('Cell limit', { exact: true }).press('Home');
  await dialog.getByLabel('Cell limit', { exact: true }).press('End');
  await edit.click();
  const studio = page.locator('.model-studio');
  const action = (name) => studio.getByRole('button', { name, exact: true }).click();
  await action('Model JSON');
  await action('Copy JSON');
  const design = JSON.parse(await page.evaluate(() => window.testCopy));
  await action('Close JSON');
  await action('Add to pack');
  await pack.getByText(/Model ready/).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), click('Export')]);
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'));
  assert.equal(saved.models.length, 2);
  assert.equal(saved.models[0].glb, buffer.toString('base64'));
  assert.equal(saved.models[1].id, 'ball-vox');
  await friend('upload_asset_pack', { pack: { ...saved, models: saved.models.slice(0, 1) } });
  const measured = await friend('preview_asset_pack', { id: saved.id, reference: 'ball', image: false });
  assert.deepEqual(ball.metres, measured.metres);
  assert.deepEqual(ball.baseOffset, measured.baseOffset);
  assert.equal(measured.image, undefined);
  const preview = await friend('preview_voxel_copy', { pack: saved.id, id: 'ball', resolution: 32, finish: 'Harbor' });
  assert(preview.image);
  assert.deepEqual(design, preview.design);
  const held = await friend('preview_hands', { hands: [{ hand: 'right', asset: saved.id + '/ball' }], pose: 'all' });
  assert(held.image?.mimeType === 'image/png' && held.frames.length === 3);
  await pack.getByRole('button', { name: 'Try in hand', exact: true }).first().click();
  const trial = page.locator('dialog.hand-fit');
  const testFit = (name) => trial.getByRole('button', { name, exact: true }).click();
  const checkFrame = async () => {
    const frame = await trial.locator('canvas').evaluate((canvas) => {
      const box = canvas.getBoundingClientRect();
      const panel = canvas.closest('dialog');
      return {
        aspect: Math.abs(box.width / box.height - canvas.width / canvas.height),
        visible: box.height > 80 && box.bottom <= panel.querySelector('footer').getBoundingClientRect().top + 1 &&
          box.top >= panel.querySelector('.fit-toolbar').getBoundingClientRect().bottom - 1,
      };
    });
    assert(frame.aspect < 0.01 && frame.visible, 'Hand preview must fit fully inside its panel ' + JSON.stringify(frame));
  };
  await trial.getByRole('button', { name: 'Install pack & apply' }).waitFor();
  assert.equal(await trial.getByLabel('Hand asset').inputValue(), saved.id + '/ball');
  assert.equal(await trial.getByLabel('Mount', { exact: true }).inputValue(), held.hands[0].mount);
  assert.equal(Number(await trial.getByLabel('Scale', { exact: true }).inputValue()), held.hands[0].scale);
  await testFit('Copy hand settings');
  assert.deepEqual(JSON.parse(await page.evaluate(() => window.testCopy)).hands, held.hands);
  await checkFrame();
  await shot('hand-wide');
  await testFit('Left hand');
  await testFit('Run');
  await testFit('Portrait preview');
  await trial.getByLabel('Scale', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.hand-fit canvas.portrait')?.width === 540);
  await checkFrame();
  await shot('hand-library');
  await testFit('Cancel');
  await pack.getByRole('button', { name: 'Try in hand', exact: true }).first().click();
  await trial.getByLabel('Scale', { exact: true }).fill('0.22');
  assert.equal(await trial.getByLabel('Offset Y').inputValue(), '1.76');
  await testFit('Keep contact while scaling');
  await trial.getByLabel('Scale', { exact: true }).fill('0.24');
  assert.equal(await trial.getByLabel('Offset Y').inputValue(), '1.76');
  await trial.getByLabel('Scale', { exact: true }).fill('0.22');
  await trial.getByLabel('Model rotation Y').fill('17');
  await testFit('Save fit to pack');
  await pack.getByText(/Hand fit saved/).waitFor();
  const [savedFit] = await Promise.all([page.waitForEvent('download'), click('Export')]);
  const packed = JSON.parse(readFileSync(await savedFit.path(), 'utf8'));
  const { hand, asset, ...contact } = held.hands[0];
  assert.deepEqual(packed.models[0].handFit, { ...contact, scale: 0.22, rotation: [0, 17, 0], offset: [0, 1.76, 0] });
  assert.equal(packed.models[0].glb, saved.models[0].glb);
  await pack.getByRole('button', { name: 'Try in hand', exact: true }).first().click();
  assert.equal(await trial.getByLabel('Scale', { exact: true }).inputValue(), '0.22');
  await testFit('Clear saved pack fit');
  await pack.getByText(/Hand fit cleared/).waitFor();
  await click('Fit reward');
  const fit = page.locator('.reward-fit');
  assert.equal(await fit.getByLabel('Reward model').inputValue(), saved.id + '/ball-vox');
  await fit.getByRole('button', { name: 'Install pack & apply' }).waitFor();
  await fit.getByRole('button', { name: 'Detail', exact: true }).click();
  await shot('try-reward');
  await fit.getByRole('button', { name: 'Cancel' }).click();
  discardPack = true;
  await click('Close asset packs');
  assert(!discardPack);
  await btn('Asset packs').click();
  mark('Compare a textured GLB copy with MCP, keep the original and try the copy on');
  return packed;
}

async function installHandProps(packed) {
  const fit = page.locator('dialog.hand-fit');
  const press = (name) => fit.getByRole('button', { name, exact: true }).click();
  await btn('Hand props').click();
  await press('Try the lantern');
  await fit.getByLabel('Show on avatar').check();
  await press('Apply');
  await btn('Asset packs').click();
  const library = page.locator('dialog.pack-window');
  await library.getByLabel('Import pack files').setInputFiles({
    name: 'court.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(packed)),
  });
  const card = library.locator('.pack-card').filter({ hasText: 'Hand fit' });
  await card.getByRole('button', { name: 'Try in hand', exact: true }).click();
  assert.equal(await fit.getByRole('button', { name: 'Left hand' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await fit.getByLabel('Scale', { exact: true }).inputValue(), '0.22');
  await press('Right hand');
  await fit.getByText(/Applying replaces pocket/).waitFor();
  await press('Left hand');
  await fit.getByRole('button', { name: 'Copy hand settings', disabled: false }).waitFor();
  await fit.getByLabel('Show on avatar').check();
  await press('Copy hand settings');
  const expected = JSON.parse(await page.evaluate(() => window.testCopy)).hands;
  assert.equal(expected.find(h => h.hand === 'right').asset, 'pocket/beacon Harbor');
  assert.equal(expected.find(h => h.hand === 'left').rotation[1], 17);
  assert(expected.every(h => h.share));
  await shot('hands-equipped');
  await press('Avatar preview');
  const view = fit.getByLabel('Rotate avatar with drag or arrow keys');
  await view.waitFor();
  await view.press('ArrowRight');
  await shot('hands-avatar');
  await press('Run');
  await view.press('ArrowLeft');
  await view.press('ArrowLeft');
  await shot('hands-side');
  await press('Avatar preview');
  await press('Install pack & apply');
  await library.waitFor({ state: 'detached' });
  return expected;
}

async function trialParcel(owner) {
  await btn('Asset packs').click();
  const library = page.locator('dialog.pack-window');
  await library.getByRole('button', { name: 'Sky post', exact: true }).click();
  await library.getByRole('button', { name: 'Try in hand', exact: true }).click();
  const fit = page.locator('dialog.hand-fit');
  const click = (name) => fit.getByRole('button', { name, exact: true }).click();
  const mount = fit.getByLabel('Mount', { exact: true });
  const spacing = fit.getByLabel('Palm spacing in cm');
  const copy = async () => {
    await click('Copy hand settings');
    return JSON.parse(await page.evaluate(() => window.testCopy)).hands;
  };
  await spacing.waitFor();
  assert.equal(await mount.inputValue(), 'both');
  assert.equal(Number(await spacing.inputValue()), 35.3);
  await fit.getByText(/uses both hands/).waitFor();
  await fit.getByLabel('Scale', { exact: true }).fill('0.209');
  assert.equal(Number(await spacing.inputValue()), 17.7);
  await mount.selectOption('support');
  assert.equal((await copy()).length, 2, 'changing back brings back the other hand');
  await click('Left hand');
  await click('Reset fit');
  await spacing.fill('32');
  await fit.getByLabel('Offset Y').fill('2.072');
  await fit.getByText('Base sits 25 mm above the palms.', { exact: true }).waitFor();
  await click('Adjust height');
  assert.equal(await fit.getByLabel('Offset Y').inputValue(), '1.672');
  assert.equal(await fit.locator('.fit-advice').textContent(), '');
  await fit.getByLabel('Show on avatar').check();
  const hands = await copy();
  assert.equal(hands.length, 1);
  assert.equal(hands[0].span, 0.32);
  assert.equal(hands[0].hand, 'left');
  assert(hands[0].share);
  const { pack } = await owner('asset_pack_guide', { example: 'parcel' });
  const result = await owner('preview_hands', { pack, hands, pose: 'all', portrait: mobile, image: false });
  assert.deepEqual(result.hands, hands);
  assert.deepEqual(result.assets[0].contact.gapMm, { left: 0, right: 0 });
  assert(result.frames.every(f => f.props.length === 1 && !f.props[0].clipped && !f.props[0].coversCenter));
  await click('Run');
  await shot('parcel-first');
  await click('Avatar preview');
  const view = fit.getByLabel('Rotate avatar with drag or arrow keys');
  await view.waitFor();
  await view.press('ArrowLeft');
  await shot('parcel-body');
  await click('Hand detail');
  await view.press('ArrowDown');
  await view.press('ArrowDown');
  await shot('parcel-grip');
  await view.press('ArrowUp');
  await view.press('ArrowUp');
  await view.press('ArrowUp');
  await shot('parcel-label');
  await view.press('Home');
  await click('Full body');
  // A prop must share depth with the avatar. Recolour it on a still
  // frame and measure which pixels change from the front and the back.
  const pause = fit.getByRole('button', { name: 'Pause preview' });
  if (await pause.isVisible()) await pause.click();
  await click('Idle');
  const recolour = async (finish) => {
    const compare = (snap) => view.evaluate(async (canvas, before) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      if (before) { canvas.baseline = pixels; return 0; }
      let changed = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (Math.abs(pixels[i] - canvas.baseline[i]) + Math.abs(pixels[i + 2] - canvas.baseline[i + 2]) > 90) changed++;
      }
      delete canvas.baseline;
      return changed;
    }, snap);
    await compare(true);
    await fit.getByLabel('Prop finish').selectOption({ label: finish });
    await spacing.waitFor();
    return compare(false);
  };
  await view.press('ArrowRight');
  const front = await recolour('Festival');
  for (let i = 0; i < 8; i++) await view.press('ArrowRight');
  const back = await recolour('Harbor');
  assert(front > 500 && back < front / 4, 'The avatar should occlude the parcel from behind ' + JSON.stringify({ front, back }));
  await view.press('Home');
  await click('Avatar preview');
  await click('Jump');
  await click('Portrait preview');
  await page.waitForFunction(() => document.querySelector('.hand-fit canvas.portrait')?.width === 540);
  await shot('parcel-phone');
  if (values.parcel) {
    await click('Install pack & apply');
    await library.waitFor({ state: 'detached' });
    await btn('Save & reload').click();
    await page.getByText('Preview updated.', { exact: true }).last().waitFor();
    assert.deepEqual((await owner('read_scene', { game })).hands, hands);
  } else {
    await click('Cancel');
    await page.keyboard.press('Escape');
    await library.waitFor({ state: 'detached' });
  }
  mark('Fit a single parcel on two palms and check the same pose over MCP');
}

async function portablePack() {
  const pack = page.locator('.pack-window');
  const click = (name) => pack.getByRole('button', { name, exact: true }).click();
  const read = async () => {
    await click('Copy pack JSON');
    return JSON.parse(await page.evaluate(() => window.testCopy));
  };
  await click('Clover’s air mail');
  await pack.locator('.pack-prefab').waitFor();
  assert.equal(await pack.getByLabel('Preview prefab').inputValue(), 'delivery');
  await shot('delivery');
  const clover = await compareSize('clover');
  assert.equal(clover.asset,'airmail/clover');
  const studio = page.locator('.model-studio');
  const motion = (name) => studio.getByRole('button', { name, exact: true });
  await pack.getByRole('button', { name: 'Edit model', exact: true }).first().click();
  await motion('Motion').click();
  await studio.getByLabel('Animation clip').selectOption('Greet');
  await motion('Show all tracks').click();
  const key = motion('right at 0.46 seconds');
  if (mobile) await key.tap();
  else await key.click();
  const z = studio.getByLabel('Rotation · degrees Z');
  const angle = Number(await z.inputValue());
  assert(angle > 90);
  await shot('tracks');
  await motion('Copy pose').click();
  await motion('Select track left').click();
  await motion('Mirror pose').click();
  assert.equal(Number(await z.inputValue()), -angle);
  await motion('Undo model edit').click();
  await key.press('ArrowRight');
  assert.equal(await studio.getByLabel('Playhead seconds').inputValue(), '0.47');
  await motion('Undo model edit').click();
  await motion('Close model studio').click();
  await studio.waitFor({ state: 'detached' });
  await click('JSON');
  const original = await read();
  assert.deepEqual(original.models.map(m => m.design.id), ['clover', 'lamp', 'letter']);
  assert(original.models.every((file) => file.design && !file.glb));
  const edit = { ...original, name: 'Letters by the sea' };
  const source = pack.getByRole('textbox', { name: 'Pack JSON' });
  await source.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(JSON.stringify(edit, null, 2));
  assert.deepEqual(await read(), edit);
  await source.focus();
  await page.keyboard.press('ControlOrMeta+z');
  assert.deepEqual(await read(), original);
  await source.focus();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await click('Format pack');
  const [download] = await Promise.all([page.waitForEvent('download'), click('Export source')]);
  const buffer = readFileSync(await download.path());
  assert.deepEqual(JSON.parse(buffer.toString()), edit);
  assert(buffer.length < JSON.stringify(edit, null, 2).length / 2);
  await click('Preview');
  assert.equal(await pack.locator('.pack-title h2').textContent(), edit.name);
  discardPack = true;
  await pack.getByLabel('Import pack files').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer });
  await page.waitForFunction(() => document.querySelector('.pack-window:not([aria-busy]) .pack-prefab'));
  assert(!discardPack);
  await click('JSON');
  assert.deepEqual(await read(), edit);
  await click('Preview');
  discardPack = true;
  await click('Clover’s air mail');
  await pack.getByRole('heading', { name: original.name, exact: true }).waitFor();
  assert(!discardPack);
  mark('Edit and undo an entire animated quest, download it and reimport the source');
  await click('Use prefab');
  const prefab = page.locator('.prefab-editor');
  const logic = page.locator('.logic-editor');
  const fit = page.locator('.hand-fit');
  const press = (root, name) => root.getByRole('button', { name, exact: true }).click();
  if (mobile) await press(prefab, 'Show library');
  await prefab.getByRole('button', { name: /^Events/ }).click();
  if (mobile) await press(logic, 'Open inspector');
  await logic.getByLabel('Find node').selectOption('receive');
  await press(logic, 'Fit hand prop');
  const scale = fit.getByLabel('Scale', { exact: true });
  await scale.waitFor();
  assert.equal(await fit.getByLabel('Hand asset').inputValue(), 'airmail/letter');
  await press(fit, 'Left hand');
  await scale.waitFor();
  await press(fit, 'Run');
  await shot('hand');
  await press(fit, 'Apply');
  await logic.getByText('Left hand · Open palm').waitFor();
  await press(logic, 'Fit hand prop');
  await press(fit, 'Right hand');
  await press(fit, 'Cancel');
  await logic.getByText('Left hand · Open palm').waitFor();
  if (mobile) await press(logic, 'Close inspector');
  await press(logic, 'Undo change');
  if (mobile) await press(logic, 'Open inspector');
  await logic.getByText('Right hand · Open palm').waitFor();
  if (mobile) await press(logic, 'Close inspector');
  await press(logic, 'Close Logic');
  discardDefinition = true;
  await press(prefab, 'Close prefab editor');
  await prefab.waitFor({ state: 'detached' });
  assert(!discardDefinition);
  await btn('Asset packs').click();
  mark('Fit a quest prop on the opposite hand and undo without changing the game');
}

/** Share an original interaction inside the disposable service. The owner
 * starts with an empty library. Their collaborator owns the source pack. */
async function usePack(owner, friend) {
  const { pack } = await friend('asset_pack_guide', { example: 'crossing' });
  const { id, packRevision } = await friend('upload_asset_pack', { pack });
  await friend('publish_asset_pack', {
    id,
    packRevision,
    price: 0,
    confirmRights: true,
    description: 'Meet Tavi at the ferry. Tell the keeper when you are ready to cross.',
  });
  await btn('Asset packs').click();
  await sculpt(owner);
  const packed = await voxelCopy(friend);
  await portablePack();
  await btn('Marketplace').click();
  await page.locator('.pm-card').filter({ hasText: pack.name }).click();
  const select = page.locator('.pm-preview').getByLabel('Preview prefab');
  const image = page.locator('.pm-picture img');
  await image.waitFor();
  await page.locator('.pm-summary').getByText('choice', { exact: true }).waitFor();
  const main = await image.getAttribute('src');
  await shot('market');
  await select.selectOption('post');
  await page.locator('.pm-summary').getByText('1 part', { exact: true }).waitFor();
  await image.waitFor();
  assert.notEqual(await image.getAttribute('src'), main);
  await page.getByLabel('Library ID').fill('harbor');
  await btn('Get free pack').click();
  const packs = page.locator('.pack-window');
  await packs.locator('.pack-prefab option[value="ferry"]:checked').waitFor({ state: 'attached' });
  assert.equal(await packs.getByLabel('Preview prefab').inputValue(), 'ferry');
  await shot('pack');
  await packs.getByRole('button', { name: 'Use prefab' }).click();
  const editor = page.locator('.prefab-editor');
  await editor.waitFor();
  const place = editor.locator(mobile ? '.pf-compact' : '.pf-inspector').getByRole('button', { name: 'Place copy' });
  await place.click();
  await shot('copy');
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  const hands = await installHandProps(packed);
  await btn('Save & reload').click();
  await page.getByText('Preview updated.', { exact: true }).last().waitFor();
  const saved = await owner('read_scene', { game, includePrefabs: true });
  assert.deepEqual(saved.hands, hands);
  const held = await owner('preview_hands', { game, image: false, portrait: mobile, pose: 'all' });
  assert.deepEqual(held.hands, hands);
  assert(held.frames.every(f => f.props.every(p => p.screenPercent > 0 && !p.coversCenter)));
  mark('Install a saved hand fit, restore the other prop and confirm the hosted placements');
  assert.equal(saved.instances.length, 1);
  assert.equal(saved.instances[0].prefab, 'harbor__ferry');
  assert.equal(saved.objects.filter((o) => o.asset === 'harbor/signal Harbor').length, 2);
  assert(saved.objects.some((o) => o.id === 'lookout'));
  await trialParcel(owner);
  const latest = await owner('list_files', { game });
  assert(latest.ready && (values.parcel ? latest.revision !== saved.revision : latest.revision === saved.revision));
  mark('Find a shared interaction, inspect it and add it to the live preview');
  return latest;
}

async function storyJourney(connect) {
  const game = 'postbird-bay';
  const sizes = new Map();
  page.on('request', (request) => {
    if (!request.url().endsWith('/uploads/editor') || request.method() !== 'POST') return;
    const { tool } = request.postDataJSON();
    sizes.set(tool, request.postDataBuffer().length);
  });
  await page.getByLabel('Describe a game', { exact: true }).fill('');
  await btn('Postbird Bay').click();
  await btn('Playtest online').click();
  await btn('I accept the upload terms').click();
  await page.waitForSelector('.preview-metrics span');
  assert(sizes.get('create_game') < 512, 'A new story is created from a template without uploading GLBs');
  const [owner] = await connect();
  const initial = await owner('read_logic', { game, id: 'secret' });
  assert.equal(initial.nodes[0].title, 'Nell');
  mark('Host an editable story from New game');
  await shot('mail');
  await btn('Run tests').click();
  await page.waitForFunction(() => {
    const select = document.querySelector('[aria-label="Test scenario"]');
    return !select?.disabled && select?.selectedOptions[0]?.textContent.includes('Hatchday delivery');
  });
  await btn('Run').click();
  await page.locator('.lab-summary.passed').waitFor();
  await shot('test');
  mark('Complete the built-in two-player route');
  await btn('Close playtest').click();
  await btn('Scene').click();
  await page.locator('button[title="Visual rules, dialogue and HUD"]').last().click();
  await btn('Script').click();
  const script = page.locator('.lg-script');
  if (mobile) await btn('Browse script').click();
  const search = script.getByLabel('Search script', { exact: true });
  await search.fill('secret');
  await search.press('Enter');
  const reply = script.getByLabel('Second reply', { exact: true });
  await reply.fill('I’ll stop by soon');
  await reply.press('Tab');
  await script.locator('[data-action="no"]').click();
  await script.locator('[data-branch="no"]').waitFor();
  await shot('script');
  await btn('Undo change').click();
  assert.equal(await reply.inputValue(), initial.nodes[0].no);
  await btn('Redo change').click();
  await btn('Find in Logic').click();
  await btn('Script').click();
  assert.equal(await reply.inputValue(), 'I’ll stop by soon');
  await page.locator('dialog.logic-editor').getByRole('button', { name: 'Apply', exact: true }).click();
  await btn('Save & reload').click();
  await page.getByText('Preview updated.', { exact: true }).last().waitFor();
  assert(sizes.get('edit_logic') < 512 && !sizes.has('update_scene'), 'A one-line change does not upload the scene');
  const updated = await owner('read_logic', { game, id: 'secret' });
  assert.notEqual(updated.revision, initial.revision);
  assert.deepEqual(updated.nodes[0], { ...initial.nodes[0], no: 'I’ll stop by soon' });
  const revision = updated.revision;
  const { tests: [{ id, testRevision }] } = await owner('list_playtests', { game, revision });
  const { report } = await owner('run_playtest', { game, revision, savedTest: { id, testRevision } });
  assert.ok(report.passed && report.checks.length === 16);
  mark('Edit a reply, review the branch and rerun the saved test over MCP');
  assert.deepEqual(errors, []);
  save(values.json, { chrome: browser.version(), viewport, steps, bytes: Object.fromEntries(sizes) });
}

async function journey({ connect, library, origin }) {
  let invite;
  page.on('dialog', async (d) => {
    if (d.type() === 'prompt' && /Share only/.test(d.message())) {
      invite = d.defaultValue();
      await d.dismiss();
    } else if (d.type() === 'confirm' && d.message() === 'Discard your unsaved pack edits?' && discardPack) {
      discardPack = false;
      await d.accept();
    } else if (d.type() === 'confirm' && d.message() === 'Discard your prefab changes?' && discardDefinition) {
      discardDefinition = false;
      await d.accept();
    } else if (d.type() === 'confirm' && d.message().startsWith('Publish the tested version of ' + game + '?')) await d.accept();
    else {
      errors.push('Unexpected Studio dialog');
      await d.dismiss();
    }
  });
  started = performance.now();
  await page.goto(site + '/?server=' + encodeURIComponent(origin.replace(/^http/, 'ws')), { waitUntil: 'domcontentloaded' });
  // Open even before the first game has finished its own startup.
  await btn('Create a game').click();
  const idea = page.getByLabel('Describe a game', { exact: true });
  await idea.waitFor();
  await page.waitForFunction(
    () => [...document.querySelectorAll('.start-template img')].filter((i) => i.complete && i.naturalWidth > 0).length === 7,
  );
  await page.locator('.start-template img').evaluateAll((nodes) => Promise.all(nodes.map((node) => node.decode())));
  await shot('new');
  await idea.fill('A delivery quest at dusk called Cloud Landing');
  assert.equal(await btn('Postbird Bay').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('.start-hint').textContent(), /Cloud Landing/);
  if (values.story) return storyJourney(connect);
  await idea.fill('A meadow treasure hunt with 8 hearts and a blue jacket called Orchard Trail');
  assert.equal(await btn('Treasure hunt').getAttribute('aria-pressed'), 'true');
  await btn('Gate race').click();
  assert.equal(await btn('Gate race').getAttribute('aria-pressed'), 'true');
  await btn('Treasure hunt').click();
  await idea.press('Enter');
  await page.locator('.studio-applied').waitFor();
  mark('Describe a local game');
  await shot('local');
  await btn('Expand preview').click();
  assert.equal(await btn('Player view').getAttribute('aria-pressed'), 'true');
  const canvas = page.locator('.studio-canvas').first();
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await btn('Return to spawn').click();
  await btn('Map view').click();
  assert.equal(await btn('Map view').getAttribute('aria-pressed'), 'true');
  await btn('Player view').click();
  await btn('Game cover').click();
  const crop = page.locator('.cover-studio .cs-preview.loaded canvas');
  assert(await crop.evaluate((c) => c.width === 960 && c.height === 540 && c.toDataURL('image/jpeg').length > 24000));
  await shot('cover');
  await btn('Save cover').click();
  await btn('Edit game cover').waitFor();
  mark('Frame a cover from spawn');
  await btn('Close Game').click();
  if (mobile) await btn('Toggle inspector').click();
  await btn('Playtest online').click();
  const terms = page.getByRole('link', { name: 'Read the upload terms' });
  await terms.waitFor();
  assert.equal(await terms.getAttribute('href'), site + '/upload-terms.html');
  assert.equal(library.records().length, 0);
  await shot('terms');
  await btn('I accept the upload terms').click();
  await page.waitForSelector('.preview-metrics span');
  await btn('Playtest').click();
  await btn('Assistant').waitFor();
  const [owner, friend] = await connect();
  const draft = await owner('list_files', { game });
  assert(draft.ready && draft.play && !library.current(game));
  assert(draft.files.some((f) => f.path === 'blockyard.cover.jpg' && f.bytes > 10000));
  assert.equal(new URL(draft.play).origin, site);
  assert.equal((await owner('read_scene', { game })).settings.template, 'hunt');
  mark('Build a hosted draft');
  await btn('Assistant').click();
  await btn('Copy pairing prompt').click();
  await page.waitForFunction(() => window.testCopy?.includes('studio_next'));
  const pair = await page.evaluate(() => JSON.parse(window.testCopy.match(/\{[^{}]*"waitSeconds":\d+\}/)[0]));
  assert.equal(pair.game, game);
  const input = page.getByLabel('Message your assistant');
  if (!mobile) {
    await page.locator('.cm-content').click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await btn('Attach file selection').click();
    await page.locator('.chat-context span').waitFor();
  }
  await btn('Request a proposal').click();
  await input.fill('Add a bench at the lookout and check that both players can move.');
  const request = await callAndRead(owner, pair, input);
  assert(request.propose && request.revision === draft.revision);
  if (!mobile) assert.equal(request.selection?.path, 'server.ts');
  const turn = { game, session: pair.session, request: request.request };
  await owner('studio_reply', { ...turn, progress: true, message: 'Checking the spawn and the lookout…' });
  const suggestion = await owner('studio_propose', {
    ...turn,
    revision: request.revision,
    message: 'A tall orchard bench would face the path. Both players can move away from spawn.',
    scene: { objects: [{ op: 'add', object: { id: 'lookout', x: -2, y: 70, z: -1, asset: 'Bench Tall Orchard', yaw: 45 } }] },
    test: {
      players: 2,
      steps: [{ ticks: 30 }, { ticks: 30, inputs: [{ keys: ['KeyW'] }, { keys: ['KeyA'] }] }],
      checks: [
        { metric: 'distance', min: 1 },
        { metric: 'distance', player: 2, min: 1 },
      ],
    },
  });
  assert.equal(suggestion.test.checks.length, 2);
  assert(suggestion.test.checks.every((c) => c.passed));
  assert.equal((await owner('list_files', { game })).revision, draft.revision);
  await btn('Review proposal').click();
  await page.locator('.proposal-test').waitFor();
  await shot('proposal');
  await btn('Apply & rebuild').click();
  await page.getByText('Applied and rebuilt', { exact: true }).waitFor();
  let updated = await owner('list_files', { game });
  assert(updated.ready && updated.revision !== draft.revision && !library.current(game));
  assert((await owner('read_scene', { game })).objects.some((o) => o.id === 'lookout'));
  mark('Pair, propose, test, review and apply');
  await btn('Review changes').click();
  await page.locator('.live-history [data-version="' + draft.revision + '"][aria-pressed="true"]').waitFor();
  await btn('Close history').click();
  if (mobile) await btn('Hide assistant').click();
  await btn('Playtest').click();
  await page.waitForSelector('.preview-metrics span');
  await btn('Allow MCP capture').click();
  await btn('Stop MCP capture').waitFor();
  const captured = await owner('capture_preview', { game, revision: updated.revision });
  assert(captured.image?.mimeType === 'image/jpeg' && captured.metrics.width > 0);
  await btn('Stop MCP capture').click();
  await shot('preview');
  mark('Inspect the guest preview');
  // A test saved visually can be run and updated by the creator's local
  // client without touching the draft, and inspected in Studio again.
  await btn('Run tests').click();
  const lab=page.locator('.lab-tests');
  const idle=()=>page.locator('.lab-tests[aria-busy=false]').waitFor();
  await idle();
  await lab.getByLabel('Test scenario').selectOption('pair');
  await btn('Step 3 · Jump').click();
  await btn('Check this step').click();
  await lab.getByLabel('Metric',{exact:true}).last().selectOption('alive');
  await lab.getByLabel('Test name').fill('Two-player jump');
  await btn('Save test').click();
  await idle();
  const version={game,revision:updated.revision};
  const saved=(await owner('list_playtests',version)).tests[0];
  const savedTest={id:saved.id,testRevision:saved.testRevision};
  assert(saved.title==='Two-player jump' && saved.checks===3);
  const result=await owner('run_playtest',{...version,savedTest});
  assert(result.report.passed && result.report.checks.at(-1).tick===59);
  const {plan}=(await owner('list_playtests',{...version,id:saved.id})).test;
  plan.checks.push({metric:'health',player:2,step:3,max:-1});
  await owner('save_playtest',{...version,title:saved.title,plan,savedTest});
  await btn('Refresh saved tests').click();
  await idle();
  await btn('Run').click();
  await lab.locator('.trial-issue').waitFor();
  assert.equal(await lab.getByLabel('Test checkpoint').inputValue(),'3');
  assert.match(await lab.locator('.trial-issue').textContent(),/P2 health/);
  await shot('checkpoint');
  await btn('Next checkpoint').click();
  assert.equal(await lab.getByLabel('Test checkpoint').inputValue(),'4');
  await btn('Edit test').click();
  await btn('Checks').click();
  await btn('Remove check 4').click();
  await btn('Save test').click();
  await idle();
  await btn('Run').click();
  await lab.locator('.lab-summary.passed').waitFor();
  assert.equal(await lab.locator('.trial-check.passed').count(),3);
  assert.equal((await owner('list_files',{game})).revision,version.revision);
  await shot('test');
  mark('Save, replay and debug a shared test');
  await btn('Playtest').click();
  await btn('Scene').click();
  if (values.packs) updated = await usePack(owner, friend);
  await page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'lookout' }) })
    .last()
    .selectOption({ index: 1 });
  await page.locator('.scene-request summary').last().click();
  await page.getByLabel('Object change').last().fill('Explain what this object does.');
  await btn('Ask in Studio').click();
  const question = await callAndRead(owner, pair, input);
  assert.equal(question.selection?.object, 'lookout');
  await owner('studio_reply', {
    game,
    request: question.request,
    session: pair.session,
    message: 'It is a seat by the path. <img src="invalid">',
  });
  await page.waitForFunction(() => document.querySelector('.chat-answer:last-child p')?.textContent.includes('<img'));
  assert.equal(await page.locator('.chat-thread img').count(), 0);
  await btn('Disconnect chat').click();
  await status('Offline');
  assert.equal((await owner('studio_next', { ...pair, waitSeconds: 0 })).status, 'closed');
  await btn('Hide assistant').click();
  if (mobile) await btn('Toggle inspector').click();
  await btn('Invite editor').click();
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"].studio-workspace'));
  assert(invite, 'Missing invitation');
  await friend('join_project', { code: invite });
  const partner = await friend('list_files', { game });
  assert(!partner.owner && !partner.canPublish && partner.revision === updated.revision);
  mark('Attach a scene object and invite a collaborator');
  await btn('Publish…').click();
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"].studio-workspace'));
  assert(library.current(game), 'The local release was not created');
  assert.equal((await owner('list_files', { game })).published, library.current(game).version);
  mark('Publish on the disposable server');
  const { hosted } = await owner('list_games');
  const link = hosted.find((item) => item.game === game).play;
  assert.equal(new URL(link).origin, site);
  const ownerContext = page.context();
  const guest = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  await guest.route(/^https?:/, (r) => ([site, origin].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort()));
  page = await guest.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
  await page.goto(link, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.home.ready');
  if (!(await page.locator('.home-play').isVisible())) await page.locator('.home-launch').click();
  // The visible Play button deliberately passes its trusted gesture through
  // to the isolated frame. Target its actual position, as a player would.
  const { x, y } = await page.locator('.home-play').evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => Number.isFinite(a.effect?.getTiming().iterations))
        .map((a) => a.finished.catch(() => {})),
    );
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.waitForFunction(() => document.querySelector('.home.hidden') && document.querySelector('iframe.game-frame'));
  const src = new URL(await page.locator('iframe.game-frame').getAttribute('src'));
  assert.equal(src.searchParams.get('game'), game);
  const frame = page.frameLocator('iframe.game-frame');
  await frame.locator('canvas#view').waitFor({ state: 'visible' });
  const hud = frame.locator('.by-run-score');
  await hud.waitFor({ state: 'visible' });
  assert.match(await hud.innerText(), /8/);
  await page.waitForFunction(() => {
    const el = document.querySelector('.home');
    return !el || +getComputedStyle(el).opacity === 0 || el.getClientRects().length === 0;
  });
  if (mobile) {
    const allow = frame.locator('.touch-rotate-anyway');
    await allow.tap();
    await allow.waitFor({ state: 'hidden', timeout: 4000 });
    await frame.locator('.touch-pause').waitFor({ state: 'visible' });
    await frame
      .locator('body.upright-ok')
      .evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.touch-rotate:visible').count(), 0);
  }
  // Wait for the game canvas to finish fading in and the frame to composite.
  await frame.locator('canvas#view:not(.fading)').waitFor();
  await page.waitForTimeout(350);
  await shot('released');
  if (values.packs && values.screenshots) await meetGuest(origin);
  mark('Play the release as a signed-out guest');
  if (values.packs) {
    page = await ownerContext.newPage();
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
    const rooms = [], requests = [];
    page.on('websocket', socket => rooms.push(new URL(socket.url()).pathname));
    page.on('request', req => requests.push(new URL(req.url()).pathname));
    await page.goto(draft.studio, { waitUntil: 'domcontentloaded' });
    await btn('Playtest').waitFor();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"].studio-workspace'));
    assert.equal(new URL(page.url()).searchParams.get('studio'), draft.previewId);
    assert.deepEqual(rooms, [], 'a draft link must not join the previous game');
    await page.locator('.studio-connect').click();
    await page.locator('.live-setup').waitFor();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"].studio-workspace'));
    assert(!requests.some(p => /\.wasm(\.bin)?$|\/runtime-|^\/(community|ratings|me\/achievements)$/.test(p)),
      'defer game, social and discovery requests while editing');
    assert.equal(await page.getByLabel('Prompt project').inputValue(),draft.previewId);
    await shot('connect');
    await btn('Close studio').click();
    await page.waitForSelector('.home.ready');
    assert.equal(rooms.length, 1);
    mark('Reopen the draft link and MCP setup before joining a single room');
    await page.locator('.home-menu-item').filter({ hasText: 'Your games' }).waitFor({ state: 'attached' });
    assert.equal(await page.locator('.locker-screen,.mygames-screen').count(), 0, 'closed panels do not build on launch');
    await btn('Account').click();
    await btn('Your games').click();
    const mine = page.getByRole('dialog', { name: 'Your games' });
    await mine.locator('a.mygames-button').first().waitFor();
    assert.equal(await mine.locator('a.mygames-button').first().getAttribute('href'), link);
    await mine.getByRole('button', { name: 'Copy link', exact: true }).first().click();
    assert.equal(await page.evaluate(() => window.testCopy), link, 'Your games and MCP share the same release');
    await shot('your-games');
    await mine.getByRole('button', { name: 'Close', exact: true }).click();
    await btn('Account').click();
    await page.locator('button.home-menu-item').filter({ hasText: 'Your look' }).click();
    const locker = page.getByRole('dialog', { name: 'Your look' });
    await locker.locator('.locker-preset').first().waitFor();
    await shot('your-look');
    await locker.getByRole('button', { name: 'Close', exact: true }).click();
    await locker.waitFor({ state: 'hidden' });
    mark('Open the signed-in game list and Locker on demand');
  }
  assert.deepEqual(errors, []);
  save(values.json, { chrome: browser.version(), viewport, steps });
}
try {
  if (values.connect) {
    const { verifyConnection } = await import('./connect.mjs');
    const { connect, origin } = await start();
    started = performance.now();
    const setup = await verifyConnection({ page, site, origin, connect, mark, shot, slow: !!values.slow });
    assert.deepEqual(errors, []);
    save(values.json, { chrome: browser.version(), viewport, setup, steps });
  } else if (values.hosted) {
    const { hosted } = await import('./hosted.mjs');
    const { connect, origin } = await start();
    const [, creator] = await connect();
    const samples = await hosted({ browser, creator, origin, site, owner: page.context(), viewport, mobile, slow: !!values.slow });
    save(values.json, { chrome: browser.version(), viewport, samples });
  } else await journey(await start());
} catch (error) {
  if (page) {
    await shot('failure').catch(() => {});
    console.error(
      await page
        .locator('.live-note,.studio-message,.chat-notice')
        .allTextContents()
        .catch(() => []),
      errors,
    );
  }
  throw error;
} finally {
  await browser?.close();
  for (const client of clients) await client.close();
  if (server) await server.close();
  else accounts?.close();
  await vite?.close();
  await host?.close();
  rmSync(root, { recursive: true, force: true });
}
