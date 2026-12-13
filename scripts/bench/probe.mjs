// Installed only by the Chrome benchmark. Record the real Play gate and GPU
// submissions without shipping a profiler or a test API with the game.
export function probe({ performanceMode, gameplay, webgpu, startInWebGL }) {
  if (webgpu) localStorage.setItem('voxel.settings.v1', JSON.stringify({
    webgpu: !startInWebGL, autoQuality: false, performanceMode: false,
  }));
  if (performanceMode) localStorage.setItem('voxel.settings.v1', JSON.stringify({
    performanceMode: true, autoQuality: false, renderScale: 0.8, shadows: 'off', msaa: false, clouds: false, renderDistance: 6,
  }));
  const clock = () => performance.now();
  const sample = window.bench = { from: 0, play: -1, ready: -1, frames: [], welcome: -1, first: -1, firstNative: -1, long: [] };
  if (!gameplay) {
    performance.setResourceTimingBufferSize(2000);
    sample.press = 0;
    document.addEventListener('pointerdown', event => {
      if (event.target.closest('.home-card')) sample.press = clock();
    }, true);
    sample.workers = [];
    sample.tasks = [];
    window.Worker = class extends Worker {
      constructor(url, options) {
        const item = { name: options?.name || 'worker', start: clock() };
        super(url, options);
        sample.workers.push(item);
        this.addEventListener('message', () => { item.firstMessage = clock(); }, { once: true });
      }
    };
  }
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      sample.connect = clock();
      this.addEventListener('message', () => { sample.welcome = clock(); }, { once: true });
    }
  };
  document.addEventListener('click', e => {
    if (e.target.closest('.home-card')) {
      sample.from = clock();
      sample.ready = sample.welcome = -1;
      sample.long = [];
      if (sample.tasks) sample.tasks = [];
    }
    if (e.target.closest('.home-play')) sample.play = clock();
  }, true);
  let ready = false;
  new MutationObserver(() => {
    const enabled = !!document.querySelector('.home.ready .home-play:not(:disabled)');
    if (enabled && !ready) sample.ready = clock();
    ready = enabled;
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'class'] });
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) if (entry.startTime >= sample.from) {
      sample.long.push(Math.round(entry.duration));
      sample.tasks?.push({ start: entry.startTime, ms: Math.round(entry.duration) });
    }
  }).observe({ entryTypes: ['longtask'] });
  if (!gameplay) return;
  const gl = WebGL2RenderingContext.prototype;
  let calls = 0, tris = 0, begin = 0, last = 0;
  let native = 0, submitted = 0, copies = 0, encoding = 0, encodeMs = 0;
  let thumbnails = 0;
  const offscreen = new Map();
  if (webgpu) {
    // Inventory icons use the existing WebGL context for a small, one-off
    // render to a disposable target. Require both readback and deletion in
    // this frame. A GL world pass or a copied backbuffer must still fail.
    const read = gl.readPixels;
    gl.readPixels = function (...args) {
      const target = offscreen.get(this.getParameter(this.READ_FRAMEBUFFER_BINDING));
      if (target && args[2] <= 192 && args[3] <= 192 && args[4] === this.RGBA && args[5] === this.UNSIGNED_BYTE) target.icon = true;
      return read.apply(this, args);
    };
    const release = gl.deleteFramebuffer;
    gl.deleteFramebuffer = function (buffer) {
      const target = offscreen.get(buffer);
      if (target?.icon) {
        thumbnails += target.calls;
        calls -= target.calls;
        tris -= target.tris;
      }
      offscreen.delete(buffer);
      return release.call(this, buffer);
    };
  }
  function start() {
    if (!calls++) begin = clock();
    if (sample.first < 0) sample.first = begin;
  }
  for (const key of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const original = gl[key];
    const count = key.includes('Arrays') ? 2 : 1;
    const instanced = key.endsWith('Instanced');
    gl[key] = function (...args) {
      if (sample.play >= 0 && this.canvas.id === 'view') {
        start();
        const triangles = args[0] === 4 ? args[count] * (instanced ? args.at(-1) : 1) / 3 : 0;
        tris += triangles;
        if (webgpu) {
          const buffer = this.getParameter(this.DRAW_FRAMEBUFFER_BINDING);
          if (buffer) {
            const target = offscreen.get(buffer) ?? { calls: 0, tris: 0 };
            target.calls++;
            target.tris += triangles;
            offscreen.set(buffer, target);
          }
        }
      }
      return original.apply(this, args);
    };
  }
  if (webgpu && window.GPURenderPassEncoder) {
    const encode = GPUDevice.prototype.createCommandEncoder;
    GPUDevice.prototype.createCommandEncoder = function (...args) {
      if (args[0]?.label === 'Blockyard') encoding = clock();
      return encode.apply(this, args);
    };
    const pass = GPURenderPassEncoder.prototype;
    for (const key of ['draw', 'drawIndexed']) {
      const original = pass[key];
      pass[key] = function (...args) {
        if (sample.play >= 0) {
          start();
          if (sample.firstNative < 0) sample.firstNative = begin;
          native++;
          tris += args[0] * (args[1] ?? 1) / 3;
        }
        return original.apply(this, args);
      };
    }
    const queue = GPUQueue.prototype;
    const submit = queue.submit;
    queue.submit = function (...args) {
      submitted++;
      const result = submit.apply(this, args);
      if (encoding) encodeMs = clock() - encoding;
      return result;
    };
    const copy = queue.copyExternalImageToTexture;
    queue.copyExternalImageToTexture = function (...args) {
      if (args[0].source?.id === 'view') copies++;
      return copy.apply(this, args);
    };
  }
  const frame = () => {
    if (calls) {
      if (last) sample.frames.push({ dt: begin - last, calls, triangles: Math.round(tris), native, submitted, copies, encodeMs, thumbnails });
      last = begin;
      calls = tris = 0;
    }
    offscreen.clear();
    native = submitted = copies = encoding = encodeMs = thumbnails = 0;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
