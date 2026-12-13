import * as THREE from 'three';
import { parkLimbs, parkPalette } from '../art/park';
import { buildCharacter } from '../character/build';
import { characterUrl, type CharacterLook } from '../character/look';
import { characterScene } from '../client/character';
import { GltfLibrary } from '../client/gltf';
import { HAND_FOV, sampleHands, HandGait, type HandPose } from '../character/hand-motion';
import { viewArm } from '../client/view-arm';
import { placeAttachment, type AttachmentOptions } from '../client-kits/firstperson/attachment';
import { ARM_FIT, placePalm } from '../client-kits/firstperson/arms';
import { viewMaterial } from '../render/viewmodel';
import { characterView } from './characterview';

export type { HandPose };

/** One batch, independent of room data. Gives the palms a horizon and a scale. */
function boardwalk() {
  const boxes: { colour: string; matrix: THREE.Matrix4 }[] = [];
  function box(colour: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    boxes.push({ colour, matrix: new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z) });
  }
  box('#289ca7', 0, -2.32, -22, 100, .2, 80);
  for (let i = 0; i < 48; i++) {
    const x = (i % 2 ? 1 : -1) * (2.2 + (i * 43 % 41) * .21);
    box(i % 5 ? '#5ce7cb' : '#e3ffec', x, -2.205, -3 - (i * 37 % 32) * .28, .27 + .33 * (i % 4), .014, .13);
  }
  for (let i = 0; i < 17; i++) {
    box(i % 3 === 1 ? '#ae7655' : '#c38f60', 0, -1.76, -i * .51, 3.42, .18, .49);
  }
  // The cut ends and sunken join between the boards stay visible behind light gloves.
  box('#82523a', 0, -1.73, -4.1, 3.41, .06, 8.55);
  for (const sign of [-1, 1]) {
    box('#7e4742', sign * 1.63, -1.11, -4.45, .14, .16, 7.84);
    box('#ffc772', sign * 1.63, -1.02, -4.45, .14, .052, 7.84);
    box('#92603a', sign * 1.48, -1.66, -4, .29, .03, 8.5);
    for (let i = 0; i < 16; i++) {
      box('#513a38', sign * 1.3, -1.66, -i * .51, .078, .025, .08);
      box('#bb7546', sign * (.34 + i % 3 * .16), -1.67, .12 - i * .51, .34 + i % 5 * .18, .025, .035);
    }
    for (let i = 0; i < 4; i++) {
      const x = sign * 1.65, z = -.8 - 2.4 * i;
      box('#774544', x, -1.6, z, .29, 1.68, .29);
      box('#ffc472', x, -.98, z, .32, .16, .32);
      box('#da5944', x, -.75, z, .35, .15, .35);
      box('#ffda85', x, -.53, z, .23, .31, .23);
      box('#314a66', x, -.31, z, .42, .12, .42);
      box('#df5643', x, -.215, z, .24, .09, .24);
    }
    for (let i = 0; i < 6; i++) {
      const x = sign * (4 + i * 3), z = -11 - (i % 3) * 4;
      box('#ffe5a6', x, -2.12, z, 7, 1, 6);
      box('#78b559', x, -1.55, z - 1, 6.9, 1.1, 6.9);
      box('#43783e', x + .4, -.988, z, 3.24, .034, 2.45);
      const species = sign === 1 ? (i % 2 ? 'oak' : 'maple') : (i % 2 ? 'birch' : 'oak');
      for (const limb of parkLimbs({ species, seed: i + sign * 4, center: 4.3 + i * .33, radius: 2.46, height: 2.14 })) {
        box(parkPalette[species][limb.tone], x + limb.x, limb.y - 1, z + limb.z, limb.w * 2, limb.h * 2, limb.d * 2);
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = (i * 4 + 5) * sign;
      box('#f6fbff', x, 5.5 + i * 1.8, -22 + sign * 4, 7, 1 + i * .4, 4);
      box('#ffffff', x - 1, 6.5 + i * 1.8, -22 + sign * 4, 3, 1.5, 3);
    }
  }
  for (let j = 0; j < 30; j++) {
    const x = (j % 2 ? 1 : -1) * (1.65 + (j % 12) * .34);
    const z = -8.8 - (j * 3 % 7) * .18;
    box('#417940', x, -.87, z, .19, .32, .17);
    box(['#ff7852', '#febe33', '#fff6bc'][j % 3], x, -.71, z, .23, .18, .19);
  }
  box('#f7dfa6', 0, -1.98, -11, 7, .62, 6);
  box('#72a598', 0, -1.6, -12, 5, .5, 4);
  for (let i = 0; i < 8; i++) box(i % 2 ? '#faf0cf' : '#e6443a', 0, -.82 + .95 * i, -14, 2.5 - i * .112, .951, 2.5 - i * .112);
  box('#143a51', 0, 6.81, -14, 2.26, .29, 2.26);
  box('#ffda58', 0, 7.53, -14, 1.52, 1.23, 1.52);
  box('#e6443a', 0, 8.25, -14, 2.24, .33, 2.24);
  box('#143a51', 0, 8.68, -14, 1.36, .56, 1.36);
  box('#23445a', 0, -.42, -12.68, .81, 1.87, .23);
  box('#3c4e65', 0, .56, -12.68, 1.3, .21, .33);
  box('#ffd870', .22, -.51, -12.53, .13, .12, .06);
  box('#ffdb83', 0, .17, -12.56, .58, .31, .11);
  for (const y of [2.31, 4.21, 6.08]) {
    const z = -12.88 - y * .056;
    box('#213651', 0, y, z, .49, .7, .25);
    box('#ffd357', 0, y, z + .13, .29, .53, .08);
    box('#7a383d', 0, y - .41, z, .68, .13, .34);
  }
  for (const sign of [-1, 1]) box('#243754', sign * .72, 7.53, -13.27, .18, 1.25, .23);
  for (let i = 0; i < 4; i++) box('#dab486', 0, -1.64 + i * .126, -8.29 - i * .44, 2.88 - i * .048, .22, .45);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), boxes.length);
  const colour = new THREE.Color();
  boxes.forEach((b, i) => {
    mesh.setMatrixAt(i, b.matrix);
    mesh.setColorAt(i, colour.set(b.colour));
  });
  return mesh;
}

export const handLights = { key: new THREE.Vector3(-.37, .81, .45).normalize(), light: new THREE.Vector3(1.24, 1.21, 1.26) };
export type PreviewProp = Pick<AttachmentOptions, 'mount' | 'hand' | 'span'> & { anchor: THREE.Group; angle: THREE.Quaternion };

function dress(look: CharacterLook) {
  const body = characterScene(buildCharacter(look));
  const texture = body.mesh.material as THREE.MeshStandardMaterial;
  const model = GltfLibrary.extractArms(body.gltf, undefined, 1, () => texture.map!)!;
  const make = (fingers: boolean) => viewMaterial(handLights, THREE.FrontSide, fingers, false, true);
  const hands = [viewArm(model.R, false, make), viewArm(model.L, true, make)];
  const root = new THREE.Group();
  const wrists = hands.map(a => {
    const parent = new THREE.Group();
    parent.add(a.upper as THREE.Group, a.forearm as THREE.Group, a.fist as THREE.Group);
    root.add(parent);
    a.freeHand?.(true);
    return parent;
  });
  body.mesh.skeleton.dispose();
  body.mesh.geometry.dispose();
  return {
    key: characterUrl(look), root, hands, wrists,
    dispose() {
      root.removeFromParent();
      root.traverse(n => { if (n instanceof THREE.Mesh) n.material.dispose(); });
      GltfLibrary.disposeArms(model);
      for (const t of new Set([texture.map, texture.roughnessMap, texture.metalnessMap, texture.emissiveMap])) t?.dispose();
      texture.dispose();
    },
  };
}

/** Local first-person fitting. Uses the locker's existing renderer and the game's
 * model, finger shader, gait, and wrist placement. No room, stream or player. */
export class HandPreview {
  private camera = new THREE.PerspectiveCamera(HAND_FOV, 1, .02, 70);
  private scene = new THREE.Group();
  private scenery = boardwalk();
  private gait = new HandGait();
  private outfit?: ReturnType<typeof dress>;
  private last = 0;

  constructor() {
    this.scene.add(this.scenery);
  }

  draw(canvas: HTMLCanvasElement, look: CharacterLook, pose: HandPose, time: number, props?: readonly PreviewProp[]) {
    if (this.outfit?.key !== characterUrl(look)) {
      this.outfit?.dispose();
      this.outfit = dress(look);
      this.scene.add(this.outfit.root);
    }
    const dt = time && this.last ? Math.min(.1, time - this.last) : .5;
    this.last = time;
    const aspect = canvas.width / canvas.height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const gait = this.gait;
    const { phase, scale, bob } = sampleHands(gait, pose, time, aspect, dt);
    const { wrists, hands, root } = this.outfit;
    this.scenery.position.y = -.42 * gait.air + .058 * Math.abs(Math.sin(phase)) * gait.run;
    this.scenery.position.x = .051 * Math.cos(phase) * gait.run;
    root.position.y = bob;
    for (let i = 0; i < 2; i++) {
      const wrist = i ? gait.left : gait.right;
      wrists[i].position.copy(wrist.position);
      hands[i].freeHand?.(true);
      placePalm(hands[i], wrist.rotation, wrist.elbow, scale, ARM_FIT.reach[i]);
      hands[i].relax?.(wrist.open);
    }
    if (!props?.length) return characterView().drawObject(canvas, this.scene, this.camera);
    try {
      for (const { hand, mount, angle, anchor, span } of props) {
        const left = hand === 'left';
        placeAttachment(anchor, hands[left ? 1 : 0], left ? -1 : 1, mount, angle, hands[left ? 0 : 1], span);
      }
      return characterView().drawObject(canvas, this.scene, this.camera);
    } finally {
      // The fitting room owns the props. The wardrobe only owns the sleeves and hands.
      for (const { anchor } of props) anchor.removeFromParent();
    }
  }

  dispose() {
    this.outfit?.dispose();
    this.scenery.geometry.dispose();
    this.scenery.material.dispose();
    this.scenery.dispose();
  }
}
