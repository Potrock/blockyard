import { seaMarks, shoreRadius, type Island, type SeaChart, type VoyageDisplay } from '@platform/art';
import type { Vec3 } from '@platform';

const tau = 2 * Math.PI;
const c = 110;
const coast = { harbour: '#f1bc70', caldera: '#cc7255', lagoon: '#8ddfbc', grove: '#92cd65', arch: '#c6cc7a', temple: '#edb96c', mill: '#afd77a' };

/** Reuse the shoreline curves. Only the compass rotates, so islands always
 * match the orientation of the full sea chart. */
export function compass(plan: SeaChart) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sw-map';
  canvas.width = canvas.height = 2 * c;
  const ctx = canvas.getContext('2d')!;
  const marks = seaMarks(plan);
  const islands = plan.islands.map((isle: Island) => {
    const path = new Path2D();
    for (let j = 0; j < 45; ++j) {
      const a = j * tau / 45;
      const r = shoreRadius(isle, a);
      path.lineTo(isle.x + 0.5 + r * Math.cos(a), isle.z + 0.5 + r * Math.sin(a));
    }
    path.closePath();
    return { path, isle };
  });
  function disc(x: number, y: number, r: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }
  let previous = '';
  function draw(pos: Vec3, heading: number, data: VoyageDisplay) {
    const key = [Math.round(pos.x * 5), Math.round(pos.z * 5), Math.round(heading * 100), data.goal, data.stop, data.salvage, data.target?.x, data.target?.z, !!data.sailing].join('/');
    if (previous === key) return;
    previous = key;
    const scale = data.sailing ? 1.22 : 2.78;
    ctx.save();
    ctx.translate(c, c);
    disc(0, 0, c - 1, '#09283e');
    disc(0, 0, c - 6, '#fedb83');
    disc(0, 0, c - 9, '#153447');
    ctx.save();
    disc(0, 0, c - 13, '#19667e');
    ctx.clip();
    ctx.scale(scale, scale);
    ctx.translate(-pos.x, -pos.z);
    const edge = c / scale;
    ctx.beginPath();
    for (let j = Math.floor((pos.x - edge) / 15); j <= (pos.x + edge) / 15; ++j) {
      ctx.moveTo(j * 15, pos.z - edge); ctx.lineTo(j * 15, pos.z + edge);
    }
    for (let j = Math.floor((pos.z - edge) / 15); j <= (pos.z + edge) / 15; ++j) {
      ctx.moveTo(pos.x - edge, j * 15); ctx.lineTo(pos.x + edge, j * 15);
    }
    ctx.lineWidth = 1 / scale;
    ctx.strokeStyle = '#d6fcff30';
    ctx.stroke();
    for (const { path, isle } of islands) {
      if (Math.abs(pos.x - isle.x) > edge + 37 || Math.abs(pos.z - isle.z) > edge + 37) continue;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#4ddccc66';
      ctx.stroke(path);
      ctx.lineWidth = 4.7;
      ctx.strokeStyle = '#ffe0a0';
      ctx.stroke(path);
      ctx.fillStyle = coast[isle.kind];
      ctx.fill(path);
      ctx.fillStyle = '#674533';
      ctx.fillRect(isle.x - 0.8, isle.landing.z - 1, 2.6, isle.launch.z - isle.landing.z - 3);
    }
    for (const mark of marks) {
      const { x, z } = mark;
      if (Math.abs(x - pos.x) > edge || Math.abs(z - pos.z) > edge) continue;
      if (mark.kind === 'eddy') {
        disc(x, z, 7.5, '#74d7f9');
        disc(x, z, 5.3, '#0a445f');
        disc(x, z, 2.2, '#74d7f9');
      } else if (data.salvage & (1 << (mark.stop - 1))) {
        ctx.fillStyle = '#5e3e35'; ctx.fillRect(x - 5.4, z - 4.9, 10.8, 9.8);
        ctx.fillStyle = '#ff9a32'; ctx.fillRect(x - 4, z - 3.5, 8, 7);
        ctx.fillStyle = '#ffef9b'; ctx.fillRect(x - 1.5, z - 3.5, 3, 7);
      }
    }
    ctx.restore();
    if (data.target) {
      let dx = (data.target.x - pos.x) * scale, dz = (data.target.z - pos.z) * scale;
      const factor = Math.max(1, Math.hypot(dx, dz) / 81);
      dx /= factor; dz /= factor;
      ctx.save();
      ctx.translate(dx, dz);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#562c32'; ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = '#ffc754'; ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }
    ctx.save();
    ctx.rotate(-heading);
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(15, 15); ctx.lineTo(0, 9); ctx.lineTo(-15, 15); ctx.closePath();
    ctx.strokeStyle = '#663734'; ctx.lineWidth = 4.5; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = '#fff8e2'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(9, 9); ctx.lineTo(0, 4); ctx.lineTo(-9, 9); ctx.closePath();
    ctx.fillStyle = '#f7513f'; ctx.fill();
    ctx.restore();
    for (let i = 0; i < 24; i++) {
      const a = tau * i / 24;
      disc(Math.sin(a) * 100, -Math.cos(a) * 100, i % 6 ? 1.6 : 3.1, '#fae7a3');
    }
    disc(0, -89, 16, '#0d354b');
    ctx.font = '800 21px sans-serif';
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff3cc'; ctx.fillText('N', 0, -81);
    ctx.restore();
  }
  return { canvas, draw };
}
