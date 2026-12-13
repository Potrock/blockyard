import * as THREE from 'three';
import type { ClientScene, MeshData, Node, SceneMesh } from '../../api/client/core';
import { BLACK } from '../gltf';
import type { PropView } from '../props';
import type { ItemDefinition, Vec3 } from '../../api/types';
import type { EntityGraphics } from '../../render/entities';
import { bladeOn } from '../../render/blade';

/** `client.scene`: things this screen puts in the world itself (in the figures' scene, lit and shadowed as they are). */
export class SceneService implements ClientScene {
  /** One material per item texture. */
  private materials = new Map<THREE.Texture, THREE.RawShaderMaterial>();
  private generated = new Set<SceneMesh>();

  constructor(
    private scene: THREE.Scene,
    private graphics: EntityGraphics,
    private items: Map<string, ItemDefinition>,
    private props: Pick<PropView, 'locate'> & Partial<Pick<PropView, 'skin'>>,
    signal?: AbortSignal,
  ) {
    signal?.addEventListener('abort', () => {
      for (const mesh of this.generated) mesh.dispose();
      for (const m of this.materials.values()) m.dispose();
      this.materials.clear();
    }, { once: true });
  }

  propPoint(id: number, offset?: Vec3, out = new THREE.Vector3()) {
    return this.props.locate(id, offset, out) ? out : null;
  }

  node(): Node {
    return new THREE.Group();
  }

  add(node: Node) {
    this.scene.add(node as THREE.Object3D);
  }

  remove(node: Node) {
    this.scene.remove(node as THREE.Object3D);
  }

  mesh(data: MeshData): SceneMesh {
    const { positions, normals, uvs, indices, pixels, width, height, smooth } = data;
    const n = positions.length / 3;
    if (!Number.isInteger(n) || n < 3 || normals.length !== positions.length || uvs.length !== n * 2)
      throw new Error('scene.mesh needs a position, normal and UV for each vertex');
    if (!indices.length || indices.length % 3) throw new Error('scene.mesh needs triangles');
    for (let i = 0; i < indices.length; i++) {
      if (indices[i] >= n) throw new Error('scene.mesh index outside vertex buffer');
    }
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || pixels.length !== width * height * 4)
      throw new Error('scene.mesh needs an RGBA texture matching its dimensions');
    if (data.emissive && data.emissive.length !== width * height)
      throw new Error('scene.mesh needs one emissive byte per pixel');
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
    texture.minFilter = smooth ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    const glow = data.emissive && new THREE.DataTexture(data.emissive, width, height, THREE.RedFormat);
    if (glow) {
      glow.magFilter = texture.magFilter;
      glow.minFilter = texture.minFilter;
      glow.generateMipmaps = true;
      glow.needsUpdate = true;
    }
    const material = this.graphics.materialFor(texture, glow ?? BLACK);
    const shadow = data.castShadow === false ? undefined : this.graphics.gltf.makeShadow(texture);
    let copies = 0;
    const place = (mat: THREE.RawShaderMaterial) => {
      const node = new THREE.Mesh(geometry, mat);
      node.customDepthMaterial = shadow;
      return node;
    };
    const instance = (): SceneMesh => {
      const node = place(material);
      let unregister: (() => void) | undefined;
      const mesh: SceneMesh = {
        node,
        instance: () => {
          if (!this.generated.has(mesh)) throw Error('Cannot copy a disposed mesh');
          return instance();
        },
        asProp: (skin) => {
          if (!this.generated.has(mesh)) throw Error('Cannot register a disposed mesh');
          unregister?.();
          unregister = this.props.skin?.(skin, () => place(this.graphics.materialFor(texture, glow ?? BLACK)));
        },
        dispose: () => {
          if (!this.generated.delete(mesh)) return;
          unregister?.();
          node.removeFromParent();
          if (--copies) return;
          geometry.dispose();
          texture.dispose();
          glow?.dispose();
          material.dispose();
          shadow?.dispose();
        },
      };
      this.generated.add(mesh);
      ++copies;
      return mesh;
    };
    return instance();
  }

  item(id: string): { node: Node; center: { x: number; y: number; z: number }; form: 'model' | 'sprite' } | null {
    const def = this.items.get(id);
    if (!def) return null;
    const look = this.graphics.itemLook(def);
    if (!look) return null;
    let m = this.materials.get(look.albedo);
    if (!m) {
      m = this.graphics.materialFor(look.albedo, look.emissive, look.surface);
      this.materials.set(look.albedo, m);
    }
    const mesh = new THREE.Mesh(look.geometry, m);
    mesh.customDepthMaterial = this.graphics.gltf.shadow(look.albedo);
    // (Its blade goes with it: when the node's taken out of the scene, the blade's drawn no more.)
    bladeOn(mesh, def.hold?.blade, look.points);
    look.geometry.computeBoundingSphere();
    const c = look.geometry.boundingSphere!.center;
    return { node: mesh, center: { x: c.x, y: c.y, z: c.z }, form: look.model ? 'model' : 'sprite' };
  }
}
