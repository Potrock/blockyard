import * as THREE from 'three';
import { vertices, vertexLayout } from '../../src/platform/render/gpu/geometry';
import { fields, drawLayout, source, words, viewLayout } from '../../src/platform/render/gpu/layout';
import { nextLevel } from '../../src/platform/render/gpu/mips';
import { byName, identify, programs } from '../../src/platform/render/gpu/programs';
import { check } from './_harness';

/** Pure CPU contracts shared by the GPU uploader and generated WGSL. Use
 * npm run test:gpu to also run the browser's actual shader compiler. */
export default function gpu() {
  const rgba = Uint8Array.from([
    0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0, 255, 255, 255, 255, 0, 240, 120, 220, 0, 240, 120, 220, 0, 240, 120, 220, 0, 240, 120, 220,
  ]);
  const srgb = nextLevel(rgba, 2, 2, 2, true);
  check(srgb[0] === 188 && srgb[3] === 128, 'linear light for albedo, arithmetic mean for alpha');
  check(srgb.slice(4).join() === '0,240,120,220', 'a neighbouring texture layer never bleeds into a mip');
  check(nextLevel(rgba, 2, 2, 2, false)[1] === 128, 'no nonlinear encoding for material channels');

  const packed = new THREE.BufferAttribute(new Uint32Array([0xfffffff1, 0x80000007]), 2);
  check(vertices(packed, 'uint32x2') === packed.array, 'chunk bits stay intact without copying');
  const mixed = new THREE.InterleavedBuffer(new Uint16Array([17, 2, 4, 5, 9, 99, 7, 1, 3, 5]), 5);
  const joints = new THREE.InterleavedBufferAttribute(mixed, 4, 1);
  check(vertices(joints, 'uint32x4').join() === '2,4,5,9,7,1,3,5', 'glTF interleaved joint indices');
  const colors = new THREE.BufferAttribute(new Uint8Array([0, 255, 153]), 3, true);
  const c = vertices(colors, 'float32x3');
  check(c[0] === 0 && c[1] === 1 && Math.abs(c[2] - 0.6) < 1e-6, 'normalized vertex colours');

  const skin = new THREE.BufferGeometry();
  const bytes = new THREE.BufferAttribute(new Uint8Array([255, 0, 0, 0]), 4, true);
  skin.setAttribute('skinWeight', bytes);
  skin.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(4), 4));
  check(vertices(bytes, 'unorm8x4') === bytes.array, 'byte skin weights stay packed');
  const mat = new THREE.RawShaderMaterial({ name: 'entity', defines: { SKINNED: 1, VERTEX_COLOR: 1 } });
  const packedName = identify(mat, skin, false);
  check(packedName === 'entityByteSkinColor' && byName.has(packedName), 'painted platform character');
  mat.name = 'entityShadow';
  check(identify(mat, skin, false) === 'entityShadowByteSkin', 'painted character casts a depth-only shadow');
  skin.setAttribute('skinIndex', joints);
  check(identify(mat, skin, false) === 'entityShadowSkin', 'wide joints select the full-width skin shader');

  const test = fields({ a: 'vec3f', b: 'mat3x3f', c: 'f32' });
  check(test.list.map((f) => f.offset).join() === '0,4,16', 'mat3 columns occupy four words each');
  check(
    viewLayout.list.every((f) => f.offset % 4 === 0 && f.offset < words),
    'aligned view uniform fields',
  );
  check(byName.size === programs.length, 'unique shader names');
  for (const p of programs) {
    const layout = drawLayout(p);
    const code = source(p, layout);
    check(
      layout.list.every((f) => f.offset % 4 === 0 && f.offset < words),
      p.name + ' draw layout',
    );
    check(/@vertex\s+fn vs\(/.test(code) && /@fragment\s+fn fs\(/.test(code), p.name + ' has both entry points');
    const declared = new Set(layout.list.map((f) => f.name));
    for (const match of code.matchAll(/\bobj\.(\w+)/g)) check(declared.has(match[1]), p.name + ' missing ' + match[1]);
    const buffers = vertexLayout(p.attributes ?? {}, p.particles);
    check(buffers.length <= 8 && buffers.every((b) => b.arrayStride % 4 === 0), p.name + ' portable vertex layout');
  }
  console.log(`  ${programs.length} shader layouts, sRGB mips, terrain packing, imported and compact character skins`);
}
