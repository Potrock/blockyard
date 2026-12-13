import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GltfLibrary } from '../../src/platform/client/gltf';
import { viewMesh } from '../../src/platform/client/view-arm';
import { ViewScene } from '../../src/platform/render/viewmodel';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { check } from './_harness';

export default function modelColors() {
  const scene = new THREE.Group();
  const map = new THREE.DataTexture(new Uint8Array([128, 200, 255, 255]), 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  const plain = new THREE.MeshStandardMaterial({ map });
  const tinted = new THREE.MeshStandardMaterial({ map, color: new THREE.Color(0.25, 0.5, 1) });
  const close = tinted.clone();
  close.color.r += 0.0001; // Same 8-bit colour, different authored linear factor.
  const solid = new THREE.MeshStandardMaterial({ color: tinted.color });
  function add(name: string, material: THREE.MeshStandardMaterial, channels = 0, skin = false) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    if (channels) geometry.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(channels * 3).fill(128), channels, true));
    const mesh = skin ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material);
    if (mesh instanceof THREE.SkinnedMesh) {
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(12), 4));
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
      const bone = new THREE.Bone();
      mesh.add(bone);
      mesh.bind(new THREE.Skeleton([bone]));
    }
    mesh.name = name;
    scene.add(mesh);
  }
  add('plain', plain);
  add('painted', plain, 3);
  add('tinted', tinted);
  add('both', tinted, 4);
  add('same', tinted.clone(), 3);
  add('close', close, 4);
  add('solid', solid, 3);
  add('skin', tinted, 3, true);

  const lib = new GltfLibrary({} as SharedUniforms);
  lib.adopt('paint.glb', { scene, animations: [] } as unknown as GLTF);
  const item = lib.item({ parts: [], gltf: { url: 'paint.glb' } })!;
  const color = item.geometry.getAttribute('color');
  check(color.count === 24 && color.itemSize === 3, 'one colour stream covers all merged primitives');
  for (let i = 0; i < color.count; ++i) {
    const expected = i < 3 || (i >= 6 && i < 9) ? 1 : 128 / 255;
    check(Math.abs(color.getX(i) - expected) < 1e-6 && color.getZ(i) === color.getX(i), 'neutral and normalized RGB/RGBA multipliers');
  }
  const view = new ViewScene(map, map);
  const painted = view.materialForItem(item.geometry);
  const unpainted = view.materialForItem((scene.children[0] as THREE.Mesh).geometry);
  check(painted.defines.VERTEX_COLOR && !unpainted.defines.VERTEX_COLOR, 'held items can switch to unpainted sprites');
  check(painted.uniforms === unpainted.uniforms, 'one set of view-layer bindings');
  const fitted = viewMesh(item, view.litMaterial(THREE.DoubleSide));
  check(fitted.material.defines.VERTEX_COLOR, 'Studio and player props use the same palette');
  fitted.material.dispose();
  const prop = lib.prop('paint.glb', {})!;
  const material = (name: string) => (prop.pivots.get(name) as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>).material;
  const normal = material('plain'), both = material('both');
  check(!Object.keys(normal.defines).length && !normal.uniforms.uBaseColorFactor, 'plain models use the original shader');
  check(material('painted').defines.VERTEX_COLOR && !material('painted').uniforms.uBaseColorFactor, 'vertex colours on a shared map');
  check(!material('tinted').defines.VERTEX_COLOR && material('tinted').defines.BASE_COLOR_FACTOR, 'mapped tint without vertex colours');
  check(both.defines.VERTEX_COLOR && both.defines.BASE_COLOR_FACTOR, 'both multipliers active together');
  check(both.uniforms.uBaseColorFactor.value.equals(tinted.color) && both.uniforms.uAtlas.value === map, 'linear factor, original texture');
  check(material('same') === both && material('close') !== both, 'reuse identical RGB factors without rounding');
  check(material('solid').defines.VERTEX_COLOR && !material('solid').uniforms.uBaseColorFactor, 'solid swatch takes colour only once');
  check(material('skin').defines.SKINNED && material('skin').defines.VERTEX_COLOR && material('skin').defines.BASE_COLOR_FACTOR, 'skin keeps both colours');
  check(normal.uniforms.uTint === both.uniforms.uTint && normal.uniforms.uOpacity === both.uniforms.uOpacity, 'figure flash and fade stay linked');
  prop.dispose();
  lib.dispose();
}
