import { inflateSync } from 'fflate';
import type { BlockRef, Vec3 } from '../api/types';
import { bakedStructures, Blueprint } from '../api/blueprint';
import { fromBase64 } from '../net/codec';

/** Read a trusted build artifact (scripts/baked-maps.ts). The normal world
 * generator resolves its named palette to the room's block IDs as usual. */
export function unpackMap(base64: string): unknown {
  const raw = inflateSync(fromBase64(base64));
  let start = 4 + new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const header = new TextDecoder().decode(raw.subarray(4, start));
  // Stop at blueprint records instead of calling a JSON reviver for every
  // coordinate and palette entry in thousands of neighboring tiles.
  function restore(value: unknown): unknown {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(restore);
    const fields = value as Record<string, unknown>;
    if (Object.hasOwn(fields, '$blueprint')) {
      const [origin, size, palette, length] = fields.$blueprint as [Vec3, Vec3, BlockRef[], number];
      const runs = raw.subarray(start, start + length);
      start += length;
      const structure = Blueprint.fromRuns(origin, size, palette, runs);
      bakedStructures.set(structure, { origin: structure.origin, size: structure.size, palette, runs });
      return structure;
    }
    for (const key of Object.keys(fields)) fields[key] = restore(fields[key]);
    return fields;
  }
  const map = restore(JSON.parse(header));
  if (start !== raw.length) throw new Error('Corrupt baked map');
  return map;
}
