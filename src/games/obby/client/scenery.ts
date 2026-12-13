import type { ClientKit, MeshData, SceneMesh } from '@platform/client';
import { exhibits } from './exhibits';

/** Load nearby designs first, including in the rotating title view. Keep the current
 * silhouette until its replacement is ready and draw each sculpture in a single call. */
export function scenery(): ClientKit {
  const pieces = exhibits().map((design) => ({ design, mesh: undefined as SceneMesh | undefined, key: '' }));
  const cache = new Map<string, MeshData>();
  const queue: { key: string; index: number; far: boolean; distance: number }[] = [];
  let worker: Worker | undefined, pending: string | undefined;
  let angle = 0;
  function stop() {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    worker = undefined;
    pending = undefined;
    queue.length = 0;
  }
  // The launcher may render at 10 Hz. Let the worker build several pieces between
  // frames, but replace its waiting list as soon as the camera moves. The synchronous
  // fallback only builds one design per frame to avoid a long stall.
  function buildNext() {
    if (pending) return;
    while (queue.length) {
      const { key, index, far } = queue.pop()!;
      if (cache.has(key)) continue;
      if (worker) {
        pending = key;
        worker.postMessage({ index, far });
      } else {
        const design = pieces[index].design;
        cache.set(key, (far ? design.distant! : design.make)().mesh());
      }
      break;
    }
  }
  return {
    name: 'obby.scenery',
    setup() {
      try {
        worker = new Worker(new URL('./scenery-worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<MeshData>) => {
          cache.set(pending!, e.data);
          pending = undefined;
          buildNext();
        };
        worker.onerror = worker.onmessageerror = stop;
      } catch {
        stop();
      }
    },
    // Camera takeovers are applied after frame(). Measure from the final view so a
    // fly-over or replay draws the islands around the viewer even far from the runner.
    late(client, dt) {
      const eye = client.camera.position;
      angle += dt * 0.16;
      queue.length = 0;
      for (let i = 0; i < pieces.length; i++) {
        const item = pieces[i],
          a = item.design;
        const distance = Math.hypot(a.x - eye.x, a.y + (a.focus ?? 0) - eye.y, a.z - eye.z);
        const range = Math.min(a.range ?? Infinity, client.camera.fogEnd + 8);
        if (distance > range) {
          if (item.mesh) item.mesh.node.visible = false;
          continue;
        }
        // Separate in/out distances prevent repeated swaps near the detail threshold.
        const far = !!a.distant && distance > (item.key.endsWith('/far') ? 43 : 51);
        const key = a.name + (far ? '/far' : '');
        if (item.key !== key) {
          const data = cache.get(key);
          if (data) {
            item.mesh?.dispose();
            item.mesh = client.scene.mesh({ ...data, castShadow: !far && a.castShadow !== false });
            const node = item.mesh.node;
            node.name = 'regatta/' + key;
            node.position.set(a.x, a.y, a.z);
            node.rotation.y = a.yaw ?? 0;
            node.scale.setScalar(a.scale ?? 1);
            client.scene.add(node);
            item.key = key;
          } else if (key !== pending) queue.push({ key, index: i, far, distance });
        }
        if (item.mesh) {
          item.mesh.node.visible = true;
          if (a.rotor) item.mesh.node.rotation.z = angle;
        }
      }
      if (queue.length) {
        queue.sort((a, b) => b.distance - a.distance || b.index - a.index);
        buildNext();
      }
    },
    dispose() {
      stop();
      for (const item of pieces) {
        item.mesh?.dispose();
        item.mesh = undefined;
        item.key = '';
      }
      cache.clear();
      angle = 0;
    },
  };
}
