import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BONES, VOXEL, buildCharacter, type CharacterJoint, type CharacterMesh, type CharacterGeometry } from '../character/build';
import type { PalmPose } from '../api/client/view';
import { bodyGestures } from '../character/gestures';
import { animateDetails, characterRig, skinIndices } from '../character/pose';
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
export function characterScene(m: CharacterMesh): {
  gltf: GLTF;
  root: THREE.Group;
  mesh: THREE.SkinnedMesh;
  nodes: Record<CharacterJoint, THREE.Object3D>;
} {
  const { root, nodes, skeleton, extras } = characterRig(m);
  const geometry = skinnedGeometry(m);
  palmBuilders.set(geometry, m.palm);
  if (m.distant) distantGeometry.set(geometry, skinnedGeometry(m.distant));
  const { width, height } = m.atlas;
  const texture = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    // A tile can border any other colour. Hardware mipmaps average across
    // unrelated tiles, creating bright speckles on distant hair and clothes.
    // The distant mesh already uses a single solid sample per merged face.
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const mr = texture(m.atlas.mr, false);
  const material = new THREE.MeshStandardMaterial({
    map: texture(m.atlas.albedo, true),
    roughnessMap: mr,
    metalnessMap: mr,
    roughness: 1,
    metalness: 1,
    emissiveMap: m.glows ? texture(m.atlas.glow, true) : null,
  });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  // Generated vertices are already in bind space. Reuse those bounds in the
  // locker and in cloned figures instead of skinning every vertex on the CPU.
  mesh.boundingSphere = geometry.boundingSphere!.clone();
  const far = distantGeometry.get(geometry);
  if (far?.boundingSphere) mesh.boundingSphere.union(far.boundingSphere);
  mesh.boundingSphere.radius *= 2; // movement, accessories and poses
  mesh.name = 'body';
  root.add(mesh);
  mesh.bind(skeleton);
  animateDetails(extras, 0, 0, 0, true);
  const gltf = {
    scene: root,
    scenes: [root],
    animations: bodyGestures,
    cameras: [],
    asset: { version: '2.0', generator: 'Blockyard characters' },
    parser: null,
    userData: {},
  } as unknown as GLTF;
  return { gltf, root, mesh, nodes };
}

export type { CharacterLook };

/** Clones share the two geometries. Avoid putting buffers in Object3D.userData (copied as JSON). */
export const distantGeometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Stay at the current detail near the boundary, for both body and gear. */
export function distantAvatar(distanceSquared: number, wasDistant: boolean) {
  return wasDistant ? distanceSquared >= 19 * 19 : distanceSquared > 23 * 23;
}

/** Our distant mesh addresses only the main bones. Share those bones with
 * the full rig, but skip computing and uploading the unused matrices. Keep
 * detail nodes in the hierarchy so a gesture can still start at a distance. */
export class CharacterDetail {
  readonly parts: THREE.Bone[];
  private near: THREE.BufferGeometry;
  private full: THREE.Skeleton;
  private compact?: THREE.Skeleton;
  distant = false;

  constructor(private mesh: THREE.SkinnedMesh, private far: THREE.BufferGeometry) {
    this.near = mesh.geometry;
    this.full = mesh.skeleton;
    this.parts = this.full.bones.slice(BONES.length);
  }

  update(distanceSquared: number) {
    const distant = distantAvatar(distanceSquared, this.distant);
    if (this.distant === distant) return;
    this.distant = distant;
    if (distant) {
      this.compact ??= new THREE.Skeleton(this.full.bones.slice(0, BONES.length), this.full.boneInverses.slice(0, BONES.length));
      this.mesh.geometry = this.far;
      this.mesh.skeleton = this.compact;
    } else {
      this.mesh.geometry = this.near;
      this.mesh.skeleton = this.full;
    }
    for (const part of this.parts) part.matrixAutoUpdate = part.matrixWorldAutoUpdate = !distant;
  }

  /** The active skeleton is disposed with the rest of the model. */
  disposeInactive() {
    (this.distant ? this.full : this.compact)?.dispose();
  }
}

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
    const pad =
      pose === 'support' || pose === 'tray'
        ? new THREE.Vector3(0, -3.27, 1.46)
        : pose === 'block'
          ? new THREE.Vector3(-2.3, -2.39, 2.12)
          : new THREE.Vector3(-0.8, -3.12, 2.33);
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
  const index = skinIndices(m, 4);
  const weight = new Uint8Array(count * 4);
  for (let v = 0; v < count; v++) weight[v * 4] = 255;
  geometry.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(count < 65536 ? new Uint16Array(m.index) : m.index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
