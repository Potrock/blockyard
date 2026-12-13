// Compare actual framebuffers with and without tight terrain and caster culling.
// Only the Vite development runtime exposes the camera and culler.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { localGameServer } from './local.mjs';
import { verifyAvatars } from './avatars.mjs';

const avatars = process.argv.includes('--avatars');

const host = await createServer({
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
let server, browser;
try {
  await host.listen();
  const site = 'http://127.0.0.1:' + host.httpServer.address().port;
  server = await localGameServer({ site });
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : [],
  });
  for (const lean of [true, false]) {
    const page = await browser.newPage({ viewport: lean ? { width: 844, height: 390 } : { width: 1152, height: 680 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(({low, webgpu}) => {
      localStorage.setItem(
        'voxel.settings.v1',
        JSON.stringify({
          performanceMode: low,
          autoQuality: false,
          webgpu,
          renderScale: low ? 0.8 : 1,
          shadows: low ? 'off' : 'high',
          renderDistance: low ? 6 : 12,
          clouds: !low,
          msaa: !low,
          bloom: !low,
          ssr: !low,
        }),
      );
    }, {low: lean, webgpu: avatars && !lean});
    await page.goto(site + '/?' + new URLSearchParams({ game: 'sandbox', server: server.endpoint }), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.home.ready');
    if (await page.locator('.home-launch').isVisible()) await page.locator('.home-launch').click();
    await page.locator('.home-play').click();
    await page.waitForFunction(() => {
      const g = window.__game;
      if (g?.mode !== 'playing') return false;
      const c = g.chunks.stats();
      return c.meshed > 60 && c.generating + c.meshing + c.pending === 0;
    });
    if (avatars) {
      await verifyAvatars(page, lean);
      assert.deepEqual(errors, []);
      await page.close();
      continue;
    }
    const result = await page.evaluate(compare);
    console.log(lean ? 'Performance' : 'High', result);
    assert.deepEqual(errors, []);
    assert.equal(result.status, 0);
    assert.ok(result.optimized > 0 && result.optimized < result.baseline, 'no draw reduction');
    assert.ok(result.triangles < result.referenceTriangles, 'no geometry reduction');
    // GPU noise may round the last level of a few subpixels differently
    // even on two consecutive unculled draws of precisely the same scene.
    assert.ok(result.maxDelta <= 1 && result.diff < result.channels * 0.0001, 'visibility changed the rendered scene');
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await host.close();
}

function compare() {
  const g = window.__game,
    camera = g.camera,
    env = g.env,
    renderer = g.renderer;
  const gl = renderer.gl.getContext();
  const n = gl.drawingBufferWidth * gl.drawingBufferHeight * 4;
  const before = new Uint8Array(n),
    after = new Uint8Array(n);
  const origin = camera.position.clone(),
    rotation = camera.quaternion.clone();
  const culler = g.chunks.culler,
    shadow = culler.cull_shadow;
  // Preserve the connectivity and per-layer section starts of every tile.
  // Zero box data selects conservative whole-section bounds.
  const columns = g.chunks.meshed.map((c) => ({ c, full: c.header.slice().fill(0, 72) }));
  const open = new Float64Array(16);
  function restore(bounds) {
    for (const { c, full } of columns) {
      if (culler.set_column(c.cx, c.cz, bounds ? c.header : full) !== c.slot) throw Error('A culling slot was reassigned');
    }
    culler.cull_shadow = bounds
      ? shadow
      : function (vp, _camera, ...rest) {
          return shadow.call(this, vp, open, ...rest);
        };
  }
  function draw(target) {
    renderer.render(camera, env, g.hooks, 0);
    if (target) gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, target);
  }
  const views = 32;
  let baseline = 0,
    optimized = 0,
    referenceTriangles = 0,
    triangles = 0,
    diff = 0,
    maxDelta = 0;
  try {
    // Both draws happen in one animation frame with identical light,
    // wind, character poses and world data. Move and tilt between pairs.
    for (let i = 0; i < views; i++) {
      env.time = 0.28 + (i % 6) * 0.077;
      env.update(0);
      const x = origin.x + 12 * Math.cos(i * 0.701),
        z = origin.z + 14 * Math.sin(i * 0.83);
      const y = origin.y + (g.chunks.world.get_block(Math.floor(x), Math.floor(origin.y), Math.floor(z)) ? 7 : ((i % 8) - 1) * 0.6);
      camera.position.set(x, y, z);
      camera.rotation.set([0, -0.2, -0.65, 0.5, -0.12][i % 5], i * 2.4, 0, 'YXZ');
      camera.updateMatrixWorld();
      restore(false);
      draw(); // refresh the sky lookup after moving the sun
      draw(before);
      baseline += renderer.stats.calls;
      referenceTriangles += renderer.stats.triangles;
      restore(true);
      draw(after);
      optimized += renderer.stats.calls;
      triangles += renderer.stats.triangles;
      for (let j = 0; j < n; j++)
        if (before[j] !== after[j]) {
          diff++;
          maxDelta = Math.max(maxDelta, Math.abs(before[j] - after[j]));
        }
    }
    return { views, baseline, optimized, referenceTriangles, triangles, diff, maxDelta, channels: n * views, status: gl.getError() };
  } finally {
    restore(true);
    camera.position.copy(origin);
    camera.quaternion.copy(rotation);
    camera.updateMatrixWorld();
  }
}
