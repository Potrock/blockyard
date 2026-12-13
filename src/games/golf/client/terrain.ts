import type { Client, ClientKit, MeshData, SceneMesh } from '@platform/client';
import { course, Surf } from '../course';
import { BASE, CHUNK } from '../scale';
import type { GolfState } from './state';
import { chunkMesh, flagMesh } from './terrain-mesh';

type Chunk = (typeof course.chunks)[number] & { distance: number; pending: boolean; mesh?: SceneMesh };
type Builder = { worker: Worker; job?: Chunk };

// The corner nearest the camera can show even with the centre behind the fog.
// Start work a little early and keep a second margin for reversing direction.
const RADIUS = CHUNK * Math.SQRT1_2;
const STEP = 6;
const AHEAD = CHUNK * .42;
const RETAIN = CHUNK * .95;

/** The server has only the footing. Stream the smooth course around this screen's camera. */
export function terrainKit(st: GolfState): ClientKit {
  const chunks: Chunk[] = course.chunks.map((c) => ({ ...c, distance: Infinity, pending: false }));
  const builders: Builder[] = [];
  const flags: SceneMesh[] = [];
  const todo: Chunk[] = [];
  let scannedX = Infinity;
  let scannedZ = Infinity;
  let range = 0;

  const scan = (x: number, z: number, fog: number) => {
    if (fog === range && (x - scannedX) ** 2 + (z - scannedZ) ** 2 < STEP * STEP) return;
    scannedX = x;
    scannedZ = z;
    range = fog;
    todo.length = 0;
    for (const chunk of chunks) {
      const d = Math.hypot(chunk.x0 + CHUNK / 2 - x, chunk.z0 + CHUNK / 2 - z) - RADIUS;
      chunk.distance = d;
      if (chunk.mesh) {
        if (d > fog + RETAIN) {
          chunk.mesh.dispose();
          chunk.mesh = undefined;
        } else chunk.mesh.node.visible = d <= fog + STEP;
      } else if (!chunk.pending && d < fog + AHEAD) todo.push(chunk);
    }
    // Pop from the near end. Avoid sorting or scanning the course again until the camera moves.
    todo.sort((a, b) => b.distance - a.distance);
  };

  const show = (c: Client, chunk: Chunk, data: MeshData) => {
    chunk.pending = false;
    if (chunk.distance > range + RETAIN) return;
    const mesh = c.scene.mesh(data);
    mesh.node.name = chunk.id;
    mesh.node.position.set(chunk.x0, BASE, chunk.z0);
    mesh.node.visible = chunk.distance <= range + STEP;
    c.scene.add(mesh.node);
    chunk.mesh = mesh;
  };

  return {
    name: 'golf.terrain',
    setup(c) {
      for (const [i, hole] of course.holes.entries()) {
        const flag = c.scene.mesh(flagMesh(i));
        const pin = hole.green.pin;
        flag.node.position.set(pin.x, BASE, pin.z);
        c.scene.add(flag.node);
        flags.push(flag);
      }
      // These share the CPU with the engine's terrain workers. Only one pending tile per worker
      // so a flyover, a teleport or a hole change can reprioritise the next job immediately.
      const count = (globalThis.navigator?.hardwareConcurrency ?? 2) <= 4 ? 1 : 2;
      for (let i = 0; i < count; i++) {
        try {
          const worker = new Worker(new URL('./terrain-worker.ts', import.meta.url), { type: 'module' });
          const builder: Builder = { worker };
          worker.onmessage = (e: MessageEvent<MeshData>) => {
            if (builder.job) show(c, builder.job, e.data);
            builder.job = undefined;
          };
          worker.onerror = worker.onmessageerror = () => {
            if (builder.job) builder.job.pending = false;
            builder.job = undefined;
            worker.terminate();
            const index = builders.indexOf(builder);
            if (index >= 0) builders.splice(index, 1);
            scannedX = Infinity;
          };
          builders.push(builder);
        } catch {
          break;
        }
      }
    },
    // The flyover, ball flight and swing take control during frame().
    // Stream from the final eye after the engine applies that pose.
    late(c) {
      const { x, z } = c.camera.position;
      scan(x, z, c.camera.fogEnd);
      const r = st.round;
      for (const [i, flag] of flags.entries()) {
        const putt = r?.hole === i && r.lie === Surf.Green && r.mode !== 'holed' && r.mode !== 'done';
        const p = flag.node.position;
        flag.node.visible = !putt && (x - p.x) ** 2 + (z - p.z) ** 2 <= (range + 2) ** 2;
      }
      if (!todo.length) return;
      const lean = c.camera.detailScale < 0.7;
      if (!builders.length) {
        const chunk = todo.pop()!;
        show(c, chunk, chunkMesh(chunk.x0, chunk.z0, chunk.shaped, lean));
        return;
      }
      for (const builder of builders) {
        if (builder.job || !todo.length) continue;
        const chunk = todo.pop()!;
        chunk.pending = true;
        builder.job = chunk;
        const { x0, z0, shaped } = chunk;
        builder.worker.postMessage({ x0, z0, shaped, lean });
      }
    },
    dispose() {
      for (const { worker } of builders) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        worker.terminate();
      }
      for (const chunk of chunks) {
        chunk.mesh?.dispose();
        chunk.mesh = undefined;
        chunk.pending = false;
      }
      for (const flag of flags) flag.dispose();
      builders.length = todo.length = flags.length = 0;
      scannedX = Infinity;
    },
  };
}
