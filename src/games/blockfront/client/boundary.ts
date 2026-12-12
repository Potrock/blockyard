import type { Client, SceneMesh } from '@platform/client';
import type { MapSpec, PostSpec } from '../map';
import { TEAMS } from '../teams';
import type { BattleState } from '../telemetry';

/** A dashed stripe on the actual capture radius. Leave gaps over drops and walls. */
const SEGMENTS = 56;
const TURN = (Math.PI * 2) / SEGMENTS;
const DOWN = { x: 0, y: -1, z: 0 };

function ground(client: Client, post: PostSpec) {
  const { at, radius } = post;
  return Array.from({ length: SEGMENTS }, (_, i) => {
    const origin = { x: at.x + Math.cos(i * TURN) * radius, y: at.y + 2.1, z: at.z + Math.sin(i * TURN) * radius };
    const hit = client.world.raycast(origin, DOWN, 3.6);
    return hit && hit.normal.y > 0 ? origin.y - hit.distance + 0.035 : null;
  });
}

function stripe(client: Client, post: PostSpec, heights: (number | null)[], color: string) {
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const { at, radius } = post;
  heights.forEach((y, i) => {
    if (y === null) return;
    const start = positions.length / 3;
    for (const [offset, side] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const angle = (i + offset * 0.39) * TURN;
      const r = radius + side * 0.12;
      positions.push(at.x + Math.cos(angle) * r, y, at.z + Math.sin(angle) * r);
      normals.push(0, 1, 0);
      uvs.push((side + 1) / 2, (offset + 1) / 2);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  });
  if (!indices.length) return null;
  const rgb = parseInt(color.slice(1), 16);
  const line = [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255];
  const edge = [21, 32, 48, 255];
  const mesh = client.scene.mesh({
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
    uvs: new Float32Array(uvs),
    pixels: new Uint8Array([...edge, ...line, ...line, ...line, ...line, ...edge]),
    emissive: new Uint8Array([0, 155, 155, 155, 155, 0]),
    width: 6,
    height: 1,
  });
  client.scene.add(mesh.node);
  return mesh;
}

/** One mesh per nearby objective. Only rebuild if the surface or the holding team changes. */
export function boundaries() {
  const visible = new Map<PostSpec, { mesh: SceneMesh; key: string }>();
  let next = 0;
  return {
    update(client: Client, map: MapSpec, battle: BattleState, dt: number) {
      next -= dt;
      if (next > 0) return;
      next = 0.4;
      const me = client.me.position;
      const keep = new Set<PostSpec>();
      for (const p of battle.posts) {
        const post = map.posts.find((entry) => entry.id === p.id);
        if (!post || post.locked || (battle.relay && battle.relay.id !== p.id)) continue;
        if (Math.hypot(me.x - post.at.x, me.z - post.at.z) > 40) continue;
        keep.add(post);
        const busy = p.count[0] && p.count[1];
        const color = busy || battle.relay ? '#ffd267' : p.owner === null ? '#d9ffff' : TEAMS[p.owner].color;
        const heights = ground(client, post);
        const key = color + heights.join(',');
        const existing = visible.get(post);
        if (existing?.key === key) continue;
        existing?.mesh.dispose();
        visible.delete(post);
        const mesh = stripe(client, post, heights, color);
        if (mesh) visible.set(post, { key, mesh });
      }
      for (const [post, { mesh }] of visible) {
        if (!keep.has(post)) {
          mesh.dispose();
          visible.delete(post);
        }
      }
    },
    dispose() {
      for (const { mesh } of visible.values()) mesh.dispose();
      visible.clear();
    },
  };
}
