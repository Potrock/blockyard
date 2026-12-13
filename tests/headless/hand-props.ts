import * as THREE from 'three';
import type { Client, FigureState, ViewModel } from '../../src/platform/api/client';
import { animateDetails } from '../../src/platform/character/pose';
import { pad } from '../../src/platform/character/hand-motion';
import { VOXEL, buildCharacter } from '../../src/platform/character/build';
import { STYLES } from '../../src/platform/character/look';
import { HandProps } from '../../src/platform/client/carried';
import { characterScene } from '../../src/platform/client/character';
import { questProps } from '../../src/platform/client-kits/firstperson/quest-props';
import type { EntityGraphics } from '../../src/platform/render/entities';
import { figureOn } from './_figures';
import { check } from './_harness';

const up = new THREE.Vector3(0, 1, 0);
const down = new THREE.Vector3(0, -1, 0);
const at = (node: THREE.Object3D) => node.getWorldPosition(new THREE.Vector3());
const direction = (node: THREE.Object3D, v: THREE.Vector3) => v.clone().applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()));
const light = () => ({
  uProbe: { value: new THREE.Vector3(0.8, 0.7, 0.4) },
  uTint: { value: new THREE.Color(0.25, 0.5, 0.7) },
  uOpacity: { value: 0.62 },
});

// A correct wrist transform can still leave a visible air gap. Sample the
// skinned surface of each digit and the heel in the load's own coordinates.
function checkContact(root: THREE.Group, base: THREE.Mesh, state: FigureState) {
  const player = root.getObjectByName('body') as THREE.SkinnedMesh;
  const { bones } = player.skeleton;
  animateDetails(
    bones.filter((b) => b.userData.motion),
    state.time,
    state.walkPhase,
    1,
    false,
    0,
    state.carried,
    state,
  );
  root.updateMatrixWorld(true);
  const indices = player.geometry.getAttribute('skinIndex');
  const point = new THREE.Vector3();
  const inverse = base.matrixWorld.clone().invert().multiply(player.matrixWorld);
  const high = new Map<string, number>();
  for (let i = 0; i < indices.count; i++) {
    const motion = bones[indices.getX(i)].userData.motion;
    if (!motion || (motion.kind !== 'heel' && motion.finger === undefined)) continue;
    const patch = motion.parent + '-' + (motion.finger ?? 'heel');
    player.getVertexPosition(i, point).applyMatrix4(inverse);
    high.set(patch, Math.max(high.get(patch) ?? -Infinity, point.y));
  }
  check(high.size === 12, 'heel, four fingers and thumb on each hand');
  for (const [patch, distance] of high) check(Math.abs(distance) < 0.005, patch + ' must meet the base within 5 mm, got ' + distance);
}

export default function handProps() {
  const geometry = new THREE.BoxGeometry(0.18, 0.14, 0.15);
  let reads = 0,
    ready = false,
    created = 0,
    disposed = 0;
  const props = new HandProps({
    itemLook: () => {
      reads++;
      return ready ? { geometry } : null;
    },
    materialFor: () => {
      const material = new THREE.RawShaderMaterial({ uniforms: light() });
      created++;
      material.addEventListener('dispose', () => disposed++);
      return material;
    },
    gltf: { shadow: () => undefined },
  } as unknown as EntityGraphics);
  const client = {
    figures: { handProp: props.define.bind(props) },
    view: { node: () => new THREE.Group() },
    on: () => {},
  } as unknown as Client;
  const model: ViewModel = { boxes: [{ from: [-1, 0, -1], to: [1, 2, 1], color: '#e93d50' }] };
  const kit = questProps([
    { share: true, model, options: { hand: 'right', mount: 'handle' } },
    { model, options: { hand: 'left', mount: 'palm' } },
    { ids: ['letter', 'note'], model, options: { hand: 'right', mount: 'support', angle: [25, -4, 3] } },
    { ids: ['package'], model, options: { hand: 'left', mount: 'support' } },
    { ids: ['tray'], model, options: { hand: 'left', mount: 'both', span: 0.16 } },
    { ids: ['box'], model, options: { hand: 'right', mount: 'both', span: 0.44 } },
    { ids: ['tilted'], model, options: { hand: 'right', mount: 'handle', angle: [-24, 5, 12] } },
    { ids: ['lamp'], model, options: { hand: 'left', mount: 'handle' } },
  ]);
  const lightNow = light();
  for (const [i, gloves] of STYLES.gloves.entries()) {
    const build = STYLES.build[i % STYLES.build.length];
    kit.setup!(client);
    const body = buildCharacter({ build, gloves });
    const xyz = body.palm('tray').position;
    const support = Array(8).fill(-Infinity);
    for (let j = 0; j < xyz.length; j += 3) {
      const row = Math.round(-xyz[j + 1] / VOXEL);
      if (row >= 0 && row < support.length) support[row] = Math.max(support[row], xyz[j + 2] - pad.z * VOXEL);
    }
    check(
      support.every((error, row) => Math.abs(error) < (row === 0 ? 0.006 : 0.001)),
      gloves + ' flat first-person palm',
    );
    const { rig, root, state, step } = figureOn(characterScene(body).gltf);
    root.rotation.y = 1.22;
    const keys = { left: 'package', right: 'letter' };
    const before = reads;
    props.beginFrame();
    ready = false;
    check(!props.sync(undefined, keys, rig, state, lightNow) && !state.carried, 'an unresolved model does not change the pose');
    for (let n = 0; n < 32; n++) props.sync(undefined, keys, rig, state, lightNow);
    check(reads - before === 1, 'a pending model gets one lookup per frame across both hands and all figures');
    props.beginFrame();
    ready = true;
    check(props.hasDefaults, 'only shared defaults register with the avatar');
    const base = props.sync(undefined, undefined, rig, state, lightNow, true)!;
    check(base?.right?.def.pose === 'handle' && !base.left, 'only the public prop appears by default');
    const temp = props.sync(base, keys, rig, state, lightNow, true)!;
    check(temp.right?.def.pose === 'support' && !!temp.left, 'a quest temporarily takes both hands');
    const back = props.sync(temp, undefined, rig, state, lightNow, true)!;
    check(back.right?.def.pose === 'handle' && !back.left, 'stowing restores the shared default');
    check(!props.sync(back, undefined, rig, state, lightNow), 'occupied or ineligible avatars drop defaults');
    check(!props.sync(undefined, { left: 'letter', right: 'unknown' }, rig, state, lightNow), 'a prop cannot install on the wrong hand');
    const held = props.sync(undefined, keys, rig, state, lightNow)!;
    const start = created;
    const left = held.left!,
      right = held.right!;
    check(
      left.mesh.geometry === right.mesh.geometry && left.mesh.material !== right.mesh.material,
      'share geometry but light each appearance separately',
    );
    for (let i = 0; i < 24; i++) {
      const phase = i * 0.32;
      step({
        time: i / 30,
        walkPhase: phase,
        pace: i > 0 ? 1.5 : 0,
        walkAmount: i > 0 ? 1 : 0,
        posture: i > 12 ? 1 : 0,
        headPitch: Math.sin(phase),
      });
      for (const hand of [left, right]) {
        const sign = hand === left ? 1 : -1;
        const normal = direction(hand.socket, new THREE.Vector3(-sign, 0, 0));
        check(
          normal.dot(direction(hand.mesh, up)) > 0.9999 &&
            direction(hand.socket, down).dot(direction(hand.mesh, new THREE.Vector3(0, 0, -1))) > 0.96,
          'both palms align with the load and point forward, including an angled letter',
        );
        const offset = at(hand.mesh).sub(at(hand.socket));
        check(
          Math.abs(offset.dot(normal) / hand.socket.getWorldScale(new THREE.Vector3()).x - 0.061) < 0.0001 && offset.length() < 0.21,
          'the model rests on the palm plane within one hand length',
        );
        check(direction(hand.mesh, up).dot(up) > 0.94, 'the package stays level while looking around');
      }
      lightNow.uOpacity.value = i / 30;
      check(
        props.sync(held, { ...keys, right: 'note' }, rig, state, lightNow) === held && held.right === right && created === start,
        'aliasing a model does not recreate it',
      );
      check(left.mesh.material.uniforms.uOpacity.value === lightNow.uOpacity.value, 'fade with the wearer');
    }
    const swap = props.sync(held, { left: 'lamp' }, rig, state, lightNow)!;
    step({ time: 1 });
    check(!left.socket.parent && !right.socket.parent && !swap.right, 'replacing and stowing drop the old sockets');
    check(direction(swap.left!.mesh, up).dot(up) > 0.999, 'a vertical handle stays upright');
    const tilted = props.sync(swap, { right: 'tilted' }, rig, state, lightNow)!.right!;
    step({ time: 1.1 });
    const handle = direction(tilted.mesh, up);
    check(handle.dot(up) < 0.96 && direction(tilted.socket, up).dot(handle) > 0.99999, 'a tilted handle stays inside the grip');
    // Reconstruct the centre from each wrist independently. Even at full
    // stride the two contact patches must stay on the same rigid surface.
    for (const side of ['left', 'right'] as const) {
      const isLeft = side === 'left';
      const span = isLeft ? 0.16 : 0.44;
      const parcel = props.sync(swap, { [side]: isLeft ? 'tray' : 'box' }, rig, state, lightNow, true)!;
      check(!parcel[isLeft ? 'right' : 'left'] && parcel[side]?.def.pose === 'both', 'one visible load replaces both defaults');
      const hands = [rig.wrist('L'), rig.wrist('R')];
      for (let i = 0; i < 20; i++) {
        root.rotation.y = 0.7 * i;
        step({ time: 2 + i / 30, walkPhase: i * 0.56, pace: 1.4, walkAmount: 1, posture: i > 10 ? 1 : 0, air: i === 6 });
        const mesh = parcel[side]!.mesh;
        if (i === 3) checkContact(root, mesh, state);
        const axes = mesh.getWorldQuaternion(new THREE.Quaternion()).invert();
        check(direction(mesh, up).dot(up) > 0.985, 'the chest carries one level tray');
        for (const [index, socket] of hands.entries()) {
          const sign = index === 0 ? 1 : -1;
          const pad = socket.localToWorld(new THREE.Vector3(-sign * 0.061, -0.123, 0));
          pad.sub(at(mesh)).applyQuaternion(axes).divideScalar(socket.getWorldScale(new THREE.Vector3()).x);
          const miss = pad.distanceTo(new THREE.Vector3((-sign * span) / 2, 0, 0.055));
          check(miss < 0.001, build + ' ' + side + ' palm contact error ' + miss + ' m at ' + i);
        }
      }
      for (const socket of hands) socket.removeFromParent();
      const restored = props.sync(parcel, undefined, rig, state, lightNow, true)!;
      check(
        restored.right?.def.pose === 'handle' && !restored.left && !(state as FigureState).carried?.span,
        'restore one hand without a stale span',
      );
    }
    kit.dispose!();
    check(!props.hasDefaults, 'the next game starts without inherited defaults');
    check(
      !props.sync(swap, { left: 'lamp' }, rig, state, lightNow) && !state.carried && disposed === created,
      'unloading a kit releases both props and the last pose',
    );
  }
  geometry.dispose();
  console.log('  open palms and handles on every build · delayed models · light and fade · shared geometry · stow and replacement');
}
