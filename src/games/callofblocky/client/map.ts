import type { Vec3 } from '@platform';
import type { ClientKit } from '@platform/client';
import { mapById, type MapSpec } from '../map';
import { ZONE_RADIUS, type ModeId } from '../modes';

export interface MapState {
  map: string;
  mode: ModeId;
  zone?: Vec3;
  next?: Vec3;
  planted?: string;
  color?: string;
}

const SCALE = 4;

/** A floor plan from the same blocks as the level. Cache each storey on first visit.
 * The static plan shows the original walls even after a hole has been made in one. */
function floorPlan(map: MapSpec, y: number) {
  const { min, max } = map.bounds;
  const canvas = document.createElement('canvas');
  canvas.width = (max.x - min.x + 1) * SCALE;
  canvas.height = (max.z - min.z + 1) * SCALE;
  const c = canvas.getContext('2d')!;
  const block = (x: number, h: number, z: number) => {
    for (let i = map.structures.length - 1; i >= 0; i--) {
      const b = map.structures[i].get(x, h, z);
      if (b !== undefined) return b;
    }
    return h < map.floorY ? 'grass_block' : 'air';
  };
  for (let z = min.z; z <= max.z; z++) for (let x = min.x; x <= max.x; x++) {
    const ground = block(x, y - 1, z);
    const wall = block(x, y + 1, z);
    if (wall !== 'air' && wall !== 'water') c.fillStyle = '#7994a4';
    else if (block(x, y, z) !== 'air' && wall !== 'water') c.fillStyle = '#516b7e';
    else if (ground === 'water' || ground === 'air') c.fillStyle = '#0a1a2a';
    else if (ground === 'grass_block') c.fillStyle = '#194144';
    else if (typeof ground === 'string' && /asphalt|black|gray/.test(ground)) c.fillStyle = '#172d40';
    else c.fillStyle = '#264257';
    c.fillRect((x - min.x) * SCALE, (z - min.z) * SCALE, SCALE, SCALE);
  }
  return canvas;
}

function level(map: MapSpec, y: number) {
  const floor = map.floorY;
  if (map.id === 'jackrabbit' && y < floor - 2.5) return floor - 6;
  if (map.id === 'kahuna' && y < floor - 1) return floor - 2;
  const highest = map.id === 'hijacked' || map.id === 'rust' ? 3 : 1;
  return floor + 5 * Math.min(highest, Math.max(0, Math.round((y - floor) / 5)));
}

export function minimap(): ClientKit {
  return {
    name: 'cob-map',
    setup(client) {
      let map: MapSpec | undefined;
      let state: MapState;
      const levels = new Map<number, HTMLCanvasElement>();
      client.on('cob.map', (data) => {
        state = data as MapState;
        if (map?.id !== state.map) {
          map = mapById(state.map);
          levels.clear();
        }
      });
      client.hud.radarBackground((c, center, heading, scale, radius) => {
        if (!map) return;
        const floor = level(map, center.y);
        if (!levels.has(floor)) levels.set(floor, floorPlan(map, floor));
        const plan = levels.get(floor)!;
        c.fillStyle = '#061628ed';
        c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
        c.save();
        c.rotate(heading);
        c.drawImage(plan, (map.bounds.min.x - center.x) * scale, (map.bounds.min.z - center.z) * scale,
          plan.width / SCALE * scale, plan.height / SCALE * scale);
        // Objectives stay visible through changes of floor, even if the player is looking away.
        const mark = (p: Vec3, color: string, label: string) => {
          const dx = (p.x - center.x) * scale;
          const dz = (p.z - center.z) * scale;
          const k = Math.min(1, (radius - 9) / (Math.hypot(dx, dz) || 1));
          c.save();
          c.translate(dx * k, dz * k);
          c.rotate(-heading);
          c.fillStyle = color;
          c.strokeStyle = color;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(0, 0, label ? 7 : ZONE_RADIUS * scale * (k === 1 ? 1 : .65), 0, Math.PI * 2);
          c.globalAlpha = label ? 1 : .28;
          c.fill();
          c.globalAlpha = 1;
          c.stroke();
          if (label) {
            c.font = 'bold 11px sans-serif';
            c.textAlign = 'center';
            c.fillStyle = '#081525';
            c.fillText(label, 0, 4);
          }
          c.restore();
        };
        if (state.zone) mark(state.zone, state.color!, '');
        if (state.next) mark(state.next, '#ffffff', '›');
        if (state.mode === 'case') for (const site of map.bomb.sites) {
          if (!state.planted || state.planted === site.name) mark(site.at, state.planted ? '#ff5367' : '#ffbb31', site.name);
        }
        c.restore();
        c.fillStyle = '#d6ffff21';
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, radius * .77, -2.22, -.92);
        c.fill();
        c.fillStyle = '#0b1b32';
        c.beginPath();
        c.arc(0, 0, 7, 0, Math.PI * 2);
        c.fill();
      });
    },
  };
}
