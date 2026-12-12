import { centre, corners, hexW } from '../geometry';
import { CIVS } from '../rules/civs';
import { NATURAL_WONDERS } from '../rules/nature';
import { cam, centreEmpire, homeTile, lookAt, zoom } from './camera';
import { chart, exploredChart, groundOffset, type Point } from './mapmath';
import { cityLabels, type CityLabel } from './maplabels';
import { minimapPings } from './chat';
import { icon } from './icons';
import { lensBar } from './lenses';
import { pinColor, pinsButton } from './pins';
import { store } from './store';
import { bigTitle, click, h, togglePanel } from './ui';

const LAND: Record<string, string> = {
  grassland: '#92bc65', plains: '#c3b763', desert: '#e3bb7b', tundra: '#a4b4a1', snow: '#e4eee1',
  coast: '#429bb0', ocean: '#235878', lake: '#5ba5b4',
};

interface MapLayer {
  known: typeof store.known;
  markers: string;
  canvas: HTMLCanvasElement;
  refresh: () => void;
}

let mini: MapLayer | undefined;
let atlas: MapLayer | undefined;
const options = { terrain: false, names: true, focus: undefined as boolean | undefined };
const portrait = () => window.innerWidth < window.innerHeight;
const active = (key: keyof typeof options) => options[key] ?? portrait();

export function updateMinimap() {
  if (!store.view) {
    mini = atlas = undefined;
    return;
  }
  if (store.panel !== 'atlas') atlas = undefined;
  if (!store.mapCovered) mini?.refresh();
  atlas?.refresh();
}

function chartCanvas(large: boolean) {
  const g = store.grid!;
  const v = store.view!;
  const home = homeTile();
  const pings: [number, string][] = [];
  minimapPings((t, color) => pings.push([t, color]));

  // The turn clock, selections and the chat can redraw the corner many times with an unchanged
  // map. Reuse its canvas until the player learns more terrain or a marker actually changes.
  const markers = JSON.stringify([
    home, v.players.map((p) => p.civ),
    large ? [options, portrait(), v.cities.map((c) => [c.tile, c.capital, c.name, c.owner, c.pop])] : v.cities.map((c) => [c.tile, c.capital]),
    v.pins.map((p) => [p.tile, pinColor(p)]), pings,
  ]);
  const layer = large ? atlas : mini;
  if (layer && layer.known === store.known && layer.markers === markers) {
    layer.refresh();
    return layer.canvas;
  }

  const world = chart(g, home);
  const frame = large && active('focus')
    ? exploredChart(g, world, store.known.flatMap((k, i) => k ? [i] : []), portrait() ? .78 : undefined)
    : world;
  const width = large ? Math.round(1800 * Math.min(1, frame.w / frame.d)) : 500;
  const height = Math.round(width * frame.d / frame.w);
  const canvas = h('canvas', { width, height, 'aria-label': 'Explored world and current camera position' }) as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  base.width = width;
  base.height = height;
  const ink = base.getContext('2d')!;
  const dx = width / frame.w;
  const dy = height / frame.d;
  ink.fillStyle = '#071923';
  ink.fillRect(0, 0, width, height);
  ink.fillStyle = '#19435352';
  const interval = large ? 60 : 32;
  for (let i = interval; i < width; i += interval) ink.fillRect(i, 0, 1, height);
  for (let i = interval; i < height; i += interval) ink.fillRect(0, i, width, 1);
  const places = (pt: Point, radius: number, draw: (x: number, y: number) => void) => {
    const uv = frame.project(pt);
    const x = uv.x * width;
    const y = uv.y * height;
    draw(x, y);
    const repeat = world.w * dx;
    if (g.wrap && x < radius) draw(x + repeat, y);
    if (g.wrap && x + radius > width) draw(x - repeat, y);
  };
  const half = hexW(g) * dx / 2;
  // Only player-known tiles are painted. The background never gives away the coast or hidden cities.
  for (let t = 0; t < store.known.length; t++) {
    const k = store.known[t];
    if (!k) continue;
    const s = store.terrain[t];
    const mid = centre(g, t);
    const polygon = corners(g, t);
    const civ = k.owner >= 0 && !(large && options.terrain) ? CIVS[v.players[k.owner]?.civ] : null;
    const land = s.elevation === 'mountain' ? '#adbab7' : k.feature === 'forest' ? '#498558'
      : k.feature === 'jungle' ? '#2f7550' : s.elevation === 'hills' ? '#b3a36d' : LAND[s.terrain];
    ink.fillStyle = civ?.color ?? (k.wonder ? NATURAL_WONDERS[k.wonder]?.color ?? '#ffd073' : land);
    ink.globalAlpha = k.visible ? 1 : .64;
    ink.strokeStyle = large ? '#09172159' : ink.fillStyle;
    ink.lineWidth = 1.2;
    places(mid, half, (x, y) => {
      ink.beginPath();
      for (const p of polygon) ink.lineTo(x + (p.x - mid.x) * dx, y + (p.z - mid.z) * dy);
      ink.closePath();
      ink.fill();
      ink.stroke();
    });
  }
  ink.globalAlpha = 1;
  const dot = (t: number, radius: number, color: string, ring = false) => places(centre(g, t), radius, (x, y) => {
    ink.beginPath();
    ink.arc(x, y, radius, 0, 2 * Math.PI);
    ink.lineWidth = large ? 5 : 3;
    ink.strokeStyle = '#06141f';
    ink.stroke();
    if (ring) {
      ink.strokeStyle = color;
      ink.lineWidth *= .6;
      ink.stroke();
    } else {
      ink.fillStyle = color;
      ink.fill();
    }
  });
  for (const c of v.cities) dot(c.tile, large ? 7 : 3.8, c.capital ? '#ffcd59' : '#fff');
  for (const p of v.pins) dot(p.tile, large ? 8 : 4, pinColor(p));
  for (const [t, color] of pings) dot(t, large ? 16 : 10, color, true);

  // A move or zoom only redraws the four edges, including both pieces of a view crossing the seam.
  let labels: CityLabel[] = [];
  let previous = '';
  const refresh = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const visibleWidth = large ? canvas.clientWidth : 0;
    const key = `${cam.x} ${cam.z} ${cam.dist} ${w} ${h} ${visibleWidth}`;
    if (key === previous) return;
    previous = key;
    ctx.drawImage(base, 0, 0);
    const vertices = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => groundOffset(x, y, w, h, cam.dist));
    places(cam, Math.abs(vertices[0].x) * dx, (x, y) => {
      ctx.beginPath();
      for (const q of vertices) ctx.lineTo(x + q.x * dx, y + q.z * dy);
      ctx.closePath();
      ctx.fillStyle = '#ffffff10';
      ctx.fill();
      ctx.strokeStyle = '#041620b0';
      ctx.lineWidth = large ? 6 : 4;
      ctx.stroke();
      ctx.strokeStyle = '#fff4ce';
      ctx.lineWidth = large ? 3 : 2;
      ctx.stroke();
    });
    if (large && options.names && visibleWidth) labels = cityLabels(ctx, frame, width / visibleWidth);
  };
  refresh();
  const next = { canvas, refresh, markers, known: store.known };
  if (large) atlas = next;
  else mini = next;
  const jump = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const ratio = (n: number) => Math.max(0, Math.min(1, n));
    const x = ratio((event.clientX - rect.left) / rect.width);
    const y = ratio((event.clientY - rect.top) / rect.height);
    const label = labels.find((l) => x * canvas.clientWidth >= l.x && x * canvas.clientWidth <= l.x + l.w
      && y * canvas.clientHeight >= l.y && y * canvas.clientHeight <= l.y + l.h);
    const target = label ? centre(g, label.tile) : frame.unproject(x, y);
    if (large) {
      lookAt(target.x, target.z);
      togglePanel('atlas');
    } else {
      cam.x = target.x;
      cam.z = target.z;
      cam.goal = null;
    }
  };
  if (large) canvas.addEventListener('click', (event) => jump(event));
  else {
    canvas.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      jump(event);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (canvas.hasPointerCapture(event.pointerId)) jump(event);
    });
  }
  return canvas;
}

export function minimap() {
  const control = (glyph: string, label: string, onclick: () => void) =>
    h('button', { onclick, title: label, 'aria-label': label }, icon(glyph, 16));
  return h('div.cv-minimap.cv-panel', {},
    chartCanvas(false),
    h('div.mm-tools', {},
      control('plus', 'Zoom in (+)', () => zoom(.8)),
      control('minus', 'Zoom out (−)', () => zoom(1.25)),
      control('locate', 'Centre on selection or capital (C)', () => centreEmpire()),
      control('globe', 'World map (G)', () => togglePanel('atlas')),
    ),
    lensBar(), pinsButton(),
  );
}

export function worldMap() {
  const v = store.view!;
  const known = store.known.filter(Boolean).length;
  const percent = Math.round(100 * known / (store.grid!.width * store.grid!.height));
  const cities = v.cities.filter((c) => c.owner === v.you || !!store.known[c.tile])
    .sort((a, b) => Number(b.owner === v.you) - Number(a.owner === v.you) || a.owner - b.owner || Number(b.capital) - Number(a.capital));
  const control = (key: keyof typeof options, name: string, glyph: string, title: string) =>
    h(`button${active(key) ? '.on' : ''}`, {
      title, 'aria-pressed': String(active(key)),
      onclick: () => {
        options[key] = !active(key);
        store.changed++;
      },
    }, icon(glyph, 15), name);
  const [close, title] = bigTitle('globe', '#246779', 'World map', `${percent}% explored  ·  ${click(true)} a city or any point to go there`, 'atlas');
  title.append(h('div.mm-options', {},
    control('focus', 'Zoom to explored', 'lens', 'Fit the explored part of the world'),
    control('terrain', 'Terrain', 'food', 'Show land cover instead of borders'),
    control('names', 'City names', 'city', 'Label cities on the map'),
  ));
  return h('div.cv-big.cv-panel.mm-world', {},
    close, title,
    h('div.mm-sheet', {}, chartCanvas(true)),
    h('div.mm-places.cv-scroll', {}, ...cities.map((city) => {
      const civ = CIVS[v.players[city.owner]?.civ];
      return h('button.cv-btn', { onclick: () => {
        const pt = centre(store.grid!, city.tile);
        lookAt(pt.x, pt.z);
        togglePanel('atlas');
      } }, h('i', { style: `background:${civ?.color ?? '#789'}` }), city.capital && icon('crown', 14, '#ffd073'), city.name);
    })),
  );
}
