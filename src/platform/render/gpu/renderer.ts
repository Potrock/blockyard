import * as THREE from 'three';
import type { Renderer, RenderSettings, SharedUniforms } from '../pipeline';
import { FrameUniforms } from './uniforms';
import { GeometryBank } from './geometry';
import { TextureBank } from './textures';
import { Pipelines } from './pipelines';
import { Targets, type Output } from './targets';
import type { Surface } from './layout';

type Drawable = THREE.Mesh | THREE.Points | THREE.Line;
interface Item {
  object: Drawable;
  material: Surface;
  group?: THREE.GeometryGroup;
  distance: number;
}
const materialId = (m: Surface) => (m as Surface & { readonly id: number }).id;
const opaqueOrder = (a: Item, b: Item) =>
  a.object.renderOrder - b.object.renderOrder ||
  materialId(a.material) - materialId(b.material) ||
  a.distance - b.distance ||
  a.object.id - b.object.id;
const alphaOrder = (a: Item, b: Item) =>
  a.object.renderOrder - b.object.renderOrder || b.distance - a.distance || a.object.id - b.object.id;

/** Native encoding for the existing scene graph. Keep visibility, animation,
 * camera, meshes and the game API shared with the WebGL2 path. */
export class NativeRenderer {
  readonly info;
  private readonly uniforms;
  private readonly geometry;
  private readonly textures;
  private readonly targets;
  private readonly pipelines;
  private readonly solid: Item[] = [];
  private readonly transparent: Item[] = [];
  private readonly items: Item[] = [];
  private readonly vp = new THREE.Matrix4();
  private readonly frustum = new THREE.Frustum();
  private camera!: THREE.Camera;
  private override: THREE.Material | null = null;
  private encoder!: GPUCommandEncoder;
  private pass?: GPURenderPassEncoder;
  private target!: Output;
  private shadow?: THREE.WebGLRenderTarget;
  private msaa = false;
  private stopped = false;
  get closed() {
    return this.stopped;
  }
  private numItems = 0;

  constructor(
    private device: GPUDevice,
    private gl: THREE.WebGLRenderer,
    private shared: SharedUniforms,
    readonly canvas: HTMLCanvasElement,
    private context: GPUCanvasContext,
    private format: GPUTextureFormat,
  ) {
    this.info = gl.info;
    this.uniforms = new FrameUniforms(device);
    this.geometry = new GeometryBank(device);
    this.textures = new TextureBank(device);
    this.targets = new Targets(device, this.textures);
    this.pipelines = new Pipelines(device, this.uniforms.layout);
  }

  /** Compile the common world and post passes in parallel while WebGL can
   * still present the current world. Character and effect variants are
   * discovered as content arrives and retained across games. */
  async prepare(world: Renderer['materials'], post: Record<string, THREE.RawShaderMaterial>, s: RenderSettings, g: THREE.BufferGeometry) {
    const scene = { samples: s.msaa ? 4 : 1, depth: true, color: 'rgba16float' } as const;
    const image = { samples: 1, depth: false, color: 'rgba16float' } as const;
    const shader = (mat: THREE.RawShaderMaterial) => this.pipelines.get(mat, g, !!s.msaa);
    const queue = [
      ...[world.opaque, world.cutout, world.water, post.sky].map((mat) => shader(mat).prepare(scene, mat)),
      ...[post.skyLut, post.copy].map((mat) => shader(mat).prepare(image, mat)),
      shader(post.composite).prepare({ ...image, color: this.format }, post.composite),
    ];
    if (s.shadowRes) queue.push(shader(world.shadow).prepare({ samples: 1, depth: true }, world.shadow));
    if (s.bloom) for (const mat of [post.bloomDown, post.bloomUp]) queue.push(shader(mat).prepare(image, mat));
    if (s.godrays) queue.push(shader(post.godrays).prepare(image, post.godrays));
    await Promise.all(queue);
  }

  begin(shadow: THREE.WebGLRenderTarget, msaa: boolean) {
    this.shadow = shadow;
    this.msaa = msaa;
    this.geometry.begin();
    this.textures.begin(this.shared.uBiome.value);
    this.uniforms.begin();
    this.encoder = this.device.createCommandEncoder({ label: 'Blockyard' });
    // There is a 1x1 neutral depth map even with shadows disabled.
    const sun = this.targets.use(shadow, true);
    if (!sun.used) this.targets.pass(this.encoder, sun, true).end();
    const source = this.gl.domElement;
    if (this.canvas.width !== source.width) this.canvas.width = source.width;
    if (this.canvas.height !== source.height) this.canvas.height = source.height;
  }

  setRenderTarget(rt: THREE.WebGLRenderTarget | null) {
    this.pass?.end();
    this.pass = undefined;
    this.target = rt
      ? this.targets.use(rt, rt === this.shadow)
      : {
          width: this.canvas.width,
          height: this.canvas.height,
          depth: false,
          samples: 1,
          color: this.format,
          view: this.context.getCurrentTexture().createView(),
          used: false,
        };
  }

  setClearColor() {
    /* All colour passes clear to opaque black. */
  }
  clear() {
    this.pass?.end();
    this.pass = this.targets.pass(this.encoder, this.target, true);
  }

  private enqueue(object: Drawable, source: THREE.Material, group?: THREE.GeometryGroup) {
    if (!source.visible) return;
    const material = this.override ?? source;
    const m = object.matrixWorld.elements;
    const v = this.camera.matrixWorldInverse.elements;
    const distance = -(v[2] * m[12] + v[6] * m[13] + v[10] * m[14] + v[14]);
    const entry = (this.items[this.numItems] ??= { object, material, distance });
    this.numItems++;
    entry.object = object;
    entry.material = material;
    entry.distance = distance;
    entry.group = group;
    (material.transparent ? this.transparent : this.solid).push(entry);
  }

  private readonly collect = (node: THREE.Object3D) => {
    const object = node as Drawable;
    if (!object.geometry || !object.material || !object.layers.test(this.camera.layers)) return;
    // A just-evicted column outside the meshing radius can linger in a shadow
    // pass during a live switch. ChunkManager remeshes it if it comes back.
    const terrain = object.geometry.attributes.aData;
    if (terrain && !terrain.array) return;
    if (object.frustumCulled && !this.frustum.intersectsObject(object)) return;
    const material = object.material;
    if (Array.isArray(material)) {
      for (const part of object.geometry.groups) {
        const mat = material[part.materialIndex ?? 0];
        if (mat) this.enqueue(object, mat, part);
      }
    } else this.enqueue(object, material);
  };

  render(scene: THREE.Scene, camera: THREE.Camera) {
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
    this.camera = camera;
    this.override = scene.overrideMaterial;
    this.info.render.frame++;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.vp);
    this.numItems = this.solid.length = this.transparent.length = 0;
    scene.traverseVisible(this.collect);
    if (!this.numItems) return;
    this.solid.sort(opaqueOrder);
    this.transparent.sort(alphaOrder);
    const output = this.target;
    const pass = (this.pass ??= this.targets.pass(this.encoder, output, false));
    this.uniforms.view(camera, this.shared, output.width, output.height);
    this.geometry.startPass();
    let lastPipeline: GPURenderPipeline | undefined, lastGroup: GPUBindGroup | undefined;
    let lastMaterial: Surface | undefined;
    for (const list of [this.solid, this.transparent]) {
      for (const { object, material, group } of list) {
        const g = object.geometry;
        object.onBeforeRender(this.gl, scene, camera, g, material, group as unknown as THREE.Group);
        if (!g.drawRange.count || (g instanceof THREE.InstancedBufferGeometry && !g.instanceCount)) continue;
        const technique = this.pipelines.get(material, g, this.msaa);
        const program = technique.definition;
        if (!program.screen) object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
        if (program.fields?.normalMatrix) object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
        // A chunk is placed by translation only. Its opaque and cutout batches
        // can draw hundreds of columns with the same textures and pipeline.
        const negative = !program.screen && !g.attributes.aData && object.matrixWorld.determinant() < 0;
        const state = technique.pipeline(output, material, negative);
        if (state !== lastPipeline) {
          pass.setPipeline(state);
          lastPipeline = state;
          lastGroup = undefined;
        }
        const fixed = object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;
        if (!lastGroup || !fixed || lastMaterial !== material) {
          const textures = this.textures.group(technique.textures, technique.maps, material);
          if (textures !== lastGroup) {
            pass.setBindGroup(1, textures);
            lastGroup = textures;
          }
          lastMaterial = fixed ? material : undefined;
        }
        this.uniforms.draw(pass, technique.layout, object, material);
        let count = 3;
        if (program.screen) pass.draw(3);
        else count = this.geometry.draw(pass, g, technique.attributes, !!program.particles, group);
        if (!count) continue;
        this.info.render.calls++;
        if (program.name === 'line') this.info.render.lines += count / 2;
        else this.info.render.triangles += Math.floor(count / 3);
        object.onAfterRender(this.gl, scene, camera, g, material, group as unknown as THREE.Group);
      }
    }
  }

  submit() {
    this.pass?.end();
    this.pass = undefined;
    this.uniforms.upload();
    this.device.queue.submit([this.encoder.finish()]);
    if (!this.canvas.isConnected) this.gl.domElement.after(this.canvas);
  }

  /** Keep the device and compiled pipelines when travelling. */
  clearScene(clouds?: THREE.Texture) {
    this.geometry.clear();
    const s = this.shared;
    this.textures.clearScene(new Set([s.uBiome.value, s.uAlbedo.value, s.uMaterial.value, s.uLooks.value, s.uNoise.value, clouds]));
    this.items.length = this.solid.length = this.transparent.length = 0;
  }
  suspend() {
    this.canvas.remove();
    this.textures.detach();
  }
  close() {
    if (this.stopped) return;
    this.stopped = true;
    this.suspend();
    this.clearScene();
    this.targets.close();
    this.textures.close();
    this.context.unconfigure();
    this.device.destroy();
  }
}

export async function createNative(gl: THREE.WebGLRenderer, shared: SharedUniforms, lost: (reason: string) => void) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw Error('WebGPU adapter unavailable');
  const canvas = document.createElement('canvas');
  canvas.className = 'gpu-presentation';
  const context = canvas.getContext('webgpu');
  if (!context) throw Error('WebGPU canvas unavailable');
  const device = await adapter.requestDevice({
    requiredLimits: {
      maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
      maxTextureArrayLayers: Math.min(1024, adapter.limits.maxTextureArrayLayers),
    },
  });
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    const renderer = new NativeRenderer(device, gl, shared, canvas, context, format);
    void device.lost.then((info) => {
      if (!renderer.closed) lost(info.message || 'WebGPU device lost');
    });
    device.onuncapturederror = (event) => {
      if (!renderer.closed) lost(event.error.message);
    };
    return renderer;
  } catch (error) {
    device.destroy();
    throw error;
  }
}
