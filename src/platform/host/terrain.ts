import { sitesFor, dimensions, siteAt, onDeck } from '../art/landscape/sites';
import { landscapePlan, groundAt, type LandTheme, type Landscape } from '../art/landscape';
import { landRadius, seaSurface, type Cell } from '../art/landscape/settings';
import { landscapePixels } from '../art/landscape/map';
import { pngImage } from './png';

export function terrainReport(s: Landscape, theme: LandTheme, objects: Cell[], points: Cell[], includeImage: boolean) {
  const { ground, grove, colors } = landscapePlan(s, theme);
  const { changes, ...options } = s;
  function sample({ x, z }: Cell) {
    const site = siteAt(ground.sites ?? [], { x, z });
    const cell = groundAt(ground, x, z);
    if (!site) return cell;
    return { ...cell, site: site.id, ...(onDeck(site, { x, z }) ? { deck: site.y } : {}) };
  }
  const samples = points.map(sample);
  const settings = { ...options, backdrop: options.backdrop ?? 'open', theme };
  const sites = sitesFor(s);
  const siteDetails = ground.sites?.map((site) => ({ id: site.id, y: site.y, ...dimensions(site) }));
  const common = {
    settings,
    sites,
    siteDetails,
    samples,
    spawn: sample(s.spawn),
    changedColumns: changes?.reduce((n, r) => n + r[2], 0) ?? 0,
    bounds: { min: -landRadius, max: landRadius, seaSurface },
    coordinates:
      'Whole block columns. Center props at x + 0.5, y, z + 0.5. Water gives depth. On bridges use deck height if higher than y. sites is editable, siteDetails has resolved y and half-widths rx, rz.',
  };
  if (!includeImage) return common;
  const { width, data } = landscapePixels(ground, colors, { grid: true, grove, objects, spawn: s.spawn, scale: 6 });
  const png = Buffer.alloc((width * 4 + 1) * width);
  for (let i = 0; i < width; i++) png.set(data.subarray(i * width * 4, (i + 1) * width * 4), i * (width * 4 + 1) + 1);
  return {
    ...common,
    image: pngImage(width, width, png),
    legend:
      'North (−Z) is up, +X right. Grid lines every 8 blocks, with a 6 × 6 pixel square per column. White diamond marks spawn and gold marks authored objects.',
  };
}
