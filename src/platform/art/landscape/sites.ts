import type { Cell, Landscape, LandKind } from './settings';
import type { Ground } from './plan';
import { groundKeys, indexOfCell, inside, landRadius, lowest, highest, seaSurface } from './settings';

export const siteKinds = ['mill', 'cabin', 'bridge', 'orchard', 'pier', 'beacon'] as const;
export type SiteKind = (typeof siteKinds)[number];
export interface Site extends Cell {
  id: string;
  kind: SiteKind;
  /** Anchor at ground height by default. Rotation in quarter-turns measured in degrees. */
  y?: number;
  yaw?: 0 | 90 | 180 | 270;
}
export const siteLimit = 24;
export const siteNames: Record<SiteKind, string> = {
  mill: 'Windmill',
  cabin: 'Cottage',
  bridge: 'Footbridge',
  orchard: 'Orchard',
  pier: 'Jetty',
  beacon: 'Beacon',
};
const extents: Record<SiteKind, [number, number]> = {
  mill: [3, 3],
  cabin: [4, 4],
  bridge: [8, 2],
  orchard: [2, 2],
  pier: [2, 6],
  beacon: [2, 2],
};
export const dimensions = (site: Site) => {
  const [w, d] = extents[site.kind];
  return site.yaw === 90 || site.yaw === 270 ? { rx: d, rz: w } : { rx: w, rz: d };
};
export function siteAt<T extends Site>(sites: T[], point: Cell) {
  return sites.find((s) => {
    const { rx, rz } = dimensions(s);
    return Math.abs(point.x - s.x) <= rx && Math.abs(point.z - s.z) <= rz;
  });
}
export function sitesFor(s: Pick<Landscape, 'preset' | 'sites'>): Site[] {
  if (s.sites !== undefined) return s.sites;
  switch (s.preset) {
    case 'flat':
      return [];
    case 'valley':
      return [
        { id: 'mill', kind: 'mill', x: -5, z: -15, y: 70 },
        { id: 'crossing', kind: 'bridge', x: 7, z: -10, y: 70 },
        { id: 'home', kind: 'cabin', x: 20, z: -15, y: 70, yaw: 270 },
        { id: 'grove', kind: 'orchard', x: -8, z: -5, y: 70 },
        { id: 'cherry', kind: 'orchard', x: 5, z: -5, y: 68 },
      ];
    case 'coast':
      return [
        { id: 'beam', kind: 'beacon', x: -4, z: -17, y: 68 },
        { id: 'pier', kind: 'pier', x: 13, z: -17, y: 64 },
        { id: 'home', kind: 'cabin', x: -13, z: -7, y: 70, yaw: 90 },
        { id: 'grove', kind: 'orchard', x: 6, z: -6, y: 68 },
      ];
    case 'peaks':
      return [
        { id: 'lodge', kind: 'cabin', x: 5, z: -14, y: 71 },
        { id: 'lookout', kind: 'beacon', x: -19, z: -19 },
        { id: 'pine', kind: 'orchard', x: -7, z: -5, y: 70 },
      ];
  }
}

export function readSites(raw: unknown): Site[] {
  if (!Array.isArray(raw) || raw.length > siteLimit) throw Error('Place up to ' + siteLimit + ' landmarks.');
  const checked: Site[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Object.keys(item).some((k) => !['id', 'kind', 'x', 'z', 'y', 'yaw'].includes(k)))
      throw Error('Expected a landmark with id, kind, x and z.');
    const { id, kind, x, z, y, yaw } = item;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(id) || checked.some((s) => s.id === id))
      throw Error('Give each landmark a unique ID.');
    if (!siteKinds.includes(kind)) throw Error('Choose a landmark from ' + siteKinds.join(', ') + '.');
    if (!Number.isInteger(x) || !Number.isInteger(z) || !inside(x, z)) throw Error('Place ' + id + ' at whole coordinates on the map.');
    if (y !== undefined && (!Number.isInteger(y) || y < lowest || y > highest))
      throw Error('Choose a ground height from ' + lowest + ' to ' + highest + '.');
    if (yaw !== undefined && ![0, 90, 180, 270].includes(yaw)) throw Error('Use 0, 90, 180 or 270 degrees for ' + id + '.');
    const site = { id, kind, x, z, ...(y === undefined ? {} : { y }), ...(yaw === undefined ? {} : { yaw }) };
    const { rx, rz } = dimensions(site);
    if (Math.abs(x) + rx > landRadius || Math.abs(z) + rz > landRadius) throw Error('Move ' + id + ' closer to the center so it fits.');
    for (const o of checked) {
      const d = dimensions(o);
      if (Math.abs(o.x - x) <= rx + d.rx && Math.abs(o.z - z) <= rz + d.rz)
        throw Error(id + ' overlaps ' + o.id + '. Move it to open land.');
    }
    checked.push(site);
  }
  return checked;
}

export function siteHeight(s: Site, g: Ground) {
  return s.y ?? g.sites?.find((site) => site.id === s.id)?.y ?? Math.max(seaSurface, g.heights[indexOfCell(s.x, s.z)]);
}
export type AnchoredSite = Site & { y: number };
export function onDeck(s: Site, p: Cell) {
  if (s.kind !== 'bridge' && s.kind !== 'pier') return false;
  const { rx, rz } = dimensions(s);
  return Math.abs(s.x - p.x) <= (rx === 2 ? 1 : rx) && Math.abs(s.z - p.z) <= (rz === 2 ? 1 : rz);
}
export function localToCell(site: Site, x: number, z: number) {
  switch (site.yaw) {
    case 90:
      return { x: site.x + z, z: site.z - x };
    case 180:
      return { x: site.x - x, z: site.z - z };
    case 270:
      return { x: site.x - z, z: site.z + x };
    default:
      return { x: site.x + x, z: site.z + z };
  }
}

/** Grade a pad and taper the outer bank. A bridge keeps a channel beneath it.
 * Apply before brush changes so a path can be painted right up to the door. */
export function gradeSites(g: Ground, preset: LandKind, sites?: Site[]) {
  const anchored = sitesFor({ preset, sites }).map((s) => ({ ...s, y: siteHeight(s, g) }));
  g.sites = anchored;
  for (const s of anchored) {
    const [rx, rz] = extents[s.kind],
      y = s.y;
    for (let k = -rz - 3; k <= rz + 3; k++)
      for (let j = -rx - 3; j <= rx + 3; j++) {
        const { x, z } = localToCell(s, j, k);
        if (!inside(x, z)) continue;
        const d = Math.max(0, Math.abs(j) - rx, Math.abs(k) - rz);
        if (d > 0 && siteAt(anchored, { x, z })) continue;
        const i = indexOfCell(x, z);
        const deck = (s.kind === 'bridge' && Math.abs(j) < 8) || (s.kind === 'pier' && k < 5);
        const surface = deck ? Math.max(lowest, Math.min(y - 2, g.heights[i])) : y;
        g.heights[i] = Math.round(surface + ((g.heights[i] - surface) * d) / 4);
        if (!d) {
          g.plants[i] = 0;
          if (deck) continue;
          g.materials[i] = groundKeys.indexOf(
            s.kind === 'pier' ? 'sand' : s.kind === 'beacon' ? 'paving' : s.kind === 'orchard' ? 'fern' : 'turf',
          );
        }
      }
  }
}
