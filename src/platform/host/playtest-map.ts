import type { TestReport, XYZ } from '../studio/playtest-model';
import { pngImage } from './png';

const players = [0x9feaff, 0xff9bc9, 0xc6a1ff, 0xffab76];
const landscape: [RegExp, number][] = [
  [/water|ocean|sea/, 0x326491],
  [/leaf|leaves|canopy|bush/, 0x214d42],
  [/grass|turf|moss|fern|green|lime/, 0x447c57],
  [/snow|ice|quartz|white/, 0xb6d4e0],
  [/sand|beach/, 0xb89c66],
  [/road|path|trail|dirt/, 0x96734e],
  [/wood|plank|log|pine|oak|trunk/, 0x79523a],
  [/lava|fire/, 0xdf7638],
  [/brick|clay|terracotta/, 0x995d4f],
  [/gold/, 0xd0a237],
  [/blue|cyan/, 0x4987c7],
  [/red|orange/, 0xb56149],
  [/yellow/, 0xc8a855],
  [/pink|magenta/, 0xc67ba4],
  [/stone|cobble|granite|slate|concrete/, 0x5e6876],
  [/^air$|void/, 0x11161f],
];

export const mapKey = {
  orientation: 'Top edge is negative Z. Each grid square spans 4 blocks.',
  players: ['cyan', 'pink', 'purple', 'orange'],
  pickup: 'gold diamond',
  entity: 'coral circle',
  prop: 'ivory square',
  start: 'hollow ring',
};

/** A plan view of the simulation, without executing any rendering code from a game on the host. */
export function playtestMap(report: TestReport, paths = true) {
  const { grid, objects } = report.world;
  const count = grid.rows.length;
  if (!Number.isInteger(count) || count < 1 || count > 65) throw Error('Invalid test grid');
  const scale = Math.max(8, Math.floor(528 / count));
  const n = count * scale,
    stride = n * 4 + 1;
  const image = Buffer.alloc(n * stride);
  const ink = 0x111b28;
  function dot(x: number, y: number, rgb: number) {
    const i = Math.round(x),
      j = Math.round(y);
    if (!(i >= 0 && i < n && j >= 0 && j < n)) return;
    image.writeUInt32BE(rgb * 256 + 255, j * stride + 1 + i * 4);
  }
  const xy = (p: XYZ) => [(p.x - grid.x) * scale, (p.z - grid.z) * scale] as const;
  function mark(cx: number, cy: number, color: number, r: number, shape: 'circle' | 'diamond' | 'square' = 'circle') {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d =
          shape === 'circle' ? Math.hypot(x, y) : shape === 'diamond' ? Math.abs(x) + Math.abs(y) : Math.max(Math.abs(x), Math.abs(y));
        if (d <= r) dot(cx + x, cy + y, d > r - 2 ? ink : color);
      }
  }
  const color = (code: string) =>
    code === '?' ? 0x222730 : (landscape.find(([r]) => r.test(String(grid.legend[code]).toLowerCase()))?.[1] ?? 0x665b73);
  const palette = new Map<string, number>();
  for (let z = 0; z < count; z++)
    for (let x = 0; x < count; x++) {
      const k = grid.rows[z][x];
      if (!palette.has(k)) palette.set(k, color(k));
      const rgb = palette.get(k)!;
      for (let j = 0; j < scale; j++)
        for (let i = 0; i < scale; i++) {
          const line = (i === 0 && (x + grid.x) % 4 === 0) || (j === 0 && (z + grid.z) % 4 === 0);
          dot(x * scale + i, z * scale + j, line ? rgb + 0x090909 : rgb);
        }
    }
  for (const p of objects.slice(0, 64).reverse()) {
    const [x, y] = xy(p);
    if (p.kind === 'prop') mark(x, y, 0xffedca, 4, 'square');
    else if (p.kind === 'pickup') mark(x, y, 0xffd75c, 7, 'diamond');
    else mark(x, y, 0xff796f, 6);
  }
  if (!paths) return pngImage(n, n, image);
  const frames = report.frames.slice(0, 25);
  const trail = report.trail?.slice(0, 175) ?? frames.map((frame) => ({ players: frame.players.map((p) => [p.x, p.z]) }));
  for (let i = 0; i < 4; i++) {
    let prev: readonly [number, number] | undefined;
    for (const frame of trail) {
      const p = frame.players[i];
      if (!p) continue;
      const [x, y] = xy({ x: p[0], y: 0, z: p[1] });
      if (prev) {
        const [u, v] = prev;
        const m = Math.min(800, Math.ceil(Math.hypot(x - u, y - v) / 5));
        for (let j = 1; j < m; j++) mark(u + ((x - u) * j) / m, v + ((y - v) * j) / m, players[i], 3);
      } else {
        mark(x, y, players[i], 8);
        mark(x, y, ink, 4);
      }
      prev = [x, y];
    }
    const end = frames.at(-1)?.players[i];
    if (!prev || !end) continue;
    const [x, y] = prev,
      angle = (end.yaw * Math.PI) / 180;
    mark(x - Math.sin(angle) * 13, y - Math.cos(angle) * 13, players[i], 5);
    mark(x, y, players[i], 10);
    mark(x, y, ink, 3);
  }
  return pngImage(n, n, image);
}
