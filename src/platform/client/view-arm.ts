import * as THREE from 'three';
import type { ViewArm } from '../api/client/view';
import { setSurface, type HumanoidArm, type ItemMesh } from './gltf';

/** The same albedo, glow and physical surface for a game prop and a Studio preview. */
export function viewMesh(part: ItemMesh, mat: THREE.RawShaderMaterial) {
  if (part.geometry.hasAttribute('color')) mat.defines.VERTEX_COLOR = 1;
  mat.uniforms.uAtlas.value = part.albedo;
  mat.uniforms.uEmissive.value = part.emissive;
  setSurface(mat.uniforms, part.surface);
  const mesh = new THREE.Mesh(part.geometry, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** A view arm owns its materials and borrows the posed geometry from its model. */
export function viewArm(a: HumanoidArm, left: boolean, material: (fingers: boolean) => THREE.RawShaderMaterial): ViewArm {
  const group = (parts: ItemMesh[]) => {
    const g = new THREE.Group();
    for (const part of parts) {
      const mat = material(part.geometry.hasAttribute('fold'));
      g.add(viewMesh(part, mat));
    }
    return g;
  };
  const fist = group(a.fist);
  return {
    upper: group(a.upper), forearm: group(a.forearm), fist, elbow: a.elbow, wrist: a.wrist, grip: a.grip, gripQ: a.gripQ,
    freeHand: a.palm ? (active, pose) => {
      const mesh = fist.children[0] as THREE.Mesh;
      mesh.geometry = active ? (pose && a.poses ? a.poses.get(pose) : a.palm!) : a.fist[0].geometry;
      mesh.scale.x = active && left ? -1 : 1;
    } : undefined,
    relax(amount) {
      for (const mesh of fist.children) {
        const u = (mesh as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>).material.uniforms;
        if (u.uRelax) u.uRelax.value = THREE.MathUtils.clamp(amount, 0, 1);
      }
    },
  };
}
