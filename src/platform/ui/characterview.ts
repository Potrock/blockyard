import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CosmeticDef } from '../api/types';
import { buildCharacter } from '../character/build';
import { characterUrl, type CharacterLook } from '../character/look';
import { animateDetails, characterScene, distantGeometry } from '../client/character';
import { HumanoidRig, wearAnchor } from '../client/humanoid';
import { cosmeticLook } from '../render/cosmetics';
import { loadSettings } from '../settings';

export interface ViewOptions {
  yaw?: number;
  face?: boolean;
  focus?: 'body' | 'face' | 'hands';
  pose?: string;
  time?: number;
  light?: 'day' | 'dusk' | 'cool';
  distant?: boolean;
  inspect?: boolean;
}

/** A figure made for the view, and how to let it go. */
interface Shown {
  key: string;
  holder: THREE.Group;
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
  private dress(look: CharacterLook, wear: readonly CosmeticDef[], inspect: boolean): Shown {
    const hat = wear.find((w) => w.slot === 'hat' && w.model);
    const back = wear.find((w) => w.slot === 'back' && w.model);
    const full: CharacterLook = { ...look, ...(hat ? { hatHair: true, hat: 'none' } : {}) };
    const key = `${characterUrl(full)}|${JSON.stringify(hat?.model ?? null)}|${JSON.stringify(back?.model ?? null)}`;
    if (this.shown?.key === key && (!inspect || this.shown.inspect)) return this.shown;
    this.shown?.dispose();
    const { root, mesh, nodes, gltf } = characterScene(buildCharacter(full, inspect));
    const near = mesh.geometry;
    const far = distantGeometry.get(near);
    const details = mesh.skeleton.bones.filter((b) => b.userData.motion);
    const mixer = new THREE.AnimationMixer(root);
    let action: THREE.AnimationAction | null = null;
    const rig = new HumanoidRig(root);
    const frame = rig.wearFrame();
    const worn: THREE.Mesh[] = [];
    for (const [def, point] of [[hat, 'hat'], [back, 'back']] as const) {
      if (!def?.model) continue;
      const l = cosmeticLook(def.model);
      // (Its glowing boxes glow their own colour.)
      const glow = (l.emissive as THREE.DataTexture).image.data as Uint8Array;
      const albedo = (l.albedo as THREE.DataTexture).image.data as Uint8Array;
      const lit = new Uint8Array(glow.length);
      for (let i = 0; i < glow.length; i += 4) if (glow[i]) lit.set([albedo[i], albedo[i + 1], albedo[i + 2], 255], i);
      const image = (l.albedo as THREE.DataTexture).image;
      const emissive = new THREE.DataTexture(lit, image.width, image.height);
      emissive.colorSpace = THREE.SRGBColorSpace;
      emissive.needsUpdate = true;
      const m = new THREE.Mesh(l.geometry, new THREE.MeshStandardMaterial({ map: l.albedo, emissiveMap: emissive, emissive: 0xffffff, roughness: 0.8 }));
      const anchor = point === 'hat' ? wearAnchor(rig, 'head', frame.top, frame.headWidth, false, root) : wearAnchor(rig, 'chest', frame.back, frame.bodyWidth, true, root);
      anchor.add(m);
      worn.push(m);
    }
    const holder = new THREE.Group();
    holder.add(root);
    this.scene.add(holder);
    this.shown = {
      key,
      holder,
      inspect,
      pose: ({ time = 0, pose, distant }) => {
        mesh.geometry = distant && far ? far : near;
        const clip = gltf.animations.find((a) => a.name === pose);
        if (action?.getClip() !== clip) {
          action?.stop();
          action = clip ? mixer.clipAction(clip).play() : null;
        }
        // Keep the same breathing and relaxed wrists between poses.
        nodes.chest.rotation.set(0.015 * Math.sin(time * 2.6), 0, 0);
        nodes.upperArmR.rotation.set(-0.09, 0.14, -0.17);
        nodes.upperArmL.rotation.set(0.13, -0.13, 0.16);
        nodes.lowerArmR.rotation.set(-0.31, 0, 0.09);
        nodes.lowerArmL.rotation.set(-0.24, 0, -0.09);
        nodes.upperLegL.rotation.set(0.03, 0.12, 0.045);
        nodes.upperLegR.rotation.set(-0.03, -0.15, -0.045);
        nodes.head.rotation.set(0, 0.053 * Math.sin(time * 1.3), 0.035);
        if (action && clip) {
          const t = time % (clip.duration + .6);
          mixer.setTime(t < clip.duration ? t : 0);
        }
        animateDetails(details,time,0,0,false,pose==='victory'||pose==='wave'?1:pose==='standoff'?-1:0);
        return nodes.handR;
      },
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
        holder.removeFromParent();
        mesh.skeleton.dispose();
        near.dispose();
        far?.dispose();
        for (const m of [mesh, ...worn]) {
          const mat = m.material as THREE.MeshStandardMaterial;
          for (const t of new Set([mat.map, mat.emissiveMap, mat.roughnessMap, mat.metalnessMap])) t?.dispose();
          mat.dispose();
        }
        for (const m of worn) m.geometry.dispose();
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
    const shown = this.dress(look, wear, !!(opts.inspect || opts.distant));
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
    const half = hands ? .28 : face ? .48 : 1.13;
    const d = half / Math.tan((cam.fov * Math.PI) / 360);
    cam.position.copy(centre).add(new THREE.Vector3(0, d * (face ? .08 : .12), d));
    cam.lookAt(centre);
    cam.updateProjectionMatrix();
    r.render(this.scene, cam);
    ctx.clearRect(0, 0, w, h);
    if (!face && !hands) {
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
    return { triangles: r.info.render.triangles, draws: r.info.render.calls };
  }

  private light(mode: ViewOptions['light']) {
    const sun = this.keyLight;
    sun.color.setHex(mode === 'dusk' ? 0xffad62 : mode === 'cool' ? 0x9bccff : 0xffeed7);
    sun.position.set(mode === 'cool' ? 2.4 : -2.4, mode === 'dusk' ? .45 : 2.75, 1.95);
  }

  /** Share the preview context, studio lighting and reflections with model and map inspections. */
  drawObject(canvas: HTMLCanvasElement, object: THREE.Group, camera: THREE.Camera, light?: ViewOptions['light']) {
    const r = this.gl();
    const ctx = canvas.getContext('2d');
    if (!r || !ctx) return;
    this.light(light);
    this.scene.add(object);
    if (this.shown) this.shown.holder.visible = false;
    try {
      const { width, height } = canvas;
      if (r.domElement.width !== width || r.domElement.height !== height) r.setSize(width, height, false);
      r.render(this.scene, camera);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(r.domElement, 0, 0);
      return { triangles: r.info.render.triangles, draws: r.info.render.calls };
    } finally {
      object.removeFromParent();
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
