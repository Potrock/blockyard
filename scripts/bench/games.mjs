// npm run bench:games -- --slow --play 3 obby sandbox sunwake
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { choose, localGameServer, number, percentile, save } from './local.mjs';
import { probe } from './probe.mjs';
import { throttle } from './throttle.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  rounds: { type: 'string', default: '1' },
  hover: { type: 'string', default: '0' },
  play: { type: 'string', default: '0' },
  slow: { type: 'boolean' },
  performance: { type: 'boolean' },
  webgpu: { type: 'boolean' },
  enter: { type: 'boolean' },
  mobile: { type: 'boolean' },
  verify: { type: 'boolean' },
  screenshots: { type: 'string' },
  json: { type: 'string' },
} });
const rounds = number(values.rounds, 1, 25, 'rounds');
const hover = number(values.hover, 0, 5000, 'hover');
const seconds = number(values.play, 0, 120, 'play') || (values.enter || values.webgpu ? 2 : 0);
const webgpu = !!values.webgpu;
if (webgpu && values.performance) throw new Error('Performance mode disables WebGPU. Choose one renderer.');
const performanceMode = !!(values.performance || (values.slow && !webgpu));
const web = resolve(process.env.BENCH_WEB_DIR || 'dist');
if (!existsSync(join(web, 'index.html'))) throw new Error('Run npm run build first');
if (values.screenshots) mkdirSync(values.screenshots, { recursive: true });

const host = await preview({
  configFile: false, logLevel: 'error', build: { outDir: web },
  preview: {
    host: '127.0.0.1', port: 0, cors: false,
    // Each run starts with a fresh browser context and one fixed build.
    // Match deploy-site.mjs for workers and other content-hashed assets.
    headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
  },
});
const site = 'http://127.0.0.1:' + host.httpServer.address().port;
const url = game => site + '/?' + new URLSearchParams({ game, server: server.endpoint });
let server, browser, context;
const errors = [];
async function newPage(gameplay = false) {
  const page = await context.newPage();
  page.setDefaultTimeout(40_000);
  page.on('pageerror', error => errors.push(error.message));
  // Shader link failures can leave a working HUD and a broken world without a
  // pageerror. Record the original diagnostic instead of every follow-on draw.
  page.on('console', message => {
    if (message.type() === 'error' && /WebGLProgram: Shader Error|WebGL: INVALID_OPERATION/.test(message.text()) && errors.length < 4)
      errors.push(message.text().slice(0, 800));
  });
  await page.addInitScript(probe, { performanceMode, gameplay, webgpu });
  if (values.slow) await throttle(await context.newCDPSession(page));
  return page;
}

async function waitForPlay(page, game) {
  try {
    await page.waitForFunction(id => window.bench.ready >= window.bench.from &&
      new URL(location.href).searchParams.get('game') === id, game);
  } catch (error) {
    const label = await page.locator('.home-play-label').first().textContent({ timeout: 500 }).catch(() => '');
    throw new Error(`${game} did not become playable (${errors.at(-1) || label || 'no label'})`, { cause: error });
  }
  if (errors.length) throw new Error(game + ' · ' + errors.join('\n'));
}

async function ready(page, game) {
  await waitForPlay(page, game);
  return page.evaluate(() => {
    const b = window.bench;
    const elapsed = time => Math.round(time - b.from);
    // A direct tap may start its module request a few ms before click. Keep
    // that transfer in the report without changing the click-to-Play clock.
    const resources = performance.getEntriesByType('resource')
      .filter(e => e.startTime >= b.press && e.startTime <= b.ready && e.transferSize > 0 && e.name.startsWith(location.origin + '/'))
      .map(e => ({
        name: new URL(e.name).pathname, start: elapsed(e.startTime),
        // Worker scripts can report the parent and worker's different time origins.
        end: e.responseEnd >= e.startTime ? elapsed(e.responseEnd) : null,
        bytes: e.transferSize, decoded: e.decodedBodySize,
      }));
    const during = e => e.start >= b.from && e.start <= b.ready;
    const workers = b.workers.filter(during).map(e => ({
      name: e.name, start: elapsed(e.start), first: e.firstMessage ? elapsed(e.firstMessage) : null,
    }));
    const tasks = b.tasks.filter(during).map(e => ({ start: elapsed(e.start), ms: e.ms }));
    return {
      ms: elapsed(b.ready), connectMs: elapsed(b.connect), welcomeMs: elapsed(b.welcome), longTasks: b.long, tasks, workers,
      transferred: resources.reduce((n, r) => n + r.bytes, 0), resources,
    };
  });
}

async function switching(games) {
  const data = [];
  const page = await newPage();
  try {
    await page.goto(url(games[0]), { waitUntil: 'domcontentloaded' });
    const initial = await ready(page, games[0]);
    console.log(`First visit to ${games[0]}   ${initial.ms} ms   ${Math.round(initial.transferred / 1024)} KiB in completed requests`);
    const order = [...games.slice(1), games[0]];
    if (games.length > 1) for (let round = 1; round <= rounds; round++) for (const game of order) {
      await page.waitForTimeout(335);
      const card = page.locator(`.home-card[data-game="${game}"]`).first();
      if (hover) {
        await card.hover();
        await page.waitForTimeout(hover);
      }
      if (values.mobile) await card.tap();
      else await card.click();
      const result = await ready(page, game);
      console.log(`${game} #${round}   ${result.ms} ms   welcome at ${result.welcomeMs} ms`);
      data.push({ game, round, ...result });
    }
    const times = data.map(m => m.ms);
    const median = percentile(times, 0.5);
    const p95 = percentile(times, 0.95);
    if (times.length) console.log(`${times.length} switches   median ${median} ms   p95 ${p95} ms   max ${Math.max(...times)} ms`);
    return { initial: { game: games[0], ...initial }, data, median, p95 };
  } finally {
    await page.close();
  }
}

// Some games draw from a different camera or show only a menu before a
// choice. Opt into active gameplay to exercise avatars and in-game effects.
async function enter(page, game) {
  const action = {
    blockjam: '.pick [data-action="team"]',
    blockice: '.pick [data-action="team"]',
    blockfront: '.bf-deploy .bf-go',
    callofblocky: '.cob-cta',
    bedwars: '.menu-screen:not(.closing) .menu-label:text-is("Ready")',
  }[game];
  if (!action) return;
  const button = page.locator(action).first();
  if (values.mobile) await button.tap();
  else await button.click();
  await button.waitFor({ state: 'hidden', timeout: 10_000 });
  if (game === 'bedwars') {
    await page.locator('.menu-label:text-is("Ready!")').waitFor({ timeout: 4_000 });
    await page.getByText(/bed wars lobby/i).first().waitFor({ state: 'hidden', timeout: 12_000 });
  }
}

async function gameplay(game) {
  const page = await newPage(true);
  try {
    await page.goto(url(game), { waitUntil: 'domcontentloaded' });
    await waitForPlay(page, game);
    for (const button of ['.home-launch', '.home-play']) {
      const el = page.locator(button);
      if (values.mobile) await el.tap();
      else await el.click();
    }
    await page.waitForFunction(() => document.querySelector('.home.hidden') && window.bench.frames.length > 3);
    if (values.enter) await enter(page, game);
    if (webgpu) {
      await page.waitForFunction(() => document.querySelector('.gpu-presentation') && window.bench.frames.at(-1)?.native,
        undefined, { timeout: 12_000 }).catch(() => { throw new Error(game + ' did not start WebGPU gameplay'); });
    }
    await page.waitForTimeout(1800);
    const offset = await page.evaluate(() => window.bench.frames.length);
    await page.waitForTimeout(seconds * 1000);
    const { firstMs, nativeMs, startupGapMs, frames, size } = await page.evaluate(offset => {
      const view = document.querySelector('.gpu-presentation') ?? document.getElementById('view');
      return {
        firstMs: Math.round(bench.first - bench.play),
        nativeMs: bench.firstNative < 0 ? undefined : Math.round(bench.firstNative - bench.play),
        startupGapMs: Math.round(Math.max(0, ...bench.frames.slice(0, offset).map(f => f.dt))),
        frames: bench.frames.slice(offset), size: [view.width, view.height],
      };
    }, offset);
    if (frames.length < 2 || errors.length) throw new Error(`${game} draw failure. ${errors.join('\n')}`);
    const invalid = webgpu && frames.find(f => !f.submitted || f.native !== f.calls || f.copies);
    if (invalid) throw new Error(game + ' failed native rendering checks ' + JSON.stringify(invalid));
    if (values.screenshots) await page.screenshot({ path: join(values.screenshots, game + '.png') });
    const dt = frames.map(frame => frame.dt);
    const fps = +(1000 * frames.length / dt.reduce((a,b) => a+b, 0)).toFixed(1);
    const p95 = percentile(dt, 0.95);
    const calls = percentile(frames.map(frame => frame.calls), 0.5);
    const triangles = percentile(frames.map(frame => frame.triangles), 0.5);
    const encode = webgpu ? frames.map(frame => frame.encodeMs) : [];
    const encodeMs = webgpu ? percentile(encode, 0.5) : undefined;
    const encodeP95 = webgpu ? percentile(encode, 0.95) : undefined;
    const timing = webgpu ? `   ${encodeMs} ms encoding (${encodeP95} p95)` : '';
    console.log(`${game}   ${fps} fps   ${firstMs} ms to first draw   ${p95} ms p95   ${calls} calls   ${triangles} triangles   ${size.join('×')}${timing}`);
    const iconDraws = webgpu ? frames.reduce((sum, f) => sum + f.thumbnails, 0) : undefined;
    return { game, firstMs, nativeMs, startupGapMs, size, fps, p95, calls, triangles, frames: frames.length, encodeMs, encodeP95, iconDraws };
  } finally {
    await page.close();
  }
}

try {
  server = await localGameServer({ site });
  const games = choose(positionals, server.catalog);
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : [],
  });
  const viewport = values.mobile ? { width: 844, height: 390 } : { width: 1200, height: 735 };
  context = await browser.newContext({ viewport, ...(values.mobile && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }) });
  const report = {
    chrome: browser.version(), viewport, performanceMode, webgpu, enter: !!values.enter, slow: !!values.slow, hover, seconds,
    switching: await switching(games), gameplay: [],
  };
  save(values.json, report);
  if (seconds) for (const game of games) {
    report.gameplay.push(await gameplay(game));
    save(values.json, report);
  }
  if (values.verify) {
    const { verifyHub } = await import('./verify.mjs');
    await verifyHub(browser, server.catalog, url);
    if (webgpu) {
      const { verifyGraphics } = await import('./graphics.mjs');
      await verifyGraphics(browser, url('sandbox'));
    }
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  try { await browser?.close(); } finally {
    try { await server?.close(); } finally { await host.close(); }
  }
}
