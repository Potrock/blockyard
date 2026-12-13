import * as THREE from 'three';
import { MicroModel } from '@platform/art';
import { deepStrictEqual } from 'node:assert';
import { SceneService } from '../../src/platform/client/api/scene';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import type { MeshData } from '@platform/client';
import type { ItemDefinition } from '@platform';
import { check } from './_harness';

/** The buffers supplied by a worker reach the GPU intact and can leave before the game does. */
export default async function sceneMesh() {
  const life = new AbortController();
  const scene = new THREE.Scene();
  const graphics = new EntityGraphics({} as SharedUniforms);
  const items = new Map<string, ItemDefinition>(['basket', 'net', 'court'].map(name =>
    [name, {kind:'decoration', name, icon: {gltf:name + '.glb'}}]));
  const api = new SceneService(scene, graphics, items, { locate: () => false }, life.signal);
  const requests: string[] = [];
  const original = graphics.gltf.item;
  const ready = new Set<string>();
  const card = new THREE.PlaneGeometry();
  const albedo = new THREE.DataTexture();
  graphics.gltf.item = model => {
    const url = model.gltf!.url;
    requests.push(url);
    return ready.has(url) ? { geometry:card, albedo, emissive:albedo, points:{} } : null;
  };
  check(!api.itemsReady('basket', 'missing', 'net', 'court'), 'incomplete sets stay hidden');
  deepStrictEqual(requests, ['basket.glb','net.glb','court.glb'], 'start every model even when the first is pending');
  ready.add('basket.glb');
  check(!api.itemsReady('basket','net'), 'wait for the final component');
  ready.add('net.glb');
  check(api.itemsReady('basket','net') && !card.boundingSphere && !scene.children.length,
    'readiness needs no new scene nodes or bounds');
  graphics.gltf.item = original;
  card.dispose();
  albedo.dispose();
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
  const micro = new MicroModel(16);
  micro.box(-.72, -.35, 1, 1.25, 1.5, .85, 0xe74b20, .8);
  micro.line(1.03,.6,0,-2,.73,1,.125,0x134b2d);
  const copy=micro.snapshot();
  deepStrictEqual(MicroModel.restore(copy).mesh(),micro.mesh());
  const pending=api.sculpt(micro,{castShadow:false});
  micro.box(4,1,2,1,1,1,0x7f4246);
  const sculpted=await pending;
  check(sculpted && !(sculpted.node as THREE.Mesh).customDepthMaterial, 'background mesh with no shadow');
  deepStrictEqual((sculpted.node as THREE.Mesh).geometry.attributes.position.array,MicroModel.restore(copy).mesh().positions);
  const inst=sculpted.instance();
  api.add(inst.node);
  sculpted.dispose();
  check(scene.children.includes(inst.node as THREE.Object3D),'instances survive disposal of their first copy');
  const skip=api.sculpt(micro);
  life.abort();
  check(!api.itemsReady('basket'), 'aborted scenes cannot start file requests');
  check(!await skip && !await api.sculpt(micro) && !(inst.node as THREE.Mesh).parent, 'leaving cancels queued work and detaches remaining copies');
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
