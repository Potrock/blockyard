// Compile the actual WGSL, binding layouts and pipelines. No game server or
// built client needed. Only local modules run in this fresh Chrome profile.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const { values } = parseArgs({ options: { software: { type: 'boolean' } } });
const site = await createServer({
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, include: ['three'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, cors: false },
});
let browser;
try {
  await site.listen();
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: values.software
      ? ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
      : process.platform === 'darwin'
        ? ['--use-angle=metal']
        : [],
  });
  const page = await browser.newPage();
  const endpoint = 'http://127.0.0.1:' + site.httpServer.address().port + '/validate';
  await page.route(endpoint, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>GPU validation</title>' }));
  await page.goto(endpoint);
  const { errors, count, variants, adapter } = await page.evaluate(async () => {
    const path = '/src/platform/render/gpu/';
    const [{ programs }, { source, drawLayout }, { FrameUniforms }, { Technique }, { Mipmaps }] = await Promise.all(
      ['programs', 'layout', 'uniforms', 'pipelines', 'mips'].map((name) => import(path + name + '.ts')),
    );
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw Error('No GPU adapter. For a CPU-only test use npm run test:gpu -- --software');
    const device = await adapter.requestDevice();
    const errors = [];
    device.onuncapturederror = (event) => errors.push(event.error.message);
    let variants = 0;
    const validate = async (name, run) => {
      device.pushErrorScope('validation');
      await run();
      const error = await device.popErrorScope();
      if (error) errors.push(name + ' ' + error.message);
    };
    try {
      const frame = new FrameUniforms(device);
      await validate('mipmaps', () => {
        new Mipmaps(device).generate(
          device.createTexture({
            size: [32, 32],
            format: 'rgba8unorm',
            mipLevelCount: 4,
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }),
        );
      });
      for (const program of programs) {
        const name = program.name;
        await validate(name, async () => {
          const code = source(program, drawLayout(program));
          const info = await device.createShaderModule({ label: name, code }).getCompilationInfo();
          for (const message of info.messages)
            if (message.type === 'error')
              errors.push(`${name} line ${message.lineNum} ${message.message}\n${code.split('\n')[message.lineNum - 1]}`);
          if (info.messages.some((m) => m.type === 'error')) return;
          const technique = new Technique(device, frame.layout, program);
          const shadow = /shadow/i.test(name);
          const depth = !program.screen || name === 'sky';
          const color = shadow ? undefined : program.display ? navigator.gpu.getPreferredCanvasFormat() : 'rgba16float';
          for (const samples of depth && !shadow ? [1, 4] : [1]) {
            technique.pipeline(
              { samples, depth, color },
              { side: 2, blending: 0, depthTest: depth, depthWrite: depth, alphaToCoverage: name === 'leaves' },
              false,
            );
            variants++;
          }
        });
      }
      await device.queue.onSubmittedWorkDone();
      return { errors, count: programs.length, variants, adapter: adapter.info?.architecture || 'default' };
    } finally {
      device.destroy();
    }
  });
  assert.ok(count && variants > count);
  assert.deepEqual(errors, []);
  console.log(`WebGPU OK · ${count} shaders · ${variants} pipeline configurations · ${adapter}`);
} finally {
  try {
    await browser?.close();
  } finally {
    await site.close();
  }
}
