import * as THREE from 'three';
import { SceneService } from '../../src/platform/client/api/scene';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import type { MeshData } from '@platform/client';
import { check } from './_harness';

/** The buffers supplied by a worker reach the GPU intact and can leave before the game does. */
export default function sceneMesh() {
  const life = new AbortController();
  const scene = new THREE.Scene();
  const graphics = new EntityGraphics({} as SharedUniforms);
  const api = new SceneService(scene, graphics, new Map(), { locate: () => false }, life.signal);
  const data: MeshData = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
    indices: new Uint16Array([0, 1, 2]),
    width: 1, height: 1, pixels: new Uint8Array([56, 127, 190, 255]),
  };
  let count = 0;
  const create = (smooth: boolean) => {
    const made = api.mesh({ ...data, smooth });
    const mesh = made.node as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
    const map = mesh.material.uniforms.uAtlas.value as THREE.DataTexture;
    check(mesh.geometry.attributes.position.array === data.positions && mesh.geometry.index!.array === data.indices, 'keeps the original indexed geometry');
    check(map.image.data === data.pixels && map.colorSpace === THREE.SRGBColorSpace && !map.flipY, 'first texel at top left');
    check(map.magFilter === (smooth ? THREE.LinearFilter : THREE.NearestFilter) && map.generateMipmaps, 'filter and mipmaps');
    for (const resource of [mesh.geometry, mesh.material, mesh.customDepthMaterial!, map]) resource.addEventListener('dispose', () => count++);
    return made;
  };
  const a = create(false), b = create(true);
  api.add(a.node);
  const parent = api.node();
  api.add(parent);
  parent.add(b.node);
  a.dispose();
  a.dispose();
  check(!a.node.parent && count === 4 && parent.children.length === 1, 'retiring one mesh disposes only its resources');
  life.abort();
  b.dispose();
  check(!parent.children.length && Number(count) === 8, 'game switch releases remaining meshes');
  for (const patch of [{ normals: new Float32Array() }, { uvs: data.normals }, { width: 2 }, { indices: new Uint16Array([1, 2, 3]) }]) {
    let rejected = false;
    try { api.mesh({ ...data, ...patch }); } catch { rejected = true; }
    check(rejected, 'rejects incomplete geometry or texture');
  }
  graphics.dispose();
  console.log('  scene.mesh keeps indexed data, filters correctly and frees attached and detached resources');
}
