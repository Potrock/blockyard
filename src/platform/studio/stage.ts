import * as THREE from 'three';
import { gltfLoader } from '../client/gltf-loader';
import { studioGround } from './terrain';
import { stageMarkers } from './markers';
import { floorOf, StageShadows, type Ground } from './shadows';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { characterView, type ViewOptions } from '../ui/characterview';
import { characterScene } from '../client/character';
import { buildCharacter } from '../character/build';
import { castLook, assetModel, type SceneObject } from '../api/scene';
import { findModel, type PackModel } from '../api/asset-pack';
import { actorIdle } from '../api/actors';
import { decodeGlb } from '../api/pack-glb';
import { islandPlan, islandFinish } from './isles';
import { islandStart } from '../art/coast';
import { landscapeBackdrop, landscapeHeight, landscapeScenery, landscapeStart } from '../art/landscape';
import { inside, seaSurface, landRadius, landSide, pointOfCell } from '../art/landscape/settings';
import { landscapeTiles } from '../art/landscape/paint';
import { islandStage } from './island-stage';
import { courseTiles, courseScenery, courseStart, type CourseProp } from '../art/courses';
import { PlayerView, PreviewWorld } from './player-view';
import { sculpt } from '../client/sculpt';
import { layout, themes, type Project } from './project';

import { colors } from '../api/materials';
export { colors };

export type Light = ViewOptions['light'];

/** Map and author-placed objects use the same transforms as the running game. */
export function mapModel(p: Project, lean = false, redraw?: () => void) {
  // A worker may be unavailable and the fallback can finish before construction.
  let current:Stage|undefined;
  const invalidate = redraw && (()=>{ current?.changed(); redraw(); });
  const root = new THREE.Group();
  const plan = layout(p);
  const { boxes, points } = plan;
  const course = 'kind' in plan ? plan : null;
  const islands = p.template === 'isles' ? islandStage(islandPlan(p),islandFinish(p),lean,invalidate) : undefined;
  const land='landscape' in plan?plan.landscape:undefined;
  const ground=land?(x:number,z:number)=> inside(Math.floor(x),Math.floor(z))?Math.max(seaSurface,landscapeHeight(land.ground,x,z)):-Infinity:undefined;
  if(land && ground){
    const heights=new Uint8Array(landSide*landSide);
    for(let i=0;i<heights.length;i++){
      const {x,z}=pointOfCell(i);
      heights[i]=ground(x,z);
    }
    root.add(studioGround([...boxes,...land.grove.pieces,...land.buildings.blocks.filter(b=>b[6]!=='vale_frame')],lean,invalidate,landscapeTiles(land.colors),{radius:landRadius,heights}));
  }
  else if (islands) root.add(islands.mesh);
  else root.add(studioGround(boxes, lean, invalidate, course ? courseTiles(course) : undefined));

  const animate = stageMarkers(root, p.template, points,land?{...land.settings.spawn,y:Math.floor(land.spawn.y)}:undefined);
  // The first object needs support data even when there are no footprints.
  const support = ground ?? islands?.ground ?? floorOf(boxes);
  const shadows = (p.scene.length || p.template === 'hunt') ?
    new StageShadows(support, p.scene.length, p.template === 'hunt' ? points : [], root) : undefined;
  const stage = current = new Stage(root, [], invalidate, shadows, support);
  // Leave room for players to approach collectibles and checkpoints.
  for(const [x,z] of points)stage.obstacles.push({x:x+.5,y:p.template==='isles'?65:70,z:z+.5,radius:1.05});
  stage.lean = lean;
  const start = land ? landscapeStart(land) : islands ? islandStart() : course ? courseStart(course.kind) : {spawn:{x:.5,y:70.1,z:.5}};
  stage.player = new PlayerView(start, land?.settings.time ?? course?.options.time ?? themes[p.theme].time, land && landscapeBackdrop(land));
  for (const o of p.scene) stage.addObject(o, p.packs);
  if (p.scene.length) stage.fit();
  if (course) stage.dress(courseScenery(course));
  if (land) stage.dress(landscapeScenery(land));
  if (islands) stage.extraScenery = islands.scenery;

  stage.motion = animate;
  return stage;
}

/** A local, self-contained GLB. The preview never resolves a model's external URLs. */
export async function inspectModel(file: File) {
  if (!/\.glb$/i.test(file.name) || file.size > 16 * 1024 * 1024) throw new Error('Choose a self-contained GLB up to 16 MB.');
  const data = await file.arrayBuffer();
  if (data.byteLength < 20 || new DataView(data).getUint32(0, true) !== 0x46546c67) throw new Error('This file is not a GLB.');
  const { scene, animations } = await parseModel(data);
  return new Stage(new THREE.Group().add(scene), animations);
}

export async function parseModel(data: ArrayBuffer) {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:') && !url.startsWith('data:')) throw new Error('Embed all images and buffers in your GLB.');
    return url;
  });
  const gltf = await gltfLoader(manager).parseAsync(data, '');
  if (!gltf.scene) throw Error('This GLB has no scene to show.');
  return gltf;
}

/** Use the inspector's lights and shared WebGL context. A late result must not repaint
 * a canvas that has since been assigned a different model or camera angle. */
const requests = new WeakMap<HTMLCanvasElement, symbol>();
export async function drawModel(canvas: HTMLCanvasElement, model: PackModel, view: 'iso' | 'front' | 'back' = 'iso') {
  const request = Symbol();
  requests.set(canvas, request);
  const { scene, animations } = await parseModel(decodeGlb(model.glb).buffer);
  const stage = new Stage(new THREE.Group().add(scene), animations);
  try {
    if (requests.get(canvas) !== request) return;
    stage.play(animations.findIndex((clip) => clip.name === model.animation));
    stage.seek(0.15);
    stage.fit();
    const yaw = view === 'iso' ? -Math.PI / 5 : view === 'back' ? Math.PI : 0;
    return stage.draw(canvas, yaw, view === 'iso' ? Math.PI / 7 : 0, 1, 'day', 0);
  } finally {
    stage.dispose();
  }
}

function collectMaterials(obj: THREE.Object3D, materials: Set<THREE.Material>) {
  const mat = (obj as THREE.Mesh).material;
  if (Array.isArray(mat)) for (const m of mat) materials.add(m);
  else if (mat) materials.add(mat);
}

/** Duplicated placements share textures and geometry. Release each once, including
 * image bitmaps retained outside the GPU by glTF's image decoder. */
function release(root: THREE.Object3D) {
  const geometry = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    collectMaterials(obj, materials);
    if (mesh.geometry) geometry.add(mesh.geometry);
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (mesh as THREE.SkinnedMesh).skeleton.dispose();
  });
  for (const geo of geometry) geo.dispose();
  for (const material of materials) {
    for (const v of Object.values(material)) if (v instanceof THREE.Texture) textures.add(v);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

export class Stage {
  private cam = new THREE.OrthographicCamera();
  private centre = new THREE.Vector3();
  private radius = 1;
  private mixer: THREE.AnimationMixer;
  private last = 0;
  private action?: THREE.AnimationAction;
  motion?: (clock: number, player?: boolean) => void;
  player?: PlayerView;
  lean = false;
  private environment?: PreviewWorld;
  changed(){ this.environment?.dirty(); }
  private farProps: CourseProp[] = [];
  extraScenery?: () => CourseProp[];
  private distantEffects: Array<(time: number) => void> = [];
  private activeCamera: THREE.Camera = this.cam;
  materials = new Set<THREE.Material>();
  constructor(
    private model: THREE.Group,
    readonly clips: THREE.AnimationClip[] = [],
    private invalidate?: () => void,
    private shadows?: StageShadows,
    private support?: Ground,
  ) {
    const bounds = new THREE.Box3().setFromObject(model);
    bounds.getCenter(this.centre);
    this.radius = Math.max(0.001, bounds.getSize(new THREE.Vector3()).length() * 0.5);
    model.traverse((obj) => collectMaterials(obj, this.materials));
    this.mixer = new THREE.AnimationMixer(model);
    this.play(0);
  }

  private objects = new Map<string, THREE.Object3D>();
  private effects: Array<(time: number) => void> = [];
  private actors: THREE.AnimationMixer[] = [];
  private models = new Map<PackModel, ReturnType<typeof parseModel>>();
  private disposed = false;
  private lifetime = new AbortController();
  private pending = 0;
  private framing = true;
  private objectsOnly = false;
  fit(objectsOnly = this.objectsOnly) {
    this.objectsOnly = objectsOnly;
    const bounds = new THREE.Box3();
    if (objectsOnly) {
      for (const mesh of this.objects.values()) bounds.expandByObject(mesh);
    } else bounds.setFromObject(this.model);
    bounds.getCenter(this.centre);
    this.radius = Math.max(0.01, bounds.getSize(new THREE.Vector3()).length() * 0.5);
  }
  private selection?: THREE.Box3Helper;
  private selected: string[] = [];

  /** Keep the editor framed on the playable part of the game. The scenery and
   * tiles share game coordinates, shifted to the centre of Studio's origin cell. */
  readonly obstacles: Array<{x:number;y:number;z:number;radius:number}> = [];
  dress(props: CourseProp[], distant?: THREE.Group) {
    const groups = new Map<string, CourseProp[]>();
    for (const p of props) {
      if (p.backdrop && !distant) {
        this.farProps.push(p);
        continue;
      }
      if (!distant) this.obstacles.push({x:p.x,y:p.y,z:p.z,radius:Math.min(2.3,p.scale*(p.name==='flowers'?.55:1.2))});
      const group = groups.get(p.name) ?? [];
      group.push(p);
      groups.set(p.name,group);
    }
    for (const group of groups.values()) {
      this.pending++;
      void sculpt(group[0].make(), this.lifetime.signal).then(data=>{
        if (!data || this.disposed) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
        geo.setAttribute('normal',new THREE.BufferAttribute(data.normals,3));
        geo.setAttribute('uv',new THREE.BufferAttribute(data.uvs,2));
        geo.setIndex(new THREE.BufferAttribute(data.indices,1));
        const map = new THREE.DataTexture(data.pixels,data.width,data.height);
        map.colorSpace=THREE.SRGBColorSpace;
        map.magFilter=map.minFilter=THREE.LinearFilter;
        map.needsUpdate=true;
        const material = new THREE.MeshStandardMaterial({map,roughness:.81});
        this.materials.add(material);
        const mesh=new THREE.InstancedMesh(geo,material,group.length);
        mesh.receiveShadow=true;
        mesh.castShadow=!group.some(p=>p.motion);
        const pose=new THREE.Matrix4(),scale=new THREE.Vector3(),spin=new THREE.Matrix4();
        const update=(time:number)=>{
          group.forEach((p,i)=>{
            const lift=p.motion==='bob' ? .45*Math.sin(time*.47+p.x*.49) : 0;
            pose.makeRotationY(p.yaw);
            if (p.motion) pose.multiply(spin.makeRotationZ(p.motion==='turn'?-.38*time:.041*Math.sin(time*.61+p.z)));
            pose.scale(scale.setScalar(p.scale)).setPosition(p.x-.5,p.y-70.5+lift,p.z-.5);
            mesh.setMatrixAt(i,pose);
          });
          mesh.instanceMatrix.needsUpdate=true;
        };
        if(group.some(p=>p.motion)){
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled=false;
          (distant?this.distantEffects:this.effects).push(update);
        }
        update(0);
        (distant??this.model).add(mesh);
        this.invalidate?.();
      }).catch(e=>{ if (!this.disposed) console.warn('Failed to draw '+group[0].name,e); })
        .finally(()=>{this.pending--;});
    }
  }

  /** Common edits don't change the model, materials or animations. Keep the land and
   * meshes resident while moving, rotating, scaling, undoing or redoing placements. */
  reposition(old: SceneObject[], next: SceneObject[]) {
    if (old.length !== next.length || next.some((o, i) => old[i].id !== o.id || old[i].asset !== o.asset ||
        JSON.stringify(old[i].actor?.look)!==JSON.stringify(o.actor?.look) ||
        JSON.stringify(old[i].actor?.model?.clips)!==JSON.stringify(o.actor?.model?.clips) ||
        JSON.stringify(old[i].components) !== JSON.stringify(o.components))) return false;
    for (const [i, o] of next.entries()) {
      const a = old[i];
      if (a.x !== o.x || a.y !== o.y || a.z !== o.z || a.scale !== o.scale || a.yaw !== o.yaw) this.pose(o, false);
    }
    this.updateSelection();
    return true;
  }

  addObject(o: SceneObject, packs?: Project['packs']) {
    const file = findModel(packs ?? [], o.asset);
    if (file) {
      // Keep this placement editable while its model is being decoded.
      const holder = new THREE.Group();
      this.place(o, holder);
      this.pending++;
      void this.loadObject(file, holder, o.id,actorIdle(o.actor,file.animation)).finally(()=>{this.pending--;});
      return;
    }
    const look = castLook(o.asset,o.actor);
    if (look) {
      const { root, mesh, gltf } = characterScene(buildCharacter(look));
      mesh.receiveShadow=true;
      mesh.userData.key = o.id;
      this.model.add(root);
      this.materials.add(mesh.material as THREE.Material);
      this.objects.set(o.id, root);
      if (o.components.some((c) => c.type === 'Greet')) {
        this.animate(root, gltf.animations.find((c) => c.name === 'wave')!, true);
      }
      this.pose(o);
      return;
    }
    const { w, d, pieces, unit } = assetModel(o.asset, packs);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, pieces.length);
    mesh.receiveShadow=true;
    mesh.castShadow=!o.components.some(c=>c.type==='Lift'||c.type==='Spin');
    pieces.forEach(([x, y, z, a, b, c, block], i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(a, b, c).setPosition(x + (a - w) / 2, y + b / 2, z + (c - d) / 2));
      mesh.setColorAt(i, new THREE.Color(colors[block]));
    });
    this.materials.add(material);
    mesh.userData.unit = unit;
    mesh.userData.width = w * unit;
    mesh.userData.depth = d * unit;
    this.place(o, mesh);
  }

  private animate(root: THREE.Object3D, clip: THREE.AnimationClip, wave = false) {
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    this.actors.push(mixer);
    this.effects.push((time) => mixer.setTime(wave ? Math.min(1.35, time % 4) : time));
  }

  private async loadObject(file: PackModel, holder: THREE.Group, id: string, idle?:string) {
    const cached = this.models.get(file);
    try {
      const pending = cached ?? parseModel(decodeGlb(file.glb).buffer);
      if (!cached) this.models.set(file, pending);
      const { scene, animations } = await pending;
      if (this.disposed) {
        if (!cached) release(scene);
        return;
      }
      const instance = cached ? cloneSkinned(scene) : scene;
      instance.traverse((obj) => {
        obj.userData.key = id;
        obj.receiveShadow = true;
        collectMaterials(obj, this.materials);
      });
      holder.add(instance);
      const clip = animations.find((c) => c.name === idle);
      if (clip) this.animate(instance, clip);
    } catch (error) {
      if (this.disposed) return;
      // Keep a broken import selectable for replacement or removal.
      if (!cached) console.warn('Unable to show ' + file.name, error);
      const failed = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: 0xff7859, wireframe: true }));
      failed.userData.key = id;
      holder.add(failed);
    }
    if (this.framing) this.fit();
    this.updateSelection();
    this.invalidate?.();
  }

  private place(o: SceneObject, mesh: THREE.Object3D) {
    this.model.add(mesh);
    mesh.userData.key = o.id;
    this.objects.set(o.id, mesh);
    const spin = o.components.find((c) => c.type === 'Spin')?.value;
    const lift = o.components.find((c) => c.type === 'Lift')?.value;
    if (spin || lift)
      this.effects.push((time) => {
        if (spin) mesh.rotation.y = ((mesh.userData.yaw + spin * time) * Math.PI) / 180;
        if (lift) mesh.position.y = mesh.userData.y - 70.5 + (lift * (1 - Math.cos((time * Math.PI) / 2))) / 2;
      });
    this.pose(o);
  }

  ground(o: Pick<SceneObject,'x'|'y'|'z'>) {
    const floor=this.support??this.shadows?.ground;
    if(!floor)return -Infinity;
    const height = floor(o.x, o.z, o.y + .05);
    return Number.isFinite(height) ? height : floor(o.x, o.z);
  }

  pose(o: SceneObject, refresh = true) {
    const mesh = this.objects.get(o.id)!;
    this.changed();
    mesh.userData.yaw = o.yaw;
    mesh.userData.y = o.y;
    this.shadows?.update(o, mesh.userData.width, mesh.userData.depth);
    mesh.position.set(o.x - 0.5, o.y - 70.5, o.z - 0.5);
    mesh.rotation.y = (o.yaw * Math.PI) / 180;
    mesh.scale.setScalar(o.scale * (mesh.userData.unit ?? 1));
    mesh.updateMatrixWorld();
    if (refresh) this.updateSelection();
  }

  private updateSelection() {
    if (!this.selection) return;
    const { box } = this.selection;
    box.makeEmpty();
    for (const id of this.selected) {
      const mesh = this.objects.get(id);
      if (mesh) box.expandByObject(mesh);
    }
    this.selection.visible = !box.isEmpty();
  }

  highlight(keys?: string | string[]) {
    const ids = typeof keys === 'string' ? [keys] : keys ?? [];
    if (ids.length === this.selected.length && ids.every((id, i) => id === this.selected[i])) return;
    this.selected = ids;
    if (!ids.length) {
      if (this.selection) {
        this.model.remove(this.selection);
        this.selection.dispose();
        this.selection = undefined;
      }
      return;
    }
    if (!this.selection) {
      const box = (this.selection = new THREE.Box3Helper(new THREE.Box3(), 0x8edfff));
      (box.material as THREE.LineBasicMaterial).depthTest = false;
      box.renderOrder = 10;
      this.model.add(box);
    }
    this.updateSelection();
  }

  aim(o?: Pick<SceneObject, 'x' | 'y' | 'z'>, halfWidth = 6) {
    this.framing = false;
    this.centre.set(o ? o.x - 0.5 : 0, o ? o.y - 70 : 0, o ? o.z - 0.5 : 0);
    return Math.min(54, Math.max(1, this.radius / halfWidth));
  }

  copyView(old: Stage, keepScale = false) {
    this.framing = false;
    this.centre.copy(old.centre);
    if(old.player)this.player?.copy(old.player);
    if (keepScale) this.radius = old.radius;
  }

  /** Frame the playable area independently of props placed outside the course. */
  frameTiles(x: number, z: number, halfHeight: number, aspect: number) {
    this.framing = false;
    this.centre.set(x, -0.5, z);
    return (this.radius * 1.1) / (halfHeight * Math.min(1, aspect));
  }

  projectTile(x: number, z: number) {
    const v = new THREE.Vector3(x, -0.5, z).project(this.cam);
    return { left: (v.x + 1) / 2, top: (1 - v.y) / 2 };
  }

  pointer(event: PointerEvent, target = event.currentTarget as Element) {
    const bounds = target.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((event.clientY - bounds.top) / bounds.height) * 2),
      this.activeCamera,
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

  private surroundings() {
    if(!this.environment) {
      this.environment = new PreviewWorld(this.lean, this.player?.backdrop);
      this.dress(this.extraScenery?.()??this.farProps,this.environment.distant);
      this.farProps=[];
      this.extraScenery=undefined;
    }
    return this.environment;
  }

  /** Cover capture can be requested before a large landscape or the first
   * frame has arrived. Keep the compose dialog open instead of saving a void. */
  async prepareCapture(player:boolean) {
    if(player)this.surroundings();
    const end=performance.now()+8000;
    while(!this.disposed){
      if(!this.pending && !this.model.children.some(o=>o.userData.buildingTerrain))return;
      if(performance.now()>end)throw Error('The scene is still loading. Try Use 3D view again in a moment.');
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    throw Error('The scene changed. Reopen the cover editor.');
  }

  draw(
    canvas: HTMLCanvasElement,
    yaw: number,
    pitch: number,
    zoom: number,
    light: Light,
    time: number,
    gpu?: Awaited<ReturnType<typeof import('./gpu').studioGPU>>,
    player = false,
  ) {
    this.motion?.(time, player);
    for (const effect of this.effects) effect(time);
    if (this.effects.length) this.updateSelection();
    this.mixer.update(Math.max(0, Math.min(0.1, time - this.last)));
    this.last = time;
    const aspect = canvas.width / canvas.height;
    if (player && this.player) {
      const world=this.surroundings();
      const camera = this.activeCamera = this.player.project(aspect,!!gpu);
      for(const update of this.distantEffects) update(time);
      world.update(camera,light,this.player.time,!!gpu);
      if (gpu) return gpu.draw(canvas,this.model,camera,light,world.scene);
      return characterView().drawObject(canvas,this.model,camera,light,world.scene);
    }
    const cam = this.activeCamera = this.cam;
    const half = (this.radius * 1.1) / (zoom * Math.min(1, aspect));
    cam.top = half;
    cam.bottom = -half;
    cam.right = half * aspect;
    cam.left = -cam.right;
    cam.near = 0.001 * this.radius;
    cam.far = 8 * this.radius;
    cam.position.setFromSphericalCoords(this.radius * 3, Math.PI / 2 - pitch, -yaw).add(this.centre);
    cam.lookAt(this.centre);
    cam.updateMatrixWorld();
    if (!gpu) cam.coordinateSystem = THREE.WebGLCoordinateSystem;
    cam.updateProjectionMatrix();
    if (gpu) return gpu.draw(canvas, this.model, cam, light);
    return characterView().drawObject(canvas, this.model, cam, light);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.lifetime.abort();
    this.models.clear();
    this.highlight();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    for (const actor of this.actors) {
      actor.stopAllAction();
      actor.uncacheRoot(actor.getRoot());
    }
    release(this.model);
    if(this.environment) {
      this.environment.dispose();
      release(this.environment.scene);
    }
  }
}
