import assert from 'node:assert/strict';
import { probe } from './probe.mjs';

/** Exercise the production settings controls and the recovery path without
 * modifying the game or relying on a development-only diagnostics API. */
export async function verifyGraphics(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 695 } });
  const errors = [];
  const nativeChunks = new Set();
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/assets\/renderer-[^/]+\.js$/.test(path)) nativeChunks.add(path);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15_000);
  await page.addInitScript(probe, { gameplay: true, webgpu: true, startInWebGL: true });
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const release = gl.deleteFramebuffer;
    const targets = (window.glTargets = new Set());
    // Three also owns empty scratch framebuffers for the lifetime of a
    // context. Count attached surfaces, which are the expensive resources.
    for (const key of ['framebufferTexture2D', 'framebufferRenderbuffer']) {
      const attach = gl[key];
      gl[key] = function (...args) {
        if (this.canvas.id === 'view' && args[3]) {
          const binding = args[0] === this.READ_FRAMEBUFFER ? this.READ_FRAMEBUFFER_BINDING : this.DRAW_FRAMEBUFFER_BINDING;
          const target = this.getParameter(binding);
          if (target) targets.add(target);
        }
        return attach.apply(this, args);
      };
    }
    gl.deleteFramebuffer = function (value) {
      targets.delete(value);
      return release.call(this, value);
    };
    const device = GPUAdapter.prototype.requestDevice;
    const adapter = GPU.prototype.requestAdapter;
    GPUAdapter.prototype.requestDevice = async function (...args) {
      return (window.testDevice = await device.apply(this, args));
    };
    GPU.prototype.requestAdapter = function (...args) {
      return window.denyAdapter ? Promise.resolve(null) : adapter.apply(this, args);
    };
  });
  const nav = (text) => page.locator('.pause-item').filter({ hasText: text });
  const toggle = (text) => page.locator('label.toggle').filter({ hasText: text });
  const gpu = toggle('WebGPU renderer');
  const switchRenderer = () => gpu.locator('.switch').click();
  const pause = async () => {
    await page.evaluate(() => document.exitPointerLock());
    await nav('Settings').click();
  };
  const verify = async (native, failed = false) => {
    if (failed) await gpu.getByText(/Using WebGL/).waitFor();
    await page.evaluate(() => {
      window.bench.frames.length = 0;
    });
    await page.waitForFunction((native) => {
      const frames = window.bench.frames;
      const shown = !!document.querySelector('.gpu-presentation');
      return (
        shown === native &&
        frames.length >= 4 &&
        frames.slice(-4).every((f) => f.calls > 10 && !f.copies && (native ? f.native === f.calls && f.submitted : !f.native))
      );
    }, native);
    const targets = await page.evaluate(() => window.glTargets.size);
    if (native) assert.equal(targets, 0, 'inactive WebGL framebuffers released');
    else assert.ok(targets > 0, 'WebGL targets available');
  };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('.home-launch').click();
    await page.locator('.home.ready .home-play').click();
    await verify(false);
    await pause();
    assert.equal(nativeChunks.size, 0, 'WebGL play should leave the native renderer unloaded');
    await switchRenderer();
    await verify(true);
    assert.equal(nativeChunks.size, 1, 'WebGPU loads its own chunk on demand');
    await nav('Resume').click();
    await page.keyboard.down('w');
    await page.waitForTimeout(900);
    await page.keyboard.up('w');
    await verify(true);
    await pause();
    await toggle('MSAA').locator('.switch').click();
    await verify(true);
    await switchRenderer();
    await verify(false);
    await switchRenderer();
    await verify(true);
    await page.evaluate(() => window.testDevice.destroy());
    await verify(false, true);
    await switchRenderer();
    await page.evaluate(() => {
      window.denyAdapter = true;
    });
    await switchRenderer();
    await verify(false, true);
    await switchRenderer();
    await page.evaluate(() => {
      window.denyAdapter = false;
    });
    await switchRenderer();
    await verify(true);
    await nav('Resume').click();
    await verify(true);
    assert.deepEqual(errors, []);
    console.log('Graphics OK · live migration, MSAA, device loss, adapter denial and recovery');
  } finally {
    await page.close();
  }
}
