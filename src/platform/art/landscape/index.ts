import type { BlockDefinition, GameMeta, MapZone, PhysicsGround, Piece, SharedDefinition, TerrainMap } from '@platform';
import { artDirection } from '../direction';
import { checkSpawn, landscapeGround, type Ground } from './plan';
import { landscapeGrove, landscapeStructures } from './grove';
import { landscapeBuildings } from './buildings';
import { onDeck, siteAt } from './sites';
import { landKey, landscapeBlocks, landscapeColors, colorHex, type LandTheme } from './paint';
import {
  groundKeys,
  indexOfCell,
  landRadius as R,
  landSide as side,
  pointOfCell,
  readLandscape,
  seaSurface,
  type Landscape,
} from './settings';

export { groundAt, editLandscape } from './plan';
export { landscapeScenery } from './scenery';
export { sitesFor as landscapeSites, siteKinds as landmarkKinds, type Site as Landmark } from './sites';
export {
  landscapes,
  surfaces as landSurfaces,
  readLandscape,
  type Landscape,
  type LandEdit,
  type Brush as LandBrush,
  type LandKind,
  type Surface as LandSurface,
} from './settings';
export { landscapeColors, type LandTheme } from './paint';

export function landscapePlan(options: Partial<Landscape> = {}, theme: LandTheme = 'meadow') {
  const settings = readLandscape(options);
  const ground = landscapeGround(settings);
  const spawn = checkSpawn(ground, settings.spawn);
  const colors = landscapeColors(settings.preset, theme);
  const grove = landscapeGrove(settings, ground);
  const buildings = landscapeBuildings(ground);
  const physics: PhysicsGround & { obstacles: Piece[] } = {
    x: -R + 0.5,
    z: -R + 0.5,
    width: side,
    depth: side,
    heights: buildings.walk,
    obstacles: buildings.obstacles,
  };
  return { settings, ground, spawn, colors, grove, physics, theme, buildings };
}
export type LandscapePlan = ReturnType<typeof landscapePlan>;
const bottom = (name: (typeof groundKeys)[number]) =>
  name === 'turf' || name === 'fern' || name === 'trail' ? 'earth' : name === 'stone' || name === 'snow' ? 'rock' : name;
export function landscapeMap(plan: LandscapePlan): TerrainMap {
  const { ground: g, settings: s } = plan;
  const palette: MapZone[] = groundKeys.map((name) => {
    const top = landKey(name);
    return { surface: { top, steep: top, steepness: 64, fill: landKey(bottom(name)), depth: 5, bed: top }, roughness: 0 };
  });
  return {
    origin: { x: -R, z: -R },
    cell: 1,
    width: side,
    depth: side,
    heights: Uint16Array.from(g.heights, (v) => v * 256),
    zones: g.materials,
    palette,
    outside: s.preset === 'flat' ? { height: 70, zone: 0 } : { height: 49, zone: 2 },
  };
}

export function landscapeStart({ settings, spawn }: LandscapePlan) {
  return {
    spawn,
    spawnYaw: (settings.spawn.yaw * Math.PI) / 180,
    spawnPitch: settings.sites === undefined && settings.preset !== 'flat' ? 0.025 : -0.12,
  };
}

export function landscapeBackdrop({ settings: { backdrop, preset }, theme }: Pick<LandscapePlan, 'settings' | 'theme'>) {
  if (backdrop !== 'auto') return backdrop === 'open' ? undefined : backdrop;
  if (preset === 'coast' || preset === 'flat') return undefined;
  if (preset === 'peaks') return 'alpine';
  return theme === 'canyon' ? 'mesa' : 'hills';
}

export function landscapeWorld(meta: GameMeta, plan: LandscapePlan): SharedDefinition {
  const { settings: s, spawn, theme, colors: c, grove } = plan;
  const style = artDirection(
    theme === 'midnight'
      ? 'Midnight'
      : theme === 'canyon'
        ? 'Ember'
        : s.preset === 'coast'
          ? 'Harbor'
          : s.preset === 'peaks'
            ? 'Alpine'
            : 'Garden',
  );
  const blocks: Record<string, BlockDefinition> = landscapeBlocks(c);
  const start = landscapeStart(plan);
  const yaw = start.spawnYaw;
  return {
    ...meta,
    blocks,
    player: { build: s.build, fly: s.fly, health: false, ...(s.build ? { hotbar: 'blocks' as const } : {}) },
    world: {
      seed: s.seed,
      terrain: 'map',
      map: () => landscapeMap(plan),
      structures: landscapeStructures([...grove.pieces, ...grove.flowers, ...plan.buildings.blocks]),
      ...start,
      persist: s.persist,
      time: s.time,
      freezeTime: !s.cycle,
      maxViewDistance: 7,
      lighting: {
        ...style.lighting,
        backdrop: landscapeBackdrop(plan),
        water: colorHex(c.deep),
        shallows: colorHex(c.water),
        visibility: 91,
        ...(s.weather === 'rain'
          ? { cloudCover: 0.45 + 0.005 * s.intensity, haze: 1 + s.intensity * 0.013, skylight: '#9fbbd9', sunlight: '#ccdef3' }
          : {}),
      },
      showcase: {
        eye: { x: spawn.x + Math.sin(yaw) * 8 + Math.cos(yaw) * 8, y: spawn.y + 10, z: spawn.z + Math.cos(yaw) * 8 - Math.sin(yaw) * 8 },
        target: { x: spawn.x - Math.sin(yaw) * 6, y: spawn.y + 1, z: spawn.z - Math.cos(yaw) * 6 },
        drift: 0.65,
      },
    },
    hud: { hotbar: s.build, health: 'none', theme: style.theme({ colors: { accent: meta.accent } }) },
  };
}

/** Exposed columns only, for editor meshes. The engine receives native terrain
 * samples instead, so a client never needs to import the editor mesh builder. */
export function landscapeBoxes(ground: Ground, water = true): Piece[] {
  const pieces: Piece[] = [];
  const { heights, materials } = ground;
  for (let i = 0; i < heights.length; i++) {
    const { x, z } = pointOfCell(i),
      y = heights[i],
      mat = groundKeys[materials[i]];
    if (water && y < seaSurface) {
      pieces.push([x, seaSurface - 1, z, 1, 1, 1, y < seaSurface - 3 ? 'vale_deep' : 'vale_water']);
      continue;
    }
    const north = z > -R ? heights[i - side] : seaSurface,
      south = z < R ? heights[i + side] : seaSurface;
    const west = x > -R ? heights[i - 1] : seaSurface,
      east = x < R ? heights[i + 1] : seaSurface;
    const low = Math.max(water ? seaSurface : 0, Math.min(north, south, west, east));
    if (low < y - 1) pieces.push([x, low, z, 1, y - low - 1, 1, landKey(bottom(mat))]);
    pieces.push([x, y - 1, z, 1, 1, 1, landKey(mat)]);
  }
  return pieces;
}
export function landscapeHeight(g: Ground, x: number, z: number) {
  const cell = { x: Math.max(-R, Math.min(R, Math.floor(x))), z: Math.max(-R, Math.min(R, Math.floor(z))) };
  const terrain = g.heights[indexOfCell(cell.x, cell.z)];
  const site = siteAt(g.sites ?? [], cell);
  return site && onDeck(site, cell) ? Math.max(terrain, site.y) : terrain;
}
