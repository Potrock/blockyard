import { centre } from '../geometry';
import { CIVS } from '../rules/civs';
import { store } from './store';
import type { chart } from './mapmath';

interface Box { x: number; y: number; w: number; h: number }
export interface CityLabel extends Box { tile: number }

function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Keep the cities in their real locations. Only move the names to make room for their neighbours. */
export function cityLabels(ctx: CanvasRenderingContext2D, map: ReturnType<typeof chart>, scale: number) {
  const g = store.grid!;
  const v = store.view!;
  const width = ctx.canvas.width / scale;
  const height = ctx.canvas.height / scale;
  const labels: CityLabel[] = [];
  const points = v.cities.map((city) => {
    const pt = map.project(centre(g, city.tile));
    return { city, x: pt.x * width, y: pt.y * height };
  });
  const taken: Box[] = points.map(({ x, y }) => ({ x: x - 5, y: y - 5, w: 10, h: 10 }));
  // Where room is scarce prioritize our cities, then capitals, then larger cities.
  const rank = (c: typeof v.cities[number]) => (c.owner === v.you ? 10000 : 0) + (c.capital ? 1000 : 0) + c.pop;
  points.sort((a, b) => rank(b.city) - rank(a.city));
  ctx.save();
  ctx.scale(scale, scale);
  ctx.font = '650 12px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (const { city, x, y } of points) {
    const color = CIVS[v.players[city.owner]?.civ]?.color ?? '#93b1ba';
    const w = Math.ceil(ctx.measureText(city.name).width) + 24;
    const h = 23;
    const positions = [[-w / 2, 8], [-w / 2, -h - 8], [9, -h / 2], [-w - 9, -h / 2]];
    for (const [dx, dy] of positions) {
      const left = Math.round(x + dx);
      const top = Math.round(y + dy);
      if (top < 2 || left < 2 || left + w > width - 2 || top + h > height - 2) continue;
      const box = { x: left, y: top, w, h };
      if (taken.some((b) => overlap(b, box))) continue;
      taken.push({ x: left - 2, y: top - 2, w: w + 4, h: h + 4 });
      labels.push({ ...box, tile: city.tile });
      ctx.beginPath();
      ctx.roundRect(left + .5, top + .5, w - 1, h - 1, 6);
      ctx.fillStyle = '#061924ef';
      ctx.fill();
      ctx.strokeStyle = city.capital ? '#ffda86d9' : '#b5cfd650';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(left + 10, top + h / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fffc';
      ctx.stroke();
      ctx.fillStyle = city.capital ? '#ffdfa1' : '#fff';
      ctx.fillText(city.name, left + 17, top + h / 2 + 1);
      break;
    }
  }
  ctx.restore();
  return labels;
}
