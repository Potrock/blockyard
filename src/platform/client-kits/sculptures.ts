import type { MicroModel } from '@platform/art';
import type { Client, ClientKit, Node, SceneMesh } from '@platform/client';

export interface Sculpture {
  /** Copies of the same design share a name within this kit. */
  name: string;
  make(): MicroModel;
  /** Optional smaller design beyond detail metres. */
  distant?(): MicroModel;
  detail?: number;
  /** Distance to stop drawing, in metres. Fog also limits visibility. */
  range?: number;
  shadow?: boolean;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  scale?: number;
  /** Offset of the centre above the base, for distance checks. */
  center?: number;
  motion?: 'bob' | 'turn' | ((client: Client, node: Node, placement: Sculpture) => void);
}

interface Design {
  make(): MicroModel;
  shadow: boolean;
  priority: number;
  loading?: boolean;
  failed?: boolean;
  mesh?: SceneMesh;
  used: number;
}

interface Placement {
  at: Sculpture;
  near: Design;
  far?: Design;
  current?: Design;
  copy?: SceneMesh;
}

function group(parts: readonly Sculpture[]) {
  const designs = new Map<string, Design>();
  function register(key: string, make: Design['make'], shadow: boolean) {
    let design = designs.get(key);
    if (!design) {
      design = { make, shadow, priority: Infinity, used: 0 };
      designs.set(key, design);
    } else if (shadow) design.shadow = true;
    return design;
  }
  const places: Placement[] = parts.map((at) => ({
    at,
    near: register('near/' + at.name, at.make, at.shadow !== false),
    far: at.distant ? register('far/' + at.name, at.distant, false) : undefined,
  }));
  return { designs: [...designs.values()], places, waiting: 0, clock: 0 };
}

/** Stream non-colliding scenery around the camera. The nearest missing designs
 * get the worker first. Keep the old silhouette while its replacement builds. */
export function sculptures(name: string, parts: readonly Sculpture[]): ClientKit {
  let active: ReturnType<typeof group> | undefined;
  async function load(client: Client, state: NonNullable<typeof active>, design: Design) {
    design.loading = true;
    state.waiting++;
    try {
      const mesh = await client.scene.sculpt(design.make(), { castShadow: design.shadow });
      if (state !== active) return mesh?.dispose();
      if (!mesh) design.failed = true;
      else design.mesh = mesh;
    } catch (error) {
      design.failed = true;
      if (state === active) console.warn(name + ' scenery', error);
    } finally {
      design.loading = false;
      state.waiting--;
    }
  }
  return {
    name: name + '.view',
    setup() {
      active = group(parts);
    },
    late(client, dt) {
      if (!active) return;
      const state = active;
      state.clock += dt;
      const eye = client.camera.position,
        detail = client.camera.detailScale,
        fog = client.camera.fogEnd + 9;
      for (const design of state.designs) design.priority = Infinity;
      for (const slot of state.places) {
        const { at, near, far } = slot;
        const x = at.x - eye.x,
          y = at.y + (at.center ?? 0) - eye.y,
          z = at.z - eye.z;
        const d = Math.sqrt(x * x + y * y + z * z);
        if (d > Math.min(at.range ?? Infinity, fog)) {
          if (slot.copy) {
            slot.copy.dispose();
            slot.copy = slot.current = undefined;
          }
          continue;
        }
        // The extra five metres on the way out prevent churn around the threshold.
        const coarse = far && d > ((at.detail ?? 40) + (slot.current === near ? 5 : 0)) * detail;
        let design = coarse ? far : near;
        if (!design.mesh) {
          if (!design.failed) design.priority = Math.min(design.priority, d + (slot.copy ? 24 : 0));
          const alternate = design === near ? far : near;
          if (!alternate?.mesh) {
            if (design.failed && alternate && !alternate.failed) alternate.priority = Math.min(alternate.priority, d);
            continue;
          }
          design = alternate;
        }
        design.used = state.clock;
        if (!slot.copy || slot.current !== design) {
          slot.copy?.dispose();
          const copy = (slot.copy = design.mesh!.instance());
          slot.current = design;
          const node = copy.node;
          node.name = name + '/' + at.name;
          node.position.set(at.x, at.y, at.z);
          node.rotation.order = 'YXZ';
          node.rotation.y = at.yaw ?? 0;
          node.scale.setScalar(at.scale ?? 1);
          client.scene.add(node);
        }
        const node = slot.copy.node,
          t = client.time;
        if (at.motion === 'turn') node.rotation.z = -0.38 * t;
        else if (at.motion === 'bob') {
          node.position.y = at.y + 0.45 * Math.sin(t * 0.47 + at.x * 0.49);
          node.rotation.z = 0.041 * Math.sin(t * 0.61 + at.z);
        } else at.motion?.(client, node, at);
      }
      // Retain nearby buffers only briefly on the way back. Never fill the
      // shared worker queue with designs for an old camera or a closed room.
      for (const design of state.designs) {
        if (design.mesh && state.clock - design.used > 25) {
          design.mesh.dispose();
          design.mesh = undefined;
        }
      }
      while (state.waiting < 2) {
        let next: Design | undefined;
        for (const design of state.designs) {
          if (!design.loading && design.priority < (next?.priority ?? Infinity)) next = design;
        }
        if (!next) break;
        next.priority = Infinity;
        void load(client, state, next);
      }
    },
    dispose() {
      if (!active) return;
      for (const p of active.places) p.copy?.dispose();
      for (const d of active.designs) d.mesh?.dispose();
      active = undefined;
    },
  };
}
