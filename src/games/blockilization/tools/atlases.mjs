// Run from the game directory, as for the rules tests.
// npx esbuild tools/atlases.mjs --bundle --platform=node --format=esm | node --input-type=module
// Fixed examples keep the actual world a surprise and the generator out of the lobby bundle.
import { writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { generate } from '../rules/mapgen';
import { MAP_TYPES } from '../rules/state';

const width = 88, height = 56;
const biomes = {
  ocean: 0x174263, coast: 0x3f90a4, lake: 0x5ca8bd, snow: 0xe2eddf,
  tundra: 0xafbb9e, plains: 0xc9b867, grassland: 0x95b363, desert: 0xe6bc72,
  forest: 0x4c8449, jungle: 0x417e58, mountain: 0xf6e6c3,
};
const rows = [];
for (const type of MAP_TYPES) {
  const { tiles } = generate({ width, height, wrap: true }, 548907, type, 6, 6);
  for (let y = 0; y < height; y++) {
    const line = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const tile = tiles[y * width + x];
      const color = tile.elevation === 'mountain' ? biomes.mountain : biomes[tile.feature] ?? biomes[tile.terrain];
      const light = tile.elevation === 'hills' ? 0.79 : tiles[(y - 1) * width + x]?.elevation === 'mountain' ? 0.6 : 1;
      for (let c = 0; c < 3; c++) line[1 + x * 3 + c] = ((color >> (16 - c * 8)) & 255) * light;
    }
    rows.push(line);
  }
}
function chunk(type, data = Buffer.alloc(0)) {
  const buf = Buffer.alloc(12 + data.length);
  buf.writeUInt32BE(data.length);
  buf.write(type, 4);
  data.copy(buf, 8);
  buf.writeUInt32BE(crc32(buf.subarray(4, -4)), 8 + data.length);
  return buf;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(width);
header.writeUInt32BE(rows.length, 4);
header[8] = 8;
header[9] = 2;
await writeFile('pictures/atlases.png', Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND'),
]));
