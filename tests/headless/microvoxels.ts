import * as THREE from 'three';
import type { Client } from '@platform/client';
import { MicroModel } from '../../src/platform/art';
import { SceneService } from '../../src/platform/client/api/scene';
import { EntityGraphics } from '../../src/platform/render/entities';
import type { SharedUniforms } from '../../src/platform/render/pipeline';
import { course, key } from '../../src/games/obby/course';
import { exhibits } from '../../src/games/obby/client/exhibits';
import { scenery } from '../../src/games/obby/client/scenery';
import { check } from './_harness';

/** The client and the scenery worker compile exactly these same designs. */
function validate(name: string, model: MicroModel) {
  const { positions, normals, indices, uvs, pixels, width, height, emissive } = model.mesh();
  const n = positions.length / 3;
  check(n > 0 && n * 3 === normals.length && n * 2 === uvs.length, name + ' vertex attributes');
  check(
    positions.every((v) => Number.isInteger(v * model.resolution)),
    name + ' snapped vertices',
  );
  check(pixels.length === width * height * 4 && (!emissive || emissive.length === width * height), name + ' palette');
  check(
    uvs.every((v) => v > 0 && v < 1),
    name + ' palette coordinates',
  );
  // The index order must agree with the outward normal on all six sides, even in concave joints.
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    let area = 0;
    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3,
        v = (d + 2) % 3;
      area +=
        normals[a + d] *
        ((positions[b + u] - positions[a + u]) * (positions[c + v] - positions[a + v]) -
          (positions[c + u] - positions[a + u]) * (positions[b + v] - positions[a + v]));
    }
    check(area > 0, name + ' triangle winding or index');
  }
  return indices.length / 3;
}

/** With no browser worker, build the nearest design in one tick and display it in the next. */
function flyover() {
  const scene = new THREE.Scene();
  const graphics = new EntityGraphics({} as SharedUniforms);
  const api = new SceneService(scene, graphics, new Map(), { locate: () => false });
  const kit = scenery();
  // Approach the northernmost balloon from outside the course with no runner nearby.
  const balloon = exhibits()
    .filter((a) => a.name.startsWith('balloon '))
    .sort((a, b) => a.z - b.z)[0];
  const position = new THREE.Vector3(balloon.x, balloon.y + balloon.focus!, balloon.z - 56);
  const camera = { position, fogEnd: 62, detailScale:1 };
  const client = { camera, scene: api } as unknown as Client;
  const frame = () => kit.late!(client, 1 / 60);
  const find = (name: string) =>
    scene.getObjectByName('regatta/' + name) as THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial> | undefined;
  kit.setup!(client);
  frame();
  frame();
  const far = find(balloon.name + '/far');
  check(far?.visible && !far.customDepthMaterial, 'distant balloon skips shadows');
  position.z = balloon.z - 47;
  frame();
  check(far.visible && !find(balloon.name), 'keep distant mesh near the switch distance');
  position.z = balloon.z - 39;
  frame();
  check(far.visible, 'keep the silhouette until its replacement is ready');
  frame();
  const near = find(balloon.name);
  check(near?.visible && near.customDepthMaterial && !far.parent, 'swap to one shadowed near mesh');
  const glow = near.material.uniforms.uEmissiveMap.value as THREE.DataTexture;
  check(glow.format === THREE.RedFormat && glow.image.data?.some(Boolean), 'lamp uses the model glow map');
  let freed = 0;
  glow.addEventListener('dispose', () => freed++);
  camera.detailScale=.35;
  frame();
  check(!near.parent&&find(balloon.name+'/far')?.geometry===far.geometry,'same distant buffers on a lower-end device');
  camera.detailScale=1;
  frame();
  const back=find(balloon.name)!;
  check(back?.geometry===near.geometry&&back.material===near.material,'restore the near model without rebuilding or reuploading');
  position.z = balloon.z - 80;
  frame();
  check(!back.visible, 'hide scenery beyond the fog');
  kit.dispose!();
  check(!scene.children.length && freed === 1, 'leave the game without retaining meshes or glow maps');
  graphics.dispose();
}

export default function microvoxels() {
  // The internal seam and the completely buried core produce no geometry.
  const hull = new MicroModel();
  hull.box(-0.5, 0, 0, 1, 1, 1, 0x123456);
  hull.box(0.5, 0, 0, 1, 1, 1, 0x123456);
  hull.box(0, 0.25, 0, 0.5, 0.5, 0.5, 0xff0000);
  check(validate('merged hull', hull) === 12, 'two adjacent boxes merge into a single closed cuboid');
  hull.box(0, 1, 0, 1 / 32, 1 / 32, 1 / 32, 0xffdc93, 0.5);
  check(hull.mesh().emissive?.includes(128), 'a single lit voxel survives meshing');
  check(validate('raised rivet', hull) === 28, 'no hidden faces under the rivet');

  const seen = new Set<string>();
  for (const asset of exhibits()) {
    if (seen.has(asset.name)) continue;
    const triangles = validate(asset.name, asset.make());
    if (asset.distant)
      check(validate(asset.name + ' distant', asset.distant()) < triangles, asset.name + ' reduces distant detail');
    seen.add(asset.name);
  }
  // Every piece of trim sits on a real, permanent platform. A timed block is never
  // backed by a fixed client sculpture that would remain after the server clears it.
  const trimmed = new Set<string>();
  for (const p of course.landings) {
    for (let x = p.x - p.width / 2; x < p.x + p.width / 2; x++)
      for (let z = p.z - p.depth / 2; z < p.z + p.depth / 2; z++) {
        const id = key(x, p.y - 1, z);
        check(course.blueprints[p.stage].get(x, p.y - 1, z) === p.block, 'trim outside the landing at ' + id);
        check(!trimmed.has(id), 'overlapping landing at ' + id);
        trimmed.add(id);
      }
  }
  for (const cell of [...course.blinkA, ...course.blinkB, ...course.crumble.flat()])
    check(!trimmed.has(key(cell.x, cell.y, cell.z)), 'permanent trim on disappearing block');
  check(course.landings.length === 69 && course.waypoints.length === 129, 'Sky Obby layout changed');
  flyover();
  console.log('  ' + seen.size + ' sculptures, exposed faces, palette and landing alignment');
}
