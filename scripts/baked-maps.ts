import { deflateRawSync } from 'node:zlib';
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';
import type { BlueprintData } from '../src/platform/api/blueprint.ts';

/** Empty sky and solid floors often span thousands of consecutive cells.
 * Store the palette byte, then the number of *additional* cells as a varint. */
function runs(cells: Int16Array) {
  const bytes = [];
  for (let i = 0; i < cells.length;) {
    const value = cells[i++];
    const start = i;
    while (i < cells.length && cells[i] === value) i++;
    bytes.push(value);
    let count = i - start;
    for (; count >= 128; count >>>= 7) bytes.push(128 | (count & 127));
    bytes.push(count);
  }
  return new Uint8Array(bytes);
}

/**
 * Pack named blocks, never their numeric IDs (rooms can keep different palettes).
 * Content is part of the importing chunk's hash. Only for trusted, deterministic
 * built-ins. Uploaded projects never run on the build machine.
 */
export function packMap(value: unknown): string {
  const cells: Uint8Array[] = [];
  const json = JSON.stringify(value, (_, v) => {
    // A yaw computed by atan2 can be negative zero. Preserve it on both sides.
    if (Object.is(v, -0)) return { $negativeZero: true };
    if (v && typeof v.toData === 'function') {
      const b: BlueprintData = v.toData();
      if (!(b.cells instanceof Int16Array) || b.palette.length > 255) throw new Error('Expected a Blueprint with up to 255 local blocks');
      // -1 (leave terrain alone) becomes byte 255.
      const data = runs(b.cells);
      cells.push(data);
      return { $blueprint: [b.origin, b.size, b.palette, data.length] };
    }
    if (v && typeof v === 'object') {
      if (!Array.isArray(v) && (Object.getPrototypeOf(v) !== Object.prototype || '$blueprint' in v || '$negativeZero' in v)) throw new Error('A baked map may only contain plain data and Blueprints');
    } else if (typeof v === 'function' || typeof v === 'symbol' || (typeof v === 'number' && !Number.isFinite(v))) {
      throw new Error('A baked map must be deterministic JSON data');
    }
    return v;
  });
  // JSON.parse accepts a literal -0. Only our reserved marker can occur
  // unescaped, including inside a blueprint's coordinates.
  const header = Buffer.from(json.replaceAll('{"$negativeZero":true}', '-0'));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(header.length);
  return deflateRawSync(Buffer.concat([size, header, ...cells]), { level: 7 }).toString('base64');
}

/** Replace an opted-in map factory with the same data on both sides of production builds. */
export function bakedMaps(): Plugin {
  const games = resolve('src/games').replaceAll('\\', '/') + '/';
  const reader = resolve('src/platform/world/baked.ts').replaceAll('\\', '/');
  return {
    name: 'blockyard-baked-maps',
    apply: 'build',
    enforce: 'pre',
    load: {
      filter: { id: /\.baked\.ts$/ },
      async handler(id) {
        if (!id.startsWith(games)) return;
        const loaded = await runnerImport<{ default: () => unknown }>(id, { resolve: { alias: this.environment.config.resolve.alias } });
        for (const file of loaded.dependencies) this.addWatchFile(file);
        const encoded = packMap(loaded.module.default());
        return `import { unpackMap } from ${JSON.stringify(reader)};\nexport default () => unpackMap("${encoded}");`;
      },
    },
  };
}
