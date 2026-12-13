import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BONES, JOINTS, JOINT_PARENT, VOXEL, buildCharacter, type CharacterJoint, type CharacterMesh, type CharacterGeometry } from '../character/build';
import type { PalmPose } from '../api/client/view';
import { gestures } from './gestures';
import type { DetailJoint } from '../character/tailoring';
import { characterLook, type CharacterLook } from '../character/look';

/**
 * A character's model (`Models.character`, a player's avatar), built on this screen from its look
 * as if it were a glTF file of Call of Blocky's fighters: the rig's joints as nodes under a root,
 * one mesh skinned rigidly on them, one material (its palette atlas, metallic-roughness and
 * emissive maps). Null for an address that isn't a character's.
 */
export function characterModel(url: string): GLTF | null {
  const look = characterLook(url);
  return look ? characterScene(buildCharacter(look, true)).gltf : null;
}

/** A look built into a scene (the locker's preview): the root, its mesh, its joints by name. */
export function characterScene(m: CharacterMesh): { gltf: GLTF; root: THREE.Group; mesh: THREE.SkinnedMesh; nodes: Record<CharacterJoint, THREE.Object3D> } {
  const root = new THREE.Group();
  root.name = 'character';
  // Where it wears things, as built (the rig reads it: `HumanoidRig.wearFrame`).
  root.userData.wear = m.wear;
  const nodes = {} as Record<CharacterJoint, THREE.Object3D>;
  for (const j of JOINTS) {
    const parent = JOINT_PARENT[j];
    const node = j === 'gripL' || j === 'gripR' ? new THREE.Object3D() : new THREE.Bone();
    node.name = j;
    const at = m.joints[j];
    const from = parent ? m.joints[parent] : [0, 0, 0];
    node.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    if (j === 'gripL' || j === 'gripR') node.rotation.set(...m.grips[j], 'YXZ');
    (parent ? nodes[parent] : root).add(node);
    nodes[j] = node;
  }
  const geometry = skinnedGeometry(m);
  palmBuilders.set(geometry, m.palm);
  if (m.distant) distantGeometry.set(geometry, skinnedGeometry(m.distant));
  const { width, height } = m.atlas;
  const texture = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    // (A voxel face is a few texels: crisp up close, blended far off.)
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const mr = texture(m.atlas.mr, false);
  const material = new THREE.MeshStandardMaterial({ map: texture(m.atlas.albedo, true), roughnessMap: mr, metalnessMap: mr, roughness: 1, metalness: 1, emissiveMap: m.glows ? texture(m.atlas.glow, true) : null });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'body';
  root.add(mesh);
  const extras = m.motion.map((motion, i) => {
    const b = new THREE.Bone();
    b.name = 'detail_' + i;
    b.userData.motion = motion;
    b.position.fromArray(motion.offset);
    nodes[motion.parent].add(b);
    return b;
  });
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([...BONES.map((b) => nodes[b] as THREE.Bone), ...extras]));
  animateDetails(extras, 0, 0, 0, true);
  const gltf = { scene: root, scenes: [root], animations: gestures, cameras: [], asset: { version: '2.0', generator: 'Blockyard characters' }, parser: null, userData: {} } as unknown as GLTF;
  return { gltf, root, mesh, nodes };
}

export type { CharacterLook };

/** Clones share the two geometries. Avoid putting buffers in Object3D.userData (copied as JSON). */
export const distantGeometry = new WeakMap<THREE.BufferGeometry,THREE.BufferGeometry>();

const palmBuilders = new WeakMap<THREE.BufferGeometry, CharacterMesh['palm']>();

/** Only our own near meshes guarantee one rigid bone per vertex and bind-space fingers. */
export function isCharacterGeometry(source: THREE.BufferGeometry) {
  return palmBuilders.has(source);
}

/** Make a reusable, wrist-local mesh for the active player's hand. */
export function openPalm(source: THREE.BufferGeometry, scale: number, pose?: PalmPose) {
  const palm = palmBuilders.get(source)?.(pose);
  if (!palm) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(palm.position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(palm.uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(palm.normal, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(palm.index), 1));
  g.scale(scale, scale, scale);
  // The thumb pad is the main visible point of contact, including when reflected.
  if (pose) {
    const pad = pose === 'support' ? new THREE.Vector3(0, -3.27, 1.46)
      : pose === 'block' ? new THREE.Vector3(-2.3, -2.39, 2.12) : new THREE.Vector3(-.8, -3.12, 2.33);
    g.userData.pad = pad.multiplyScalar(VOXEL * scale);
  }
  // Fold.w counts additional YZ hinges (0, -1, -2 from base to tip).
  // Grip meshes use vec3 attributes, so W defaults to one and selects XZ.
  // A contact palm has no active hinges. Zero bytes suffice for the same vertex layout.
  const Values = palm.motion.length ? Float32Array : Uint8Array;
  const fold = new Values(palm.bone.length * 4);
  const hinges = new Values(fold.length);
  for (const { first, end, offset, turn, bend } of palm.motion) {
    for (let v = first * 4; v < end * 4; v += 4) {
      if (bend) {
        const j = v + (bend === 2 ? 2 : 0);
        hinges[j] = offset[1] * scale;
        hinges[j + 1] = offset[2] * scale;
        fold[v + 3]--;
      } else {
        fold[v] = offset[1] * scale;
        fold[v + 1] = offset[2] * scale;
        fold[v + 2] = turn;
      }
    }
  }
  g.setAttribute('fold', new THREE.BufferAttribute(fold, 4));
  g.setAttribute('hinges', new THREE.BufferAttribute(hinges, 4));
  g.computeBoundingSphere();
  return g;
}

function skinnedGeometry(m: CharacterGeometry) {
  const geometry = new THREE.BufferGeometry();
  const count = m.position.length / 3;
  // Each vertex belongs to one joint. Four byte indices and four normalized byte weights
  // keep the standard skinning attributes and save 16 bytes per vertex at both detail levels.
  const index = BONES.length + m.motion.length > 256 ? new Uint16Array(count * 4) : new Uint8Array(count * 4);
  const weight = new Uint8Array(count * 4);
  for (let v = 0; v < count; v++) {
    index[v * 4] = m.bone[v];
    weight[v * 4] = 255;
  }
  m.motion.forEach(({ first, end }, i) => {
    for (let v = first; v < end; v++) index[v * 4] = BONES.length + i;
  });
  geometry.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(count < 65536 ? new Uint16Array(m.index) : m.index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** Small motions use the figure clock so replay pauses and still frames stay still. */
export function animateDetails(parts: readonly THREE.Bone[], time: number, stride: number, moving: number, carrying: boolean, expression=0) {
  const blink = Math.max(0, 1 - Math.abs((time % 4.17) - 2.54) / .092);
  const relax = carrying ? 0 : (.62 + .08*Math.sin(time*2.6)) * (1 - .48*moving);
  for (const b of parts) {
    const motion = b.userData.motion as DetailJoint;
    if (motion.kind === 'digit') b.rotation.y = relax * motion.turn;
    else if (motion.kind === 'eyelids') b.scale.y = .015 + .985*Math.max(blink,Math.max(0,-expression)*.27);
    else if (motion.kind==='brow'){
      b.rotation.z=motion.turn*(-.2*expression+.045*Math.sin(time*1.8));
      b.position.y=motion.offset[1]+.018*expression+.003*Math.sin(time*2.6+motion.turn*.4);
    }
    else b.rotation.x = motion.turn*(.17*Math.sin(time*2.6) + moving*(.37+Math.sin(stride*2-.52)));
  }
}
