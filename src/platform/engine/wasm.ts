import init, { initSync } from '@engine/voxel_engine.js';
import * as engine from '@engine/voxel_engine.js';
import wasmUrl from '@engine/voxel_engine_bg.wasm?url';

export { engine };

let module: WebAssembly.Module | null = null;
let memory: WebAssembly.Memory | null = null;
let loading: Promise<WebAssembly.Module> | null = null;

/** Compile once, instantiate on the main thread, and keep the module for workers. */
export async function loadEngine(): Promise<WebAssembly.Module> {
  if (module) return module;
  // Changing the selection while the first fetch is pending must share one instance.
  return loading ??= compile().finally(() => { loading = null; });
}

/** Only the static site's HTML opts into the precompressed engine. The
 * sandbox host already negotiates compression. A hint can only select the
 * variant of the engine this build imports, never supply an arbitrary URL. */
async function compileModule() {
  const packed = wasmUrl + '.bin';
  if (typeof document !== 'undefined' && document.querySelector<HTMLMetaElement>('meta[name="blockyard-engine"]')?.content === packed) {
    try {
      const response = await fetch(packed);
      if (response.ok && response.body) {
        const bytes = response.body.pipeThrough(new DecompressionStream('gzip'));
        return await WebAssembly.compileStreaming(new Response(bytes, { headers: { 'Content-Type': 'application/wasm' } }));
      }
    } catch {
      // A stale cache or an unsupported stream should still allow a normal load.
    }
  }
  return WebAssembly.compileStreaming(fetch(wasmUrl)).catch(async () => {
    const bytes = await (await fetch(wasmUrl)).arrayBuffer();
    return WebAssembly.compile(bytes);
  });
}

async function compile() {
  const compiled = await compileModule();
  if (module) return module;
  const out = await init({ module_or_path: compiled });
  module = compiled;
  memory = out.memory;
  return module;
}

/**
 * Instantiate synchronously: in a worker from the page's compiled module, or in Node from the
 * `.wasm` file's bytes. Does nothing if this thread already has the engine.
 */
export function loadEngineSync(source: WebAssembly.Module | BufferSource): WebAssembly.Module {
  if (module) return module;
  module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(source);
  memory = initSync({ module }).memory;
  return module;
}

export function wasmMemory(): WebAssembly.Memory {
  if (!memory) throw new Error('engine not loaded');
  return memory;
}
