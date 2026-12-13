import type { Client, ClientKit, SceneMesh, MeshData } from '@platform/client';
import { props, sceneryPlan, surface, type Task } from './designs';

interface Job extends Task {
  key: string;
  priority: number;
}

/** A single queue for the archipelago. The worker transfers finished geometry.
 * Trees, lamps and all copies of a particular boat share their GPU buffers. */
export function islands(): ClientKit {
  const plan = sceneryPlan();
  const placed = plan.map(() => ({ key: '', mesh: undefined as SceneMesh | undefined }));
  const cache = new Map<string, SceneMesh>();
  const jobs = new Map<string, Job>();
  let worker: Worker | undefined, busy: Job | undefined;
  function stop() {
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    worker = undefined;
    busy = undefined;
    jobs.clear();
  }
  function submit(key: string, index: number, priority: number, far = false) {
    if (cache.has(key) || busy?.key === key || (jobs.get(key)?.priority ?? Infinity) <= priority) return;
    jobs.set(key, { key, index, priority, far, skin: Object.hasOwn(props, key) ? key : undefined });
  }
  function use(client: Client, job: Job, data: MeshData) {
    const mesh = client.scene.mesh(data);
    if (job.skin) mesh.asProp('voyage/' + job.skin);
    cache.set(job.key, mesh);
  }
  // Reprioritise between jobs, including when the launcher is drawing at 10 Hz.
  // Without workers, do at most one build per displayed frame.
  function next(client: Client) {
    if (busy) return;
    let job: Job | undefined;
    for (const j of jobs.values()) if (!job || j.priority < job.priority) job = j;
    if (!job) return;
    jobs.delete(job.key);
    if (worker) {
      busy = job;
      worker.postMessage(job);
    } else use(client, job, surface(plan, job));
  }
  return {
    name: 'sunwake.islands',
    setup(client) {
      try {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent<MeshData>) => {
          use(client, busy!, event.data);
          busy = undefined;
          next(client);
        };
        worker.onerror = worker.onmessageerror = stop;
      } catch {
        stop();
      }
    },
    late(client) {
      const eye = client.camera.position;
      const t = client.time;
      // In narrow views the same tree fills more of the screen. Cap the
      // zoom adjustment so distant islands keep their simpler models.
      const focal = Math.min(1.55, Math.max(1, Math.tan((75 * Math.PI) / 360) / Math.tan((client.camera.fov * Math.PI) / 360)));
      jobs.clear();
      for (const skin in props) submit(skin, -1, skin === 'skiff/coral' ? 30 : 69);
      for (let i = 0; i < plan.length; i++) {
        const a = plan[i],
          slot = placed[i];
        const d = Math.hypot(a.x - eye.x, a.y + (a.center ?? 0) - eye.y, a.z - eye.z);
        if (d > Math.min(a.range ?? Infinity, client.camera.fogEnd + 7)) {
          if (slot.mesh) slot.mesh.node.visible = false;
          continue;
        }
        const coarse = a.name + '/far';
        const far = a.detail !== undefined && d > a.detail * focal + (slot.key === a.name ? 5 : 0);
        let key = far ? coarse : a.name;
        if (!cache.has(key)) {
          // A quick silhouette first, so neither a fast voyage nor a slow CPU
          // leaves large gaps in the skyline while the close version is built.
          if (!far && a.detail && !slot.mesh && !cache.has(coarse)) submit(coarse, i, d * 0.52, true);
          submit(key, i, far ? d * 0.52 : d + (a.detail ? 19 : 0), far);
          if (!slot.mesh) key = far ? a.name : coarse;
        }
        const nextMesh = cache.get(key);
        if (nextMesh && slot.key !== key) {
          slot.mesh?.dispose();
          slot.mesh = nextMesh.instance();
          slot.key = key;
          const node = slot.mesh.node;
          node.name = 'sunwake/' + key;
          node.position.set(a.x, a.y, a.z);
          node.rotation.y = a.yaw ?? 0;
          node.scale.setScalar(a.scale ?? 1);
          client.scene.add(node);
        }
        if (!slot.mesh) continue;
        const n = slot.mesh.node;
        n.visible = true;
        if (a.motion === 'sway') {
          n.rotation.z = 0.023 * Math.sin(1.22 * t + a.x * 0.31) + 0.008 * Math.sin(2.1 * t + a.z);
          n.rotation.x = 0.015 * Math.cos(0.82 * t + a.z);
        } else if (a.motion === 'bob') {
          n.position.y = a.y + 0.065 * Math.sin(1.5 * t + a.x);
          n.rotation.z = 0.026 * Math.sin(1.3 * t + a.x);
        } else if (a.motion === 'fall') n.position.y = a.y - ((t * 4.4) % 2);
      }
      next(client);
    },
    dispose() {
      stop();
      for (const p of placed) {
        p.mesh?.dispose();
        p.mesh = undefined;
        p.key = '';
      }
      for (const m of cache.values()) m.dispose();
      cache.clear();
    },
  };
}
