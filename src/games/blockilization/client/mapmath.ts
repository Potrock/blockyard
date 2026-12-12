import { centre, HEX, HEX_ROW, hexW } from '../geometry';
import type { Grid } from '../rules/hex';

export const PITCH = (58 * Math.PI) / 180;
export const FOV = 45;

/**
 * The distance from the view's centre at the height it looks at. Project directly from the fixed
 * pitch so that multiple wheel or touch events between frames still share the same ground point.
 */
export function groundOffset(x: number, y: number, width: number, height: number, distance: number) {
  const focal = height / (2 * Math.tan(FOV * Math.PI / 360));
  const k = distance / (Math.sin(PITCH) * focal + (y - height / 2) * Math.cos(PITCH));
  return { x: (x - width / 2) * k * Math.sin(PITCH), z: (y - height / 2) * k };
}

export type Point = { x: number; z: number };

/** The seam goes opposite the capital. The same transform serves clicks, tiles and the camera. */
export function chart(g: Grid, home: number | undefined) {
  const start = centre(g, 0);
  const step = hexW(g);
  const left = g.wrap && home !== undefined ? centre(g, home).x - g.width * step / 2 : start.x - step / 2;
  const top = start.z - HEX;
  const w = step * (g.width + (g.wrap ? 0 : 0.5));
  const d = (g.height - 1) * HEX_ROW + 2 * HEX;
  const project = (pt: Point) => {
    const x = (pt.x - left) / w;
    return { x: g.wrap ? x - Math.floor(x) : x, y: (pt.z - top) / d };
  };
  const unproject = (x: number, y: number) => ({ x: left + w * x, z: top + d * y });
  return { w, d, project, unproject };
}

/** Fit known hexes inside the atlas, keeping a little context and the same scale along both axes. */
export function exploredChart(g: Grid, world: ReturnType<typeof chart>, tiles: number[], aspect = world.w / world.d) {
  if (!tiles.length) return world;
  let west = 1, north = 1, east = 0, south = 0;
  for (const tile of tiles) {
    const pt = world.project(centre(g, tile));
    west = Math.min(west, pt.x);
    east = Math.max(east, pt.x);
    north = Math.min(north, pt.y);
    south = Math.max(south, pt.y);
  }
  // On a phone we can use the space above and below the map without stretching the hexes.
  const ratio = aspect * world.d / world.w;
  const span = Math.max((east - west + 4 / g.width) / ratio, south - north + 4 / g.height, 9 / g.height, 0.2);
  const sx = Math.min(1, span * ratio);
  const sy = Math.min(1, span);
  if (sx === 1 && sy === 1) return world;
  const corner = (a: number, b: number, size: number) => Math.max(0, Math.min(1 - size, (a + b - size) / 2));
  const x0 = corner(west, east, sx);
  const y0 = corner(north, south, sy);
  return {
    w: world.w * sx,
    d: world.d * sy,
    project(pt: Point) {
      const xy = world.project(pt);
      return { x: (xy.x - x0) / sx, y: (xy.y - y0) / sy };
    },
    unproject(x: number, y: number) {
      return world.unproject(x0 + x * sx, y0 + y * sy);
    },
  };
}
