import * as THREE from 'three';
import type { Content } from '../content';
import type { EntityGraphics } from '../render/entities';
import type { ItemMesh } from './gltf';
import { PickupGlow } from './pickup-glow';
import type { MeshBatches } from './api/mesh-batches';
import type { PickupFrame } from '../sim/items';
import { pickupScale, pickupBob, pickupYaw } from '../render/pickup-pose';

interface Shown {
  group: THREE.Object3D;
  offset?: THREE.Vector3;
  item: string;
  dispose: () => void;
}

export interface PickupViewParts {
  graphics: EntityGraphics;
  scene: THREE.Scene;
  batches: MeshBatches;
  fxScene: THREE.Scene;
  content: Content;
  /** A small lit cube of a block, placed in the scene (items that look like blocks). */
  blockModel(block: string, size: number): { object: THREE.Object3D; remove(): void };
}

/** Draws the simulation's pickups: spinning, bobbing items with a glow on the ground (and a beam if asked). */
export class PickupView {
  private shown = new Map<number, Shown>();
  private materials = new Map<THREE.Texture | THREE.BufferGeometry, THREE.RawShaderMaterial>();
  private readonly glow: PickupGlow;
  private time = 0;

  constructor(private p: PickupViewParts) {
    this.glow = new PickupGlow(p.fxScene);
  }

  private materialFor({ albedo, emissive, surface, geometry }: ItemMesh): THREE.RawShaderMaterial {
    const painted = geometry.hasAttribute('color');
    const key = painted ? geometry : albedo;
    let m = this.materials.get(key);
    if (!m) {
      m = this.p.graphics.materialFor(albedo, emissive, surface, painted);
      this.materials.set(key, m);
    }
    return m;
  }

  private make(f: PickupFrame): Shown | null {
    const def = this.p.content.items.get(f.item);
    if (!def) return null;
    let group: THREE.Object3D;
    let offset: THREE.Vector3 | undefined;
    let dispose: () => void;
    const icon = def.icon;
    if (typeof icon === 'object' && 'block' in icon) {
      // Items that look like a block drop as little cubes of it.
      const cube = this.p.blockModel(icon.block, 0.3);
      group = cube.object;
      dispose = cube.remove;
    } else {
      // Its model or its sprite, as in the hand (a model whose file is still coming: later).
      const look = this.p.graphics.itemLook(def);
      if (!look) return null;
      const mesh = new THREE.Mesh(look.geometry, this.materialFor(look));
      mesh.customDepthMaterial = this.p.graphics.gltf.shadow(look.albedo);
      if (look.model) {
        // Stand lengthwise models up. Painted objects are already upright.
        if (!look.geometry.boundingSphere) look.geometry.computeBoundingSphere();
        const r = look.geometry.boundingSphere!;
        mesh.scale.setScalar(pickupScale(r.radius));
        if (!look.model.painted && def.hold?.carry !== 'support') mesh.rotation.x = -Math.PI / 2;
        offset = r.center.clone().multiplyScalar(-mesh.scale.x);
      } else mesh.scale.setScalar(0.62);
      // Yaw is world-relative. Rotate the pivot after the local orientation
      // so off-centre models stay in place without a second scene node.
      mesh.rotation.order = 'YXZ';
      group = mesh;
      this.p.scene.add(mesh);
      this.p.batches.add(mesh);
      dispose = () => {
        this.p.batches.remove(mesh);
        mesh.removeFromParent();
      };
    }
    return { group, offset, dispose, item: f.item };
  }

  sync(frames: PickupFrame[], dt: number) {
    this.time += dt;
    const seen = new Set<number>();
    for (const f of frames) {
      seen.add(f.id);
      let v = this.shown.get(f.id);
      if (v && v.item !== f.item) {
        v.dispose();
        this.shown.delete(f.id);
        v = undefined;
      }
      if (!v) {
        const made = this.make(f);
        if (!made) continue;
        v = made;
        this.shown.set(f.id, v);
      }
      const bob = f.settled ? pickupBob(this.time, f.id) : 0;
      v.group.rotation.y = pickupYaw(this.time, f.id);
      const point = v.group.position;
      point.set(f.x, f.y + bob, f.z);
      if (v.offset) {
        point.copy(v.offset).applyQuaternion(v.group.quaternion);
        point.x += f.x;
        point.y += f.y + bob;
        point.z += f.z;
      }
      this.glow.add(f);
    }
    this.glow.finish(this.time);
    for (const [id, v] of this.shown) {
      if (seen.has(id)) continue;
      v.dispose();
      this.shown.delete(id);
    }
  }

  clear() {
    for (const v of this.shown.values()) v.dispose();
    this.shown.clear();
    this.glow.clear();
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
  }
}
