import * as THREE from 'three';
import type { CosmeticModel } from '../api/types';
import { propMesh } from '../character/prop-mesh';

/** A cosmetic's look, built once: its voxels as one geometry, coloured from a small atlas. */
export interface CosmeticLook {
  geometry: THREE.BufferGeometry;
  albedo: THREE.Texture;
  /** Where it glows (its red channel: the albedo's colour, lit of itself). */
  emissive: THREE.Texture;
}

export function cosmeticLook(model: CosmeticModel, distant = false): CosmeticLook {
  const { position, normal, uv, index, atlas: A } = propMesh(model, distant);
  const n = A.quads.length;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(n * 4 < 65536 ? new Uint16Array(index) : index, 1));
  geometry.computeBoundingSphere();
  const texture = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, data.length === 4 ? 1 : A.width, data.length === 4 ? 1 : A.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    // (Crisp voxels up close; the mask is read texel for texel.)
    t.magFilter = THREE.NearestFilter;
    // The next quad in the packed atlas may belong to an unrelated panel.
    t.minFilter = srgb ? THREE.LinearFilter : THREE.NearestFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  return { geometry, albedo: texture(A.albedo, true), emissive: texture(A.glow, false) };
}
