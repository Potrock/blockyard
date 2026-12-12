import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { characterView, type ViewOptions } from '../ui/characterview';
import { characterScene } from '../client/character';
import { buildCharacter } from '../character/build';
import { castLook, assetModel, type SceneObject } from '../api/scene';
import { layout, type Project } from './project';

export const colors: Record<string, number> = {
  yellow_concrete: 0xf5b534,
  black_concrete: 0x232635,
  gray_concrete: 0x495267,
  light_gray_concrete: 0xb2bbcb,
  white_concrete: 0xf5f4ed,
  light_blue_concrete: 0x94dfe5,
  cyan_concrete: 0x286376,
  blue_concrete: 0x2b54a0,
  purple_concrete: 0x6547a9,
  orange_concrete: 0xfa702c,
  red_concrete: 0xd33933,
  green_concrete: 0x349867,
  lime_concrete: 0x8ccc37,
  neon_red: 0xff3d59,
  neon_yellow: 0xffec81,
  neon_cyan: 0x64f6ed,
  green_wool: 0x329e68,
  blue_wool: 0x4577ec,
  red_wool: 0xe9613e,
  stone_bricks: 0x616885,
  oak_leaves: 0x30985a,
  oak_log: 0x704020,
  grass_block: 0x74bb51,
  birch_planks: 0xfbd89a,
  white_wool: 0xe6ece7,
  obsidian: 0x342d60,
  oak_planks: 0xc08a55,
  end_stone: 0xeabb7d,
  glowstone: 0xffda65,
};

export type Light = ViewOptions['light'];

/** Grouped by finish. Blocks covered by a later fill (for instance a checkpoint) appear once. */
export function mapModel(p: Project, lean = false) {
  const root = new THREE.Group();
  const { boxes, points } = layout(p);
  const cells = new Map<string, [number, number, number, number]>();
  const add = (x: number, y: number, z: number, color: number) => cells.set([x, y, z].join(','), [x, y, z, color]);
  for (const [x, y, z, w, h, d, block] of boxes) {
    for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) for (let j = y; j < y + h; j++) add(i, j, k, colors[block]);
  }
  const geo = lean ? new THREE.BoxGeometry(0.998, 0.998, 0.998) : new RoundedBoxGeometry(0.998, 0.998, 0.998, 1, 0.04);
  const blocks = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.82 }), cells.size);
  const mat = new THREE.Matrix4();
  const tint = new THREE.Color();
  let n = 0;
  for (const [x, y, z, c] of cells.values()) {
    blocks.setMatrixAt(n, mat.makeTranslation(x, y - 70, z));
    blocks.setColorAt(n++, tint.setHex(c).multiplyScalar(1 - (Math.abs(x * 11 + y * 7 + z * 29) % 5) * 0.035));
  }
  root.add(blocks);

  // Floating markers show the objective and spawn in the overview.
  const gem = new THREE.OctahedronGeometry(0.67);
  const target = new THREE.MeshStandardMaterial({ color: 0xffcd49, emissive: 0xff920a, emissiveIntensity: 0.5 });
  const start = new THREE.MeshStandardMaterial({ color: 0x59ffff, emissive: 0x149cdd });
  const tokens: THREE.Mesh[] = [new THREE.Mesh(gem, start)];
  if (p.template === 'hunt') {
    const red = new THREE.MeshStandardMaterial({ color: 0xff3f72, emissive: 0x8c0a40 });
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.62);
    for (const [x, y] of [
      [-0.74, 0.08],
      [-0.74, 0.43],
      [-0.39, 0.64],
      [0, 0.4],
      [0.39, 0.64],
      [0.74, 0.43],
      [0.74, 0.08],
      [0, -0.62],
    ])
      heart.lineTo(x, y);
    const shape = new THREE.ExtrudeGeometry(heart, { depth: 0.23, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    for (const [x, z] of points) {
      const marker = new THREE.Mesh(shape, red);
      marker.position.set(x, 0, z);
      tokens.push(marker);
    }
  } else {
    for (const [x, z] of points) {
      const marker = new THREE.Mesh(gem, target);
      marker.position.set(x, 0, z);
      tokens.push(marker);
    }
  }
  for (const token of tokens) root.add(token);
  const stage = new Stage(root);
  for (const o of p.scene) stage.addObject(o);
  if (p.scene.length) stage.fit();

  stage.motion = (time) => {
    tokens.forEach((token, i) => {
      token.position.y = 0.96 + 0.14 * Math.sin(i * 0.85 + time * 2);
      token.rotation.y = p.template === 'hunt' && i ? 0.47 * Math.sin(i + time) : time * 1.5;
    });
  };
  return stage;
}

/** A local, self-contained GLB. The preview never resolves a model's external URLs. */
export async function inspectModel(file: File) {
  if (!/\.glb$/i.test(file.name) || file.size > 16 * 1024 * 1024) throw new Error('Choose a self-contained GLB up to 16 MB.');
  const data = await file.arrayBuffer();
  if (data.byteLength < 20 || new DataView(data).getUint32(0, true) !== 0x46546c67) throw new Error('This file is not a GLB.');
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:') && !url.startsWith('data:')) throw new Error('Embed all images and buffers in your GLB.');
    return url;
  });
  const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
  const holder = new THREE.Group();
  holder.add(gltf.scene);
  return new Stage(holder, gltf.animations);
}

export class Stage {
  private cam = new THREE.OrthographicCamera();
  private centre = new THREE.Vector3();
  private radius = 1;
  private mixer: THREE.AnimationMixer;
  private last = 0;
  private action?: THREE.AnimationAction;
  motion?: (clock: number) => void;
  materials = new Set<THREE.Material>();
  constructor(
    private model: THREE.Group,
    readonly clips: THREE.AnimationClip[] = [],
  ) {
    const bounds = new THREE.Box3().setFromObject(model);
    bounds.getCenter(this.centre);
    this.radius = Math.max(0.001, bounds.getSize(new THREE.Vector3()).length() * 0.5);
    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) for (const material of Array.isArray(m.material) ? m.material : [m.material]) this.materials.add(material);
    });
    this.mixer = new THREE.AnimationMixer(model);
    this.play(0);
  }

  private objects = new Map<string, THREE.Object3D>();
  private effects: Array<(time: number) => void> = [];
  private actors: THREE.AnimationMixer[] = [];
  fit() {
    const bounds = new THREE.Box3().setFromObject(this.model);
    bounds.getCenter(this.centre);
    this.radius = Math.max(0.01, bounds.getSize(new THREE.Vector3()).length() * 0.5);
  }
  private selection?: THREE.BoxHelper;

  addObject(o: SceneObject) {
    const look = castLook(o.asset);
    if (look) {
      const { root, mesh, gltf } = characterScene(buildCharacter(look));
      mesh.userData.key = o.id;
      this.model.add(root);
      this.materials.add(mesh.material as THREE.Material);
      this.objects.set(o.id, root);
      if (o.components.some((c) => c.type === 'Greet')) {
        const mixer = new THREE.AnimationMixer(root);
        const wave = mixer.clipAction(gltf.animations.find((c) => c.name === 'wave')!);
        wave.play();
        this.actors.push(mixer);
      }
      this.pose(o);
      return;
    }
    const { w, d, pieces, unit } = assetModel(o.asset);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, pieces.length);
    pieces.forEach(([x, y, z, a, b, c, block], i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(a, b, c).setPosition(x + (a - w) / 2, y + b / 2, z + (c - d) / 2));
      mesh.setColorAt(i, new THREE.Color(colors[block]));
    });
    this.materials.add(material);
    this.model.add(mesh);
    mesh.userData.key = o.id;
    mesh.userData.unit = unit;
    this.objects.set(o.id, mesh);
    const spin = o.components.find((c) => c.type === 'Spin')?.value;
    const lift = o.components.find((c) => c.type === 'Lift')?.value;
    if (spin || lift)
      this.effects.push((time) => {
        if (spin) mesh.rotation.y = ((o.yaw + spin * time) * Math.PI) / 180;
        if (lift) mesh.position.y = o.y - 70.5 + (lift * (1 - Math.cos((time * Math.PI) / 2))) / 2;
      });
    this.pose(o);
  }

  pose(o: SceneObject) {
    const mesh = this.objects.get(o.id)!;
    mesh.position.set(o.x - 0.5, o.y - 70.5, o.z - 0.5);
    mesh.rotation.y = (o.yaw * Math.PI) / 180;
    mesh.scale.setScalar(o.scale * (mesh.userData.unit ?? 1));
    mesh.updateMatrixWorld();
    this.selection?.update();
  }

  highlight(id?: string) {
    if (this.selection) {
      this.model.remove(this.selection);
      this.selection.dispose();
      this.selection = undefined;
    }
    const mesh = id && this.objects.get(id);
    if (mesh) {
      const box = (this.selection = new THREE.BoxHelper(mesh, 0x8edfff));
      box.material.depthTest = false;
      box.renderOrder = 10;
      this.model.add(box);
    }
  }

  aim(o?: SceneObject) {
    this.centre.set(o ? o.x - 0.5 : 0, o ? o.y - 70 : 0, o ? o.z - 0.5 : 0);
    return Math.min(6, Math.max(1, this.radius / 6));
  }

  copyView(old: Stage) {
    this.centre.copy(old.centre);
  }

  pointer(event: PointerEvent) {
    const bounds = (event.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2),
      this.cam,
    );
    return {
      pick: () => ray.intersectObjects([...this.objects.values()], true)[0]?.object.userData.key as string | undefined,
      plane: (y: number) => ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 70.5 - y), new THREE.Vector3()),
    };
  }

  play(i: number) {
    this.action?.stop();
    this.action = this.clips[i] ? this.mixer.clipAction(this.clips[i]).play() : undefined;
  }

  get duration() {
    return this.action?.getClip().duration ?? 0;
  }

  get time() {
    return this.action?.time ?? 0;
  }

  seek(time: number) {
    if (!this.action) return;
    // Looping actions wrap at the duration. Keep the last sample visible at the right edge.
    this.action.time = Math.min(time, Math.max(0, this.duration - 1e-6));
    this.mixer.update(0);
  }

  draw(
    canvas: HTMLCanvasElement,
    yaw: number,
    pitch: number,
    zoom: number,
    light: Light,
    time: number,
    gpu?: Awaited<ReturnType<typeof import('./gpu').studioGPU>>,
  ) {
    this.motion?.(time);
    for (const effect of this.effects) effect(time);
    if (this.effects.length) this.selection?.update();
    for (const actor of this.actors) actor.setTime(Math.min(1.35, time % 4));
    this.mixer.update(Math.max(0, Math.min(0.1, time - this.last)));
    this.last = time;
    const cam = this.cam;
    const aspect = canvas.width / canvas.height;
    const half = (this.radius * 1.1) / (zoom * Math.min(1, aspect));
    cam.top = half;
    cam.bottom = -half;
    cam.right = half * aspect;
    cam.left = -cam.right;
    cam.near = 0.001 * this.radius;
    cam.far = 8 * this.radius;
    cam.position.setFromSphericalCoords(this.radius * 3, Math.PI / 2 - pitch, -yaw).add(this.centre);
    cam.lookAt(this.centre);
    if (!gpu) cam.coordinateSystem = THREE.WebGLCoordinateSystem;
    cam.updateProjectionMatrix();
    if (gpu) return gpu.draw(canvas, this.model, cam, light);
    return characterView().drawObject(canvas, this.model, cam, light);
  }

  dispose() {
    this.highlight();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    for (const actor of this.actors) {
      actor.stopAllAction();
      actor.uncacheRoot(actor.getRoot());
    }
    for (const material of this.materials) {
      for (const v of Object.values(material)) if (v instanceof THREE.Texture) v.dispose();
      material.dispose();
    }
    this.model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton.dispose();
    });
  }
}
