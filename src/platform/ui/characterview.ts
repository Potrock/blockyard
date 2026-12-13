import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CosmeticDef, CosmeticModel } from '../api/types';
import { buildCharacter, type CharacterMesh } from '../character/build';
import { characterUrl, underHat, type CharacterLook } from '../character/look';
import {characterPortrait} from '../character/pose';
import { characterScene, distantGeometry } from '../client/character';
import { HumanoidRig, wearAnchor } from '../client/humanoid';
import { cosmeticLook } from '../render/cosmetics';
import { loadSettings } from '../settings';

export interface ViewOptions {
  /** The same look already built by a character worker. */
  body?: CharacterMesh;
  yaw?: number;
  face?: boolean;
  focus?: 'body' | 'face' | 'hands' | 'reward';
  pose?: string;
  time?: number;
  light?: 'day' | 'dusk' | 'cool';
  distant?: boolean;
  inspect?: boolean;
}

function accessory(model: CosmeticModel, distant = false) {
  const { geometry, albedo, emissive } = cosmeticLook(model, distant);
  const glow = (emissive as THREE.DataTexture).image.data as Uint8Array;
  const image = (albedo as THREE.DataTexture).image;
  const pixels = image.data as Uint8Array;
  // Use the same mask allocation for the preview's full colour glow.
  let lit = false;
  for (let i = 0; i < glow.length; i += 4) if (glow[i]) {
    glow[i] = pixels[i];
    glow[i + 1] = pixels[i + 1];
    glow[i + 2] = pixels[i + 2];
    glow[i + 3] = 255;
    lit = true;
  }
  if (lit) emissive.colorSpace = THREE.SRGBColorSpace;
  else emissive.dispose();
  const material = new THREE.MeshStandardMaterial({ map: albedo, emissiveMap: lit ? emissive : null, emissive: lit ? 0xffffff : 0, roughness: .8 });
  return new THREE.Mesh(geometry, material);
}

function releaseAccessory(item: ReturnType<typeof accessory>) {
  item.removeFromParent();
  item.geometry.dispose();
  item.material.map?.dispose();
  item.material.emissiveMap?.dispose();
  item.material.dispose();
}

/** A figure made for the view, and how to let it go. */
interface Shown {
  key: string;
  holder: THREE.Group;
  items: THREE.Mesh[];
  wear(hat?: CosmeticModel, back?: CosmeticModel, distant?: boolean): void;
  pose(opts: ViewOptions): THREE.Object3D;
  inspect: boolean;
  dispose(): void;
}

/**
 * Pictures of a character as the game builds it (the locker's, the home page's face): one small
 * WebGL renderer of its own, drawing a figure in what it wears (its hat and back item hung where a
 * game hangs them) and copying the picture onto the canvas asked for. The figure's kept till the
 * look changes, so a turning preview only draws.
 */
export class CharacterView {
  private renderer: THREE.WebGLRenderer | null = null;
  private failed = false;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
  private shown: Shown | null = null;

  private readonly keyLight = new THREE.DirectionalLight(0xfff0d6, 3.05);

  constructor() {
    const sky = new THREE.HemisphereLight(0xdde8ff, 0x755374, .75);
    const sun = this.keyLight;
    sun.position.set(-1.6, 2.6, 2.2);
    const fill = new THREE.DirectionalLight(0x96b8ff, 0.6);
    fill.position.set(2, 0.6, 1.5);
    const rim = new THREE.DirectionalLight(0xb7deff, 2.4);
    rim.position.set(1.9, 0.95, -2.3);
    this.scene.add(sky, sun, fill, rim);
  }

  private gl(): THREE.WebGLRenderer | null {
    if (this.renderer || this.failed) return this.renderer;
    try {
      this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setPixelRatio(1);
      // A room's light to shine in (gold and buckles are metal: without one they'd be black).
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      // The same small environment lights every character preview, including the header portrait.
      const size = loadSettings().performanceMode ? 64 : 256;
      this.scene.environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size }).texture;
      room.dispose();
      this.scene.environmentIntensity = .23;
      pmrem.dispose();
    } catch {
      this.failed = true;
    }
    return this.renderer;
  }

  /** The figure for a look in what it wears (built again only when either changes). */
  private dress(look: CharacterLook, wear: readonly CosmeticDef[], inspect: boolean, distant = false, body?: CharacterMesh): Shown {
    const hat = wear.find((w) => w.slot === 'hat' && w.model);
    const back = wear.find((w) => w.slot === 'back' && w.model);
    const full = underHat(look, hat);
    const key = characterUrl(full);
    if (this.shown?.key === key && (!inspect || this.shown.inspect)) {
      this.shown.wear(hat?.model, back?.model, distant);
      return this.shown;
    }
    this.shown?.dispose();
    const { root, mesh, nodes } = characterScene(body ?? buildCharacter(full, inspect));
    const near = mesh.geometry;
    const far = distantGeometry.get(near);
    const details = mesh.skeleton.bones.filter((b) => b.userData.motion);
    const portrait=characterPortrait(root,nodes,details);
    const rig = new HumanoidRig(root);
    const frame = rig.wearFrame();
    const worn: THREE.Mesh[] = [];
    // Keep the expensive skinned body when just one accessory changes.
    // The anchors can be reused throughout gestures and body rotations.
    const slot = (point: 'hat' | 'back') => {
      let anchor: THREE.Object3D | undefined;
      let current: CosmeticModel | undefined;
      let item: ReturnType<typeof accessory> | undefined;
      let stamp: string | undefined;
      let wasDistant = false;
      return (model?: CosmeticModel, reduced = false) => {
        if (current === model && reduced === wasDistant) return;
        current = model;
        wasDistant = reduced;
        const next = model && JSON.stringify([reduced, model]);
        if (next === stamp) return;
        stamp = next;
        if (item) {
          worn.splice(worn.indexOf(item), 1);
          releaseAccessory(item);
          item = undefined;
        }
        if (!model) return;
        anchor ??= point === 'hat'
          ? wearAnchor(rig, 'head', frame.top, frame.headWidth, false, root)
          : wearAnchor(rig, 'chest', frame.back, frame.bodyWidth, true, root);
        item = accessory(model, reduced);
        anchor.add(item);
        worn.push(item);
      };
    };
    const cap = slot('hat'), bag = slot('back');
    const wearItems = (hat?: CosmeticModel, back?: CosmeticModel, reduced = false) => {
      cap(hat, reduced);
      bag(back, reduced);
    };
    wearItems(hat?.model, back?.model, distant);
    const holder = new THREE.Group();
    holder.add(root);
    this.scene.add(holder);
    this.shown = {
      key,
      holder,
      items: worn,
      wear: wearItems,
      inspect,
      pose: ({ time = 0, pose, distant }) => {
        mesh.geometry = distant && far ? far : near;
        portrait.sample(time,pose);
        return nodes.handR;
      },
      dispose: () => {
        portrait.dispose();
        holder.removeFromParent();
        mesh.skeleton.dispose();
        near.dispose();
        far?.dispose();
        wearItems();
        const mat = mesh.material as THREE.MeshStandardMaterial;
        for (const t of new Set([mat.map, mat.emissiveMap, mat.roughnessMap, mat.metalnessMap])) t?.dispose();
        mat.dispose();
      },
    };
    return this.shown;
  }

  /**
   * Draw a look in what it wears onto `canvas` (its pixel size): the whole figure turned `yaw`
   * (radians; 0 faces us), or (`face`) a portrait of the head.
   */
  draw(canvas: HTMLCanvasElement, look: CharacterLook, wear: readonly CosmeticDef[], opts: ViewOptions = {}) {
    const r = this.gl();
    const ctx = canvas.getContext('2d');
    if (!r || !ctx) return;
    const shown = this.dress(look, wear, !!(opts.inspect || opts.distant), opts.distant, opts.body);
    shown.holder.rotation.y = opts.yaw ?? 0;
    const hand = shown.pose(opts);
    this.light(opts.light);
    const w = canvas.width;
    const h = canvas.height;
    if (r.domElement.width !== w || r.domElement.height !== h) r.setSize(w, h, false);
    const cam = this.camera;
    cam.aspect = w / h;
    // Framed: the head and a hat on it, or the whole figure from its soles to a tall hat.
    const face = opts.face || opts.focus === 'face';
    const hands = opts.focus === 'hands';
    const centre = hands ? hand.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, face ? 1.64 : 1.04, 0);
    if (hands) centre.y -= .025;
    let half = hands ? .28 : face ? .48 : 1.13;
    const item = opts.focus === 'reward' && shown.items[0];
    if (item) {
      const bounds = new THREE.Box3().setFromObject(item);
      bounds.getCenter(centre);
      const size = bounds.getSize(new THREE.Vector3());
      half = Math.max(.42, .76 * size.y, .76 * size.x / cam.aspect);
    } else if (!face && !hands && shown.items.length) {
      const top = new THREE.Box3().setFromObject(shown.items[0]).max.y;
      if (top > 2.02) {
        half += (top - 2.02) * .5;
        centre.y += (top - 2.02) * .5;
      }
    }
    const d = half / Math.tan((cam.fov * Math.PI) / 360);
    cam.position.copy(centre).add(new THREE.Vector3(0, d * (face ? .08 : .12), d));
    cam.lookAt(centre);
    cam.updateProjectionMatrix();
    r.render(this.scene, cam);
    ctx.clearRect(0, 0, w, h);
    if (!face && !hands && !item) {
      // Soft contact on the turntable, projected to the feet. Keep the avatar a single WebGL draw.
      const origin = new THREE.Vector3().project(cam);
      ctx.save();
      ctx.translate(w * .5, (1 - origin.y) * h * .5);
      ctx.scale(h * .24, h * .042);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      shadow.addColorStop(0, 'rgba(3, 9, 24, .64)');
      shadow.addColorStop(1, 'rgba(3, 9, 24, 0)');
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ctx.drawImage(r.domElement, 0, 0);
    let itemTriangles = 0;
    for (const item of shown.items) itemTriangles += (item.geometry.index?.count ?? 0) / 3;
    return { triangles: r.info.render.triangles, draws: r.info.render.calls, itemTriangles };
  }

  private light(mode: ViewOptions['light']) {
    const sun = this.keyLight;
    sun.color.setHex(mode === 'dusk' ? 0xffad62 : mode === 'cool' ? 0x9bccff : 0xffeed7);
    sun.position.set(mode === 'cool' ? 2.4 : -2.4, mode === 'dusk' ? .45 : 2.75, 1.95);
  }

  /** A transparent picture on the same WebGL context as the turntable. */
  drawItem(canvas: HTMLCanvasElement, model: CosmeticModel) {
    const item = accessory(model);
    const group = new THREE.Group();
    group.add(item);
    try {
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 12);
      camera.position.z = 5;
      item.rotation.set(.32, -.47, 0);
      const box = new THREE.Box3().setFromObject(item, true);
      const size = box.getSize(new THREE.Vector3());
      item.position.copy(box.getCenter(new THREE.Vector3())).negate();
      const aspect = canvas.width / canvas.height;
      camera.left = -aspect;
      camera.right = aspect;
      camera.zoom = 1.78 / Math.max(size.x / aspect, size.y, .001);
      camera.updateProjectionMatrix();
      return this.drawObject(canvas, group, camera);
    } finally {
      releaseAccessory(item);
    }
  }

  /** Share the preview context, studio lighting and reflections with model and map inspections. */
  drawObject(canvas: HTMLCanvasElement, object: THREE.Group, camera: THREE.Camera, light?: ViewOptions['light'], scene = this.scene) {
    const r = this.gl();
    const ctx = canvas.getContext('2d');
    if (!r || !ctx) return;
    this.light(light);
    scene.add(object);
    const shadows = r.shadowMap.enabled;
    r.shadowMap.enabled = scene !== this.scene;
    if (this.shown) this.shown.holder.visible = false;
    try {
      const { width, height } = canvas;
      if (r.domElement.width !== width || r.domElement.height !== height) r.setSize(width, height, false);
      r.render(scene, camera);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(r.domElement, 0, 0);
      return { triangles: r.info.render.triangles, draws: r.info.render.calls };
    } finally {
      object.removeFromParent();
      r.shadowMap.enabled = shadows;
      if (this.shown) this.shown.holder.visible = true;
    }
  }

  /** Let the figure go (the locker closed); the renderer stays for next time. */
  release() {
    this.shown?.dispose();
    this.shown = null;
  }
}

/** The page's one view (a renderer's a WebGL context: one will do). */
let view: CharacterView | null = null;
export function characterView(): CharacterView {
  return (view ??= new CharacterView());
}
