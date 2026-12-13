import * as THREE from 'three';
import { BONES, JOINTS, JOINT_PARENT, VOXEL, type CharacterJoint, type CharacterMesh, type CharacterGeometry } from './build';
import type { DetailJoint } from './tailoring';
import type { FigureState } from '../api/client/figures';
import { HANDLE_PALM } from './prop';
import { ClipLayer } from './clips';
import { bodyGestures } from './gestures';

/** The same bind pose and secondary joints drive live characters, Studio's turntable
 * and CPU thumbnails. No renderer or browser state is needed to sample a pose. */
export function characterRig(m: CharacterMesh) {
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
  let heel: THREE.Bone, previous: THREE.Bone;
  const faceCue = new THREE.Object3D();
  faceCue.name = 'faceCue';
  nodes.head.add(faceCue);
  const extras = m.motion.map((motion, i) => {
    const b = new THREE.Bone();
    b.name = 'detail_' + i;
    b.userData.motion = motion;
    b.position.fromArray(motion.offset);
    if (motion.kind === 'mouth') b.add(faceCue);
    if (motion.kind === 'heel') {
      heel = b;
      const shape = new THREE.Object3D();
      // A clip channel for influence, index extension and remaining fingers.
      // It sits under the wrist so upper-body and one-arm layers both work.
      shape.name = 'fingers' + motion.parent.slice(-1);
      b.add(shape);
    }
    if (motion.kind === 'digit' || motion.kind === 'fingerJoint') {
      if (motion.bend) {
        b.position.sub(_offset.fromArray(previous.userData.motion.offset));
        previous.add(b);
      } else heel.add(b);
      previous = b;
    } else nodes[motion.parent].add(b);
    return b;
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([...BONES.map((b) => nodes[b] as THREE.Bone), ...extras]);
  return { root, nodes, skeleton, extras };
}

/** Rigid joint indices. Four-wide for standard GPU skinning, packed for CPU sampling. */
export function skinIndices(m: CharacterGeometry, stride: 1 | 4 = 1) {
  const count = m.bone.length;
  const index = BONES.length + m.motion.length > 256 ? new Uint16Array(count * stride) : new Uint8Array(count * stride);
  for (let v = 0; v < count; v++) {
    index[v * stride] = m.bone[v];
  }
  m.motion.forEach(({ first, end }, i) => {
    // The first row of quads straddles the preceding bone. Both copies of
    // each corner must follow the same joint to avoid a crack when it bends.
    const joint = BONES.length + i;
    const seam = m.motion[i].seam ?? 0;
    for (let j = 0; j < seam; j++) {
      const v = first + j * 4;
      index[(v + 1) * stride] = index[(v + 2) * stride] = joint;
    }
    for (let v = first + 4 * seam; v < end; v++) index[v * stride] = joint;
  });
  return index;
}

/** Bake a single CPU frame from the same rigid bone associations as the live figure. */
export function posedVertices(mesh: CharacterGeometry, bones: ReturnType<typeof skinIndices>, skeleton: THREE.Skeleton) {
  const transform = new THREE.Matrix4(),
    v = new THREE.Vector3();
  const positions = new Float32Array(mesh.position.length);
  const normals = new Float32Array(mesh.normal.length);
  let last = -1;
  for (let i = 0; i < bones.length; i++) {
    if (last !== bones[i]) {
      last = bones[i];
      transform.fromArray(skeleton.boneMatrices!, last * 16);
    }
    v.fromArray(mesh.position, 3 * i)
      .applyMatrix4(transform)
      .toArray(positions, 3 * i);
    v.fromArray(mesh.normal, 3 * i)
      .transformDirection(transform)
      .toArray(normals, 3 * i);
  }
  return { positions, normals };
}

export function characterPortrait(root: THREE.Group, nodes: Record<CharacterJoint, THREE.Object3D>, details: THREE.Bone[]) {
  const layer = new ClipLayer(root, bodyGestures, (name) => root.getObjectByName(name) ?? null);
  return {
    sample(time: number, pose?: string) {
      layer.reset();
      // Keep the same breathing and relaxed wrists between poses.
      nodes.chest.rotation.set(0.015 * Math.sin(time * 2.6), 0, 0);
      nodes.upperArmR.rotation.set(-0.09, 0.14, -0.17);
      nodes.upperArmL.rotation.set(0.13, -0.13, 0.16);
      nodes.lowerArmR.rotation.set(-0.31, 0, 0.09);
      nodes.lowerArmL.rotation.set(-0.24, 0, -0.09);
      nodes.upperLegL.rotation.set(0.03, 0.12, 0.045);
      nodes.upperLegR.rotation.set(-0.03, -0.15, -0.045);
      nodes.head.rotation.set(0, 0.053 * Math.sin(time * 1.3), 0.035);
      layer.sample(pose, time);
      animateDetails(details, time, 0, 0, false);
    },
    dispose() {
      layer.reset();
    },
  };
}

const _offset = new THREE.Vector3();
const spread = [0.079, 0.018, -0.052, -0.12];
/** Small motions use the figure clock so replay pauses and still frames stay still. */
export function animateDetails(
  parts: readonly THREE.Bone[],
  time: number,
  stride: number,
  moving: number,
  carrying: boolean,
  expression = 0,
  carried?: FigureState['carried'],
  fingers?: Pick<FigureState, 'fingersL' | 'fingersR'>,
) {
  const blink = Math.max(0, 1 - Math.abs((time % 4.17) - 2.54) / 0.092);
  const tray = carried?.left === 'both' || carried?.right === 'both';
  const relax = carrying ? 0 : (0.77 + 0.021 * Math.sin(time * 2.6)) * (1 - 0.38 * moving);
  let supporting = false;
  let index = 0,
    other = 0,
    open = 0,
    sign = 1;
  let jaw = 0,
    width = 1,
    grin = 0;
  const gaze = 0.0055 * Math.tanh(4 * Math.sin(time * 1.14)) * (1 - Math.min(1, moving));
  for (const b of parts) {
    const motion = b.userData.motion as DetailJoint;
    if (motion.kind === 'heel') {
      const cue = b.children[0].position;
      const pose = motion.parent === 'handR' ? carried?.right : carried?.left;
      const fixed = pose === 'handle' || (carrying && motion.parent === 'handR');
      // Bring the fingertips and the heel onto one plane. A small prop
      // on one open palm can still sit in the hollow between them.
      supporting = pose === 'support';
      index = fixed ? 0 : tray ? 0.67 : supporting ? 0.55 : relax * (1 - cue.x) + cue.y;
      other = fixed ? 0 : tray ? 0.71 : supporting ? 0.58 : relax * (1 - cue.x) + cue.z;
      const override = motion.parent === 'handR' ? fingers?.fingersR : fingers?.fingersL;
      if (!fixed && override !== undefined) index = other = override;
      const amount = Math.max(index, other);
      open = amount * (1.74 - 0.74 * amount);
      sign = motion.turn;
      if (pose === 'handle') b.position.set(0, HANDLE_PALM.y, HANDLE_PALM.z);
      else b.position.set(-sign * 0.27 * VOXEL * open, -1.26 * VOXEL * open, 1.98 * VOXEL * open);
      b.rotation.x = (open * Math.PI) / 2;
      b.scale.set(1 - 0.27 * open, 1 - 0.082 * open, 1 - 0.052 * open);
    } else if (motion.kind === 'digit' || motion.kind === 'fingerJoint') {
      const i = motion.finger!;
      if (i === 4) {
        b.position.x = motion.offset[0] + sign * (tray ? 1.08 : supporting ? 0.58 : 0) * VOXEL;
        b.rotation.set(-0.21 * open - 0.93 * other, sign * 0.01 * other, -0.07 * sign * other);
      } else {
        const extension = i === 0 ? index : other * (1 - 0.12 * i * (1 - other));
        const turn = sign * extension;
        if (motion.bend) b.rotation.y = turn * (motion.bend === 1 ? 1.23 : 0.99);
        else b.rotation.set(-spread[i] * extension * extension, turn * 0.89, 0, 'YXZ');
      }
    } else if (motion.kind === 'mouth') {
      const cue = b.children[0].position;
      expression = expression * (1 - Math.abs(cue.x)) + cue.x;
      grin = Math.max(0, expression);
      jaw = cue.y;
      width = 1 + grin * 0.12 - 0.31 * cue.z;
      b.scale.set(width, 1 + motion.turn * (jaw * 1.72 + grin * 0.76), 1);
      b.position.y = motion.offset[1] - VOXEL * 0.22 * jaw;
    } else if (motion.kind === 'corner') {
      b.position.x = motion.offset[0] * width;
      b.rotation.z = motion.turn * (expression * 0.43 - 0.23 * jaw);
    } else if (motion.kind === 'smile') {
      b.scale.set(width, Math.max(0.001, 1.35 * grin - 0.35 + 0.28 * jaw), 1);
      b.position.z = motion.offset[2] - (b.scale.y < 0.01 ? 0.006 : 0);
    } else if (motion.kind === 'gaze') b.position.x = motion.offset[0] + gaze * (1 - Math.abs(expression));
    else if (motion.kind === 'eyelids') b.scale.y = 0.015 + 0.985 * Math.max(blink, Math.max(0, -expression) * 0.27);
    else if (motion.kind === 'brow') {
      b.rotation.z = motion.turn * (-0.2 * expression + 0.045 * Math.sin(time * 1.8));
      b.position.y = motion.offset[1] + 0.018 * expression + 0.003 * Math.sin(time * 2.6 + motion.turn * 0.4);
    } else b.rotation.x = motion.turn * (0.17 * Math.sin(time * 2.6) + moving * (0.37 + Math.sin(stride * 2 - 0.52)));
  }
}
