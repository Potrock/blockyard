import * as THREE from 'three';
import { buildCharacter } from '../character/build';
import { characterUrl, type CharacterLook } from '../character/look';
import { animateDetails } from '../character/pose';
import { characterScene, distantGeometry } from '../client/character';
import { restingFigure, ShownFigure } from '../client/figures';
import { HumanoidRig } from '../client/humanoid';
import { previewHumanoid } from '../client-kits/figures/humanoid';
import { characterView } from '../ui/characterview';
import type { HandPose } from '../ui/hand-preview';
import type { HandProp } from '../api/hand-prop';

type Prop = Pick<HandProp, 'hand' | 'mount' | 'span'> & { mesh: THREE.Mesh; turn?: THREE.Quaternion };

/** Keep the actual gameplay joints and socket scales. Only the ground,
 * camera and simulated movement belong to Studio. */
function figure(look: CharacterLook) {
  const { root, mesh } = characterScene(buildCharacter(look));
  const rig = new HumanoidRig(root);
  const holder = new THREE.Group().add(root);
  const state = restingFigure();
  const player = new ShownFigure(
    0,
    'preview',
    'avatar',
    { rig: 'gltf', parts: [], atlas: 'builtin', scale: 1, gltf: { url: characterUrl(look), rig: 'humanoid' } },
    { root: holder, hand: rig.joint('handR'), rig },
    state,
  );
  const pose = previewHumanoid(player);
  const sockets = { right: rig.wrist('R'), left: rig.wrist('L') };
  const details = mesh.skeleton.bones.filter((b) => b.userData.motion);
  return {
    key: characterUrl(look),
    holder,
    sockets,
    sample(mode: HandPose, time: number, props: readonly Prop[]) {
      const carried: NonNullable<typeof state.carried> = {};
      for (const { hand, mount, mesh, span, turn } of props) {
        const socket = sockets[hand];
        if (mesh.parent !== socket) socket.add(mesh);
        carried[hand] = mount;
        if (turn) carried[hand === 'right' ? 'rightTurn' : 'leftTurn'] = turn;
        if (mount === 'both') carried.span = span;
      }
      const run = mode === 'run';
      state.carried = carried;
      state.time = time;
      state.walkPhase = run ? time * 10 : 0;
      state.walkAmount = run ? 1 : 0;
      state.speed = run ? 6 : 0;
      state.pace = run ? 1.5 : 0;
      state.sprint = run;
      state.air = mode === 'jump';
      holder.position.y = state.air ? 0.13 : 0;
      pose();
      rig.apply(time);
      animateDetails(details, time, state.walkPhase, state.walkAmount, false, 0, state.carried, state);
    },
    dispose() {
      sockets.right.clear();
      sockets.left.clear();
      holder.removeFromParent();
      mesh.skeleton.dispose();
      distantGeometry.get(mesh.geometry)?.dispose();
      mesh.geometry.dispose();
      const mat = mesh.material as THREE.MeshStandardMaterial;
      for (const t of new Set([mat.map, mat.emissiveMap, mat.roughnessMap, mat.metalnessMap])) t?.dispose();
      mat.dispose();
    },
  };
}

/** The locker owns the renderer. The fitting room borrows each prop's
 * geometry and material from its matching first-person preview. */
export class AvatarHands {
  private avatar?: ReturnType<typeof figure>;
  private readonly stage = new THREE.Group();
  private readonly aim = new THREE.Vector3();
  private readonly other = new THREE.Vector3();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  private readonly floor = new THREE.Mesh(new THREE.CircleGeometry(0.75, 64), new THREE.MeshBasicMaterial({ color: 0x1b253a }));
  private readonly ring = new THREE.Mesh(new THREE.RingGeometry(0.69, 0.7, 64), new THREE.MeshBasicMaterial({ color: 0x537eac }));
  constructor() {
    this.ring.rotation.x = this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.03;
    this.ring.position.y = -0.026;
    this.stage.add(this.floor, this.ring);
  }
  draw(
    canvas: HTMLCanvasElement,
    look: CharacterLook,
    pose: HandPose,
    time: number,
    props: readonly Prop[],
    yaw: number,
    pitch: number,
    focus?: HandProp['hand'],
  ) {
    if (this.avatar?.key !== characterUrl(look)) {
      this.avatar?.dispose();
      this.avatar = figure(look);
      this.stage.add(this.avatar.holder);
    }
    this.avatar.holder.rotation.y = yaw;
    this.avatar.sample(pose, time, props);
    const aspect = canvas.width / canvas.height;
    const cam = this.camera;
    const aim = this.aim.set(0, 1.02, 0);
    let height = Math.max(1.19, 0.76 / aspect);
    if (focus) {
      // Follow the actual sockets, even with a custom pivot outside the mesh.
      // A single-hand fit follows the selected tab. A tray stays centred.
      const { sockets, holder } = this.avatar;
      sockets[focus].getWorldPosition(aim);
      const both = props.some((p) => p.mount === 'both');
      if (both) aim.lerp(sockets[focus === 'left' ? 'right' : 'left'].getWorldPosition(this.other), 0.5);
      const grip = props.some((p) => p.hand === focus && p.mount === 'handle');
      aim.add(this.other.set(0, both ? 0.12 : grip ? 0.09 : 0.04, both ? 0.17 : 0.09).applyQuaternion(holder.quaternion));
      height = Math.max(grip ? 0.385 : 0.34, (both ? 0.36 : 0.25) / aspect);
    }
    this.ring.visible = this.floor.visible = !focus && pitch >= 0;
    cam.position.set(0, 5.4 * Math.sin(pitch), 5.4 * Math.cos(pitch)).add(aim);
    cam.lookAt(aim);
    cam.left = -(cam.right = height * aspect);
    cam.bottom = -(cam.top = height);
    cam.updateProjectionMatrix();
    return characterView().drawObject(canvas, this.stage, cam);
  }
  dispose() {
    this.avatar?.dispose();
    for (const mesh of [this.ring, this.floor]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
