// Include the scale in the downloaded / MCP image itself. A tiny fixed
// decimal alphabet keeps CPU exports identical without installed fonts.
const glyphs: Record<string, number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 16, 30, 1, 1, 30],
  '6': [14, 16, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 1, 14],
  '.': [0, 0, 0, 0, 0, 6, 6],
  m: [0, 0, 26, 21, 21, 21, 21],
};
const display = (metres: number) => String(+metres.toFixed(metres < 0.1 ? 3 : 2)) + 'm';

export function sizeRuler(
  rgba: Uint8ClampedArray,
  width: number,
  x: number,
  floor: number,
  metres: number,
  rise: number,
  step: number,
  prop: boolean,
) {
  const color = prop ? [255, 216, 149] : [156, 228, 202];
  const text = display(metres);
  const scale = text.length > 6 ? 1 : 2;
  const bottom = Math.round(floor),
    top = Math.round(floor - metres * rise);
  const cx = Math.round(x),
    cy = bottom - top >= 60 ? Math.round((bottom + top) / 2) : top - 21;
  const paint = (u: number, v: number, factor: number) => {
    const p = 4 * (v * width + u);
    for (let i = 0; i < 3; i++) rgba[p + i] += (color[i] - rgba[p + i]) * factor;
  };
  for (let y = top; y <= bottom; y++) {
    if (Math.abs(y - cy) < 16) continue;
    const major = y === top || y === bottom;
    const tick = Math.abs((bottom - y) / step - Math.round((bottom - y) / step)) * step <= 0.5;
    const radius = major ? 10 : tick ? 5 : 0;
    for (let dx = -radius; dx <= radius; dx++) paint(cx + dx, y, major ? 0.92 : tick ? 0.7 : 0.43);
  }
  let left = cx - Math.floor(((text.length * 6 - 1) * scale) / 2);
  for (const c of text) {
    const glyph = glyphs[c];
    for (let dy = 0; dy < 7 * scale; dy++)
      for (let dx = 0; dx < 5 * scale; dx++)
        if (glyph[Math.floor(dy / scale)] & (16 >> Math.floor(dx / scale))) paint(left + dx, cy - 3 * scale + dy, 1);
    left += 6 * scale;
  }
}
