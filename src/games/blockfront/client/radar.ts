import type { Client } from '@platform/client';
import type { MapSpec } from '../map';
import { TEAMS } from '../teams';
import type { BattleState, RadarState } from '../telemetry';
import { terrain } from './terrain';

const R = 100;
const RANGE = 58;
const scale = R / RANGE;
const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
};

/** Rotate the street plan around the player. The server filters enemy contacts. */
export function drawRadar(client: Client, canvas: HTMLCanvasElement, map: MapSpec, field: BattleState, contacts: RadarState, focus: string) {
  const ctx = canvas.getContext('2d')!;
  const plan = terrain(map);
  const me = client.me.position;
  const yaw = client.me.look.yaw;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  ctx.setTransform(2, 0, 0, 2, 2 * R, 2 * R);
  ctx.clearRect(-R, -R, R * 2, R * 2);
  ctx.save();
  circle(ctx, 0, 0, R);
  ctx.clip();
  ctx.fillStyle = '#071420';
  ctx.fill();
  ctx.save();
  ctx.rotate(yaw);
  ctx.scale(scale, scale);
  ctx.drawImage(plan.image, plan.x - me.x, plan.z - me.z, plan.width, plan.height);
  ctx.restore();
  ctx.fillStyle = '#89d7ff2c';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, R, -2.23, -0.91);
  ctx.fill();
  ctx.strokeStyle = '#d3e5fa36';
  for (const r of [25, 50, 75, 98]) {
    circle(ctx, 0, 0, r);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#d5eaff';
  ctx.fillText('N', 90 * sin, -90 * cos);
  for (const state of field.posts) {
    const spec = map.posts.find((p) => p.id === state.id)!;
    const dx = (spec.at.x - me.x) * scale,
      dz = (spec.at.z - me.z) * scale;
    const length = Math.hypot(dx, dz);
    if (length > R + 5 && state.id !== focus) continue;
    const clamp = Math.min(1, (R - 16) / (length || 1));
    const x = (dx * cos - dz * sin) * clamp,
      y = (dz * cos + dx * sin) * clamp;
    const hot = state.id === focus;
    const color = hot ? '#ffda78' : state.owner === null ? '#eff8ff' : TEAMS[state.owner].color;
    const radius = spec.radius * scale;
    if (!spec.locked && (!field.relay || field.relay.id === state.id) && length < R) {
      ctx.lineWidth = 1.1;
      circle(ctx, x, y, radius);
      ctx.fillStyle = color + '40';
      ctx.fill();
      ctx.strokeStyle = color + 'bb';
      ctx.stroke();
    }
    if (length < 10) continue;
    circle(ctx, x, y, hot ? 11 : 9);
    ctx.fillStyle = hot ? color : '#0a1622ec';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    ctx.font = 'bold ' + (hot ? 15 : 12) + 'px sans-serif';
    ctx.fillStyle = hot ? '#09151e' : color;
    ctx.fillText(spec.id, x, y + 1);
  }
  for (const figure of client.figures.all) {
    const id = figure.player;
    if (!id) continue;
    const friend = contacts.friends.includes(id);
    if (!friend && !contacts.enemies.includes(id)) continue;
    const pos = figure.root.position;
    const dx = (pos.x - me.x) * scale,
      dz = (pos.z - me.z) * scale;
    if (dx * dx + dz * dz > R * R) continue;
    const x = dx * cos - dz * sin,
      y = dz * cos + dx * sin;
    const size = contacts.heroes.includes(id) ? 6 : 4.2;
    const assisting = contacts.backup?.responders.includes(id);
    ctx.fillStyle = assisting ? '#6ffad0' : friend ? '#6be7ff' : '#ff625e';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#071b28';
    if (friend) circle(ctx, x, y, size);
    else {
      ctx.beginPath();
      ctx.moveTo(x, y - size - 1);
      ctx.lineTo(x + size + 1, y);
      ctx.lineTo(x, y + size + 1);
      ctx.lineTo(x - size - 1, y);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    if (assisting) {
      circle(ctx, x, y, size + 2.5);
      ctx.strokeStyle = '#6ffad0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  // A request stays visible on the rim even when its caller is across the map.
  if (contacts.backup) {
    const { at } = contacts.backup;
    const dx = (at.x - me.x) * scale,
      dz = (at.z - me.z) * scale;
    const clamp = Math.min(1, (R - 13) / (Math.hypot(dx, dz) || 1));
    const x = (dx * cos - dz * sin) * clamp,
      y = (dz * cos + dx * sin) * clamp;
    circle(ctx, x, y, 10);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#6ffad0';
    ctx.fillStyle = '#0c3434';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6ffad0';
    ctx.fillRect(x - 6, y - 1.5, 12, 3);
    ctx.fillRect(x - 1.5, y - 6, 3, 12);
  }
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(7, 7);
  ctx.lineTo(0, 4);
  ctx.lineTo(-7, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#0c1b27';
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
