// Measure creator games under the same conditions as the built-in benchmark.
// Publish only into test:studio's temporary server, with the disposable editor.
import assert from 'node:assert/strict';
import { probe } from './probe.mjs';
import { throttle } from './throttle.mjs';

export async function hosted({ browser, creator, origin, site, owner, viewport, mobile, slow }) {
  const draft = await creator('create_game', { template: 'postbird', title: 'Postbird Field Trip' });
  assert(draft.ready && draft.game && draft.play);
  const published = await creator('publish_game', { game: draft.game, revision: draft.revision });
  assert(published.published);
  const release = (await creator('list_games')).hosted.find((item) => item.game === draft.game);
  const samples = [];

  async function sample(kind, href, id, ctx) {
    const link = new URL(href);
    assert.equal(link.origin, site);
    assert.equal(link.searchParams.get('server'), origin.replace(/^http/, 'ws'));
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    if (kind === 'return') {
      // Reopen the hub without an explicit selection, as a returning player.
      link.searchParams.delete('game');
      await page.addInitScript((id) => {
        if (self === top) localStorage.setItem('voxel.recent', JSON.stringify([{ id, at: Date.now() }]));
      }, id);
    }
    const requests = [];
    const rooms = [];
    const errors = [];
    const devtools = await ctx.newCDPSession(page);
    await devtools.send('Network.enable');
    await devtools.send('Network.setBlockedURLs', { urls: ['https://*'] });
    if (slow) await throttle(devtools);
    await page.addInitScript(probe, { gameplay: false });
    if (slow)
      await page.addInitScript(() => {
        if (self === top)
          localStorage.setItem(
            'voxel.settings.v1',
            JSON.stringify({
              performanceMode: true,
              autoQuality: false,
              renderScale: 0.8,
              shadows: 'off',
              msaa: false,
              clouds: false,
              renderDistance: 6,
            }),
          );
      });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('requestfinished', (request) => requests.push(request));
    page.on('websocket', (socket) => {
      const url = new URL(socket.url());
      rooms.push({ path: url.pathname, ticket: url.searchParams.has('ticket') });
    });
    try {
      await page.goto(link.href, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.bench.ready >= 0);
      const frame = await page
        .locator('iframe.game-frame')
        .elementHandle()
        .then((el) => el.contentFrame());
      assert(frame && (await frame.evaluate(() => self.origin === 'null')), 'the creator game runs in its own opaque frame');
      const top = await page.evaluate(() => ({ at: performance.timeOrigin, ready: Math.round(window.bench.ready) }));
      const timing = await frame.evaluate((start) => {
        const b = window.bench;
        const elapsed = (at) => Math.round(performance.timeOrigin - start + at);
        return { frame: elapsed(0), connect: elapsed(b.connect), welcome: elapsed(b.welcome) };
      }, top.at);
      const files = await Promise.all(
        requests
          .filter((req) => req.url().startsWith('http'))
          .map(async (req) => {
            const { pathname: path, origin: source } = new URL(req.url());
            const { responseBodySize: bytes } = await req.sizes().catch(() => ({}));
            const { startTime, responseEnd } = req.timing();
            const start = Math.round(startTime - top.at);
            return { path, host: source === site ? 'site' : 'game', start, end: start + Math.round(responseEnd), bytes: bytes ?? 0 };
          }),
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(rooms, [{ path: '/' + id, ticket: kind === 'account' }], 'join only the chosen game, with the right identity');
      const code = requests.filter((req) => new URL(req.url()).pathname.endsWith('/client.js'));
      assert(code.length && code.every((req) => req.frame() === frame), 'only the frame may load the client');
      assert.equal(files.filter((f) => f.path === '/g/' + id).length, 1, 'use one release manifest for the hub and frame');
      const duplicates = files.filter(
        (f) => f.host === 'site' && /\/assets\/(?:three\.|runtime-|characterview-|voxel_engine_bg-)/.test(f.path),
      );
      assert.deepEqual(duplicates, [], 'no unused 3D engine in the surrounding hub');
      const bytes = files.reduce((n, f) => n + f.bytes, 0);
      const sample = { kind, slow, play: top.ready, ...timing, bytes, files };
      console.log(
        kind,
        '  frame',
        timing.frame,
        'ms   welcome',
        timing.welcome,
        'ms   Play',
        top.ready,
        'ms  ',
        Math.round(bytes / 1024),
        'KiB',
      );
      samples.push(sample);
      if (kind === 'preview' || kind === 'account') {
        const pick = page.locator('.home-card[data-game="skyship"]').first();
        if (mobile) await pick.tap();
        else await pick.click();
        await page.waitForFunction(
          () =>
            document.querySelector('.home.ready') &&
            !document.querySelector('iframe.game-frame') &&
            new URL(location.href).searchParams.get('game') === 'skyship',
        );
        assert.deepEqual(rooms.slice(1), [{ path: '/skyship', ticket: false }], 'return directly to a built-in');
        assert.deepEqual(errors, []);
      }
    } finally {
      await page.close();
    }
  }
  const guest = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  try {
    await sample('guest', release.play, draft.game, guest);
    await sample('return', release.play, draft.game, guest);
    await sample('account', release.play, draft.game, owner);
    await sample('preview', draft.play, draft.previewId, guest);
    // A slow frame cannot trap the visitor on a loading card. Pick a
    // different game before the frame has its own title or room.
    const waiting = await guest.newPage();
    let resume;
    const held = new Promise((resolve) => {
      resume = resolve;
    });
    const connected = [];
    waiting.on('websocket', (socket) => connected.push(new URL(socket.url()).pathname));
    try {
      await waiting.route('**/frame.html?*', async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      const requested = waiting.waitForRequest('**/frame.html?*', { timeout: 10000 });
      await waiting.goto(release.play, { waitUntil: 'domcontentloaded' });
      await requested;
      await waiting.locator('.home-card[data-game="sandbox"]').first().click();
      await waiting.waitForFunction(() => document.querySelector('.home.ready') && !document.querySelector('iframe.game-frame'));
      assert.deepEqual(connected, ['/sandbox'], 'only open the game the visitor stayed for');
    } finally {
      resume();
      await waiting.close();
    }
    const direct = await guest.newPage();
    const clients = [];
    direct.on('request', (req) => {
      if (new URL(req.url()).pathname.endsWith('/client.js')) clients.push(req.frame());
    });
    try {
      const target = new URL('/', site);
      target.searchParams.set('server', origin.replace(/^http/, 'ws') + '/' + draft.game);
      await direct.goto(target.href, { waitUntil: 'domcontentloaded' });
      await direct.locator('.home.ready').waitFor({ timeout: 12000 });
      const isolated = await direct
        .locator('iframe.game-frame')
        .elementHandle()
        .then((el) => el.contentFrame());
      assert(
        isolated && clients.length && clients.every((frame) => frame === isolated),
        'direct server addresses keep uploaded code in the frame',
      );
    } finally {
      await direct.close();
    }
    const stopped = await guest.newPage();
    const joined = [];
    stopped.on('websocket', (socket) => joined.push(new URL(socket.url()).pathname));
    try {
      const old = new URL(draft.play);
      old.searchParams.set('game', 'live-' + '0'.repeat(24));
      await stopped.goto(old.href, { waitUntil: 'domcontentloaded' });
      await stopped.locator('.home-notice').filter({ hasText: 'preview is offline' }).waitFor({ timeout: 7500 });
      assert.deepEqual(joined, [], 'a stale shared preview must not open a different room');
      await stopped.locator('.home-card[data-game="skyship"]').first().click();
      await stopped.locator('.home.ready').waitFor();
      assert.deepEqual(joined, ['/skyship']);
    } finally {
      await stopped.close();
    }
  } finally {
    await guest.close();
  }
  return samples;
}
