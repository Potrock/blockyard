import assert from 'node:assert/strict';

// Hold back the main module. The small async entry can finish on its own.
// Check the exact socket before and after the runtime takes control.
async function verifyOpening(context, url, kind) {
  const page = await context.newPage();
  let resume;
  const held = new Promise(resolve => { resume = resolve; });
  const address = new URL(url('skyship'));
  if (kind === 'recent') address.searchParams.delete('game');
  if (kind === 'private') address.searchParams.set('room', 'bench123');
  if (kind === 'shard') address.searchParams.set('shard', '2');
  try {
    await page.route('**/assets/main-*.js', async route => {
      await held;
      await route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('voxel.recent', JSON.stringify([{ id: 'golf', at: Date.now() }]));
      window.rooms = [];
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          const url = new URL(this.url);
          window.rooms.push([url.pathname, url.searchParams.get('shard')]);
        }
      };
      document.addEventListener('load', event => {
        if (event.target instanceof HTMLScriptElement && event.target.src.includes('/assets/welcome-')) window.opened = true;
      }, true);
    });
    await page.goto(address.href, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.opened, null, { timeout: 6000 }).catch(async error => {
      throw Error(kind + ' welcome did not load ' + await page.evaluate(() => JSON.stringify([document.readyState, window.rooms])), {cause:error});
    });
    const paths = () => page.evaluate(() => window.rooms);
    const selected = [[kind === 'recent' ? '/golf' : kind === 'private' ? '/skyship/bench123' : '/skyship', kind === 'shard' ? '2' : null]];
    assert.deepEqual(await paths(), kind === 'recent' ? selected : [], 'only a public room connects before the runtime');
    resume();
    await page.waitForFunction(() => window.rooms.length);
    if (kind !== 'shard') await page.locator('.home.ready').waitFor();
    assert.deepEqual(await paths(), selected, 'connect once to the chosen room');
  } finally {
    resume();
    await page.close();
  }
}

async function verifyStudioStart(context, address, packed, client, standalone) {
  const setup = new URL(address);
  setup.searchParams.set('studio', 'local');
  if (standalone) setup.searchParams.delete('server');
  const page = await context.newPage();
  const requests = new Set(), rooms = [];
  page.on('request', req => requests.add(new URL(req.url()).pathname));
  page.on('websocket', socket => rooms.push(new URL(socket.url()).pathname));
  try {
    await page.goto(setup.href, { waitUntil: 'domcontentloaded' });
    await page.getByLabel('Describe a game', { exact: true }).waitFor();
    assert.deepEqual(rooms, [], 'editing alone should never reserve a room');
    assert(!requests.has(client), 'no game-specific code before leaving Studio');
    assert(![...requests].some(p => /\.wasm(\.bin)?$|\/runtime-/.test(p)), 'no game engine behind the editor');
    await page.getByRole('button', { name: 'Close studio', exact: true }).click();
    if (standalone) {
      await page.locator('.home.local').waitFor();
      await page.getByRole('button', { name: 'Open Studio', exact: true }).click();
      await page.locator('.studio[open]').waitFor();
      assert.equal(await page.locator('.home-join[open]').count(), 0);
      assert.deepEqual(rooms, [], 'local drafts also work on a static host');
    } else {
      await page.locator('.home.ready').waitFor();
      assert.deepEqual(rooms, ['/' + setup.searchParams.get('game')]);
      assert(requests.has(packed) && requests.has(client), 'resume the selected game with the compressed engine');
    }
    assert(!new URL(page.url()).searchParams.has('studio'));
  } finally {
    await page.close();
  }
}

/** Exercise the production hub with a fresh profile, isolated from timing samples. */
export async function verifyHub(browser, catalog, url) {
  const [initial, a, b, c, d] = catalog;
  assert(d, 'The card budget check needs the production catalog');
  const context = await browser.newContext();
  const errors = [];
  context.on('weberror', error => errors.push(error.error().message));
  try {
    const page = await context.newPage();
    const requests = new Set();
    const external = new Set();
    let sockets = 0;
    page.on('request', req => {
      const at = new URL(req.url());
      requests.add(at.pathname);
      if (at.hostname === 'fonts.googleapis.com' || at.hostname === 'fonts.gstatic.com') external.add(at.hostname);
    });
    page.on('websocket', () => sockets++);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
      Object.defineProperty(navigator, 'connection', { value: { saveData: false } });
    });
    await page.goto(url(initial), { waitUntil: 'domcontentloaded' });
    await page.locator('.home.ready').waitFor();
    const standalone = !await page.locator('meta[name="blockyard-host"]').count();
    const files = await page.evaluate(() => Object.fromEntries(
      [...document.querySelectorAll('meta[name="blockyard-client"]')].map(node => [node.dataset.game, node.content])));
    assert.deepEqual(Object.keys(files).sort(), [...catalog].sort(), 'every built-in has a hashed entry');
    const packed = await page.locator('meta[name="blockyard-engine"]').getAttribute('content');
    assert.match(packed, /^\/assets\/voxel_engine_bg-[\w-]+\.wasm\.bin$/);
    const original = packed.slice(0, -4);
    assert(requests.has(packed) && !requests.has(original), 'one compressed engine download');
    assert(![...requests].some(path => /^\/assets\/(mygames|locker)-/.test(path)), 'load owner panels on demand');
    const cards = await page.evaluate(() => Object.fromEntries(
      [...document.querySelectorAll('meta[name="blockyard-card"]')].map(node => [node.content, node.dataset.cover])));
    const art = await page.locator('.home-card img').evaluateAll(images => images.map(image => image.getAttribute('src')));
    assert.equal(art.length, catalog.length);
    assert(art.every(src => src in cards), 'the shelf uses generated card art');
    assert.equal(Object.values(cards).filter(src => requests.has(src)).length, 1, 'only the featured cover loads in full');
    const thumbnail = page.locator(`.home-card[data-game="${a}"] img`);
    await thumbnail.evaluate(img => { img.loading = 'eager'; return img.decode(); });
    assert.equal(await thumbnail.evaluate(img => img.naturalWidth), 512, 'the compact cover can be decoded');
    const card = game => page.locator(`.home-card[data-game="${game}"]`).first();
    const count = game => page.locator(`link[rel="modulepreload"][href="${files[game]}"]`).count();
    const point = (game, type = 'pointerover', pointerType = 'mouse') =>
      card(game).dispatchEvent(type, { bubbles: true, pointerType, isPrimary: true, button: 0 });

    // Ignore short hover, scrolling touch, restricted devices and user uploads.
    await point(a);
    await point(a, 'pointerout');
    await point(b, 'pointerover', 'touch');
    await page.waitForTimeout(220);
    assert.equal(await count(a), 0);
    assert.equal(await count(b), 0);
    await page.evaluate(() => { navigator.connection.saveData = true; });
    await point(a);
    await page.waitForTimeout(220);
    assert.equal(await count(a), 0);
    await page.evaluate(() => { navigator.connection.saveData = false; });
    await card(c).evaluate(button => { button.dataset.game = 'unlisted-upload'; });
    const before = await page.locator('link[rel="modulepreload"]').count();
    await point('unlisted-upload');
    await page.waitForTimeout(220);
    assert.equal(await page.locator('link[rel="modulepreload"]').count(), before);
    await card('unlisted-upload').evaluate((button, game) => { button.dataset.game = game; }, c);

    // Focus really fetches the module. A second item can be warmed after
    // the cooldown. The third must wait for explicit navigation.
    const firstRoom = sockets;
    assert.equal(firstRoom, 1, 'the runtime takes over a single connection on cold load');
    await card(a).focus();
    await page.waitForFunction(file => !!document.querySelector(`link[rel="modulepreload"][href="${file}"]`), files[a]);
    await point(b);
    await page.waitForTimeout(225);
    assert.equal(await count(b), 0, 'cooldown');
    await page.waitForTimeout(730);
    await point(b);
    await page.waitForTimeout(1000);
    assert.equal(await count(b), 1);
    await point(c);
    await page.waitForTimeout(230);
    assert.equal(await count(c), 0, 'at most two speculative modules');
    assert(requests.has(files[a]) && requests.has(files[b]));
    assert.equal(sockets, firstRoom, 'never open a room on hover');
    await card(c).click();
    await page.waitForFunction(game => document.querySelector('.home.ready') && new URL(location.href).searchParams.get('game') === game, c);
    const chosen = await card(c).locator('img').getAttribute('src');
    await page.waitForFunction(full => document.querySelector('.home-cover').style.backgroundImage.includes(full), cards[chosen]);
    await point(d);
    await page.waitForTimeout(235);
    assert.equal(await count(d), 1, 'the budget resets on selection');
    const standardFonts = await page.evaluate(async () => Promise.all(['Inter', 'Silkscreen', 'Anton', 'Barlow Condensed', 'Bungee', 'Cinzel', 'Oswald', 'Barlow']
      .map(async name => (await document.fonts.load(`600 14px "${name}"`, 'Blockyard')).length)));
    assert(standardFonts.every(n => n > 0), 'the standard font faces are available in the build');
    assert.equal(external.size, 0, 'standard fonts stay local');
    assert.equal(await page.locator('.home-face').getAttribute('width'), null, 'no portrait in a closed dialog');
    await page.locator('.home-launch').click();
    await page.waitForFunction(() => {
      const face = document.querySelector('.home-face');
      return face.width === 96 && face.getContext('2d').getImageData(0, 0, 96, 96).data.some((v, i) => i % 4 === 3 && v);
    });
    await page.close();

    for (const kind of ['recent', 'private', 'shard']) await verifyOpening(context, url, kind);
    await verifyStudioStart(context, url(a), packed, files[a], false);
    if (standalone) await verifyStudioStart(context, url(a), packed, files[a], true);

    // Recover if a cache returns an invalid compressed stream.
    const stale = await context.newPage();
    const attempts = [];
    stale.on('request', req => {
      const path = new URL(req.url()).pathname;
      if (path === packed || path === original) attempts.push(path);
    });
    await stale.route('**/*.wasm.bin', route => route.fulfill({ body: 'corrupt', contentType: 'application/octet-stream' }));
    await stale.goto(url(initial), { waitUntil: 'domcontentloaded' });
    await stale.locator('.home.ready').waitFor();
    assert.deepEqual(attempts, [packed, original], 'a broken compressed download falls back once');
    await stale.close();

    // Without stream support, load the raw engine. Lose a real socket
    // just after welcome, while the engine is loading.
    const retry = await context.newPage();
    const legacy = new Set();
    retry.on('request', req => legacy.add(new URL(req.url()).pathname));
    await retry.addInitScript(() => {
      Object.defineProperty(window, 'DecompressionStream', { value: undefined });
      let dropped = false;
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          if (dropped) return;
          dropped = true;
          this.addEventListener('message', () => this.close(4003, 'Test room restarting'), { once: true });
        }
      };
    });
    await retry.goto(url(initial), { waitUntil: 'domcontentloaded' });
    await retry.locator('.home-notice').filter({ hasText: /retry/i }).waitFor({ timeout: 9000 }).catch(async error => {
      const status = await retry.locator('.home-play-label').first().textContent({ timeout: 500 }).catch(() => '');
      throw new Error(`No retry after a lost welcome. ${errors.join(' ')} ${status}`, { cause: error });
    });
    assert.equal(await retry.locator('.home.ready').count(), 0);
    await retry.locator('.home-launch').click();
    await retry.locator('.home.ready .home-play:enabled').waitFor({ state: 'attached' });
    assert(legacy.has(original) && !legacy.has(packed), 'the raw fallback is preloaded without stream support');
    assert.deepEqual(errors, []);
    console.log('Hub checks passed for card art, portrait, preloads, data saving, engine fallbacks, public and private rooms, selection and reconnect.');
  } finally {
    await context.close();
  }
}
