import * as THREE from 'three';
import type { SharedUniforms } from '../pipeline';
import { stride, words, viewLayout, type Layout, type Surface } from './layout';

const views = 48,
  perPage = 1024;
const vertex = GPUShaderStage.VERTEX,
  both = vertex | GPUShaderStage.FRAGMENT;

function buffer(device: GPUDevice, label: string, size: number, usage: number) {
  return { data: new Float32Array(size / 4), gpu: device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST }) };
}
type Page = ReturnType<typeof buffer> & { group: GPUBindGroup };

/** mat3 columns have four-word alignment in a uniform buffer. */
function write(data: Float32Array, at: number, value: unknown) {
  if (typeof value === 'number') data[at] = value;
  else if (value instanceof THREE.Matrix3) {
    const e = value.elements;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) data[at + j * 4 + i] = e[j * 3 + i];
  } else if (value instanceof THREE.Matrix4) data.set(value.elements, at);
  else if (value && typeof value === 'object' && 'toArray' in value) (value as THREE.Vector4).toArray(data, at);
  else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    const a = value as ArrayLike<number>;
    for (let i = 0; i < Math.min(a.length, 4); i++) data[at + i] = a[i];
  } else data.fill(0, at, at + 4);
}

/** Bind view + object at dynamic offsets. Upload every page once, directly
 * before submitting the command buffer. Geometry remains on the GPU. */
export class FrameUniforms {
  readonly layout: GPUBindGroupLayout;
  private readonly offsets = new Uint32Array(2);
  private readonly views;
  private readonly bones;
  private readonly pages: Page[] = [];
  private readonly skeletons = new Map<THREE.SkinnedMesh, number>();
  private boneCount = 0;
  private draws = 0;
  private scenes = 0;
  constructor(private device: GPUDevice) {
    const dynamic = { type: 'uniform', hasDynamicOffset: true, minBindingSize: stride } as const;
    this.layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: both, buffer: dynamic },
        { binding: 1, visibility: both, buffer: dynamic },
        { binding: 2, visibility: vertex, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.views = buffer(device, 'View uniforms', stride * views, GPUBufferUsage.UNIFORM);
    this.bones = buffer(device, 'Skin matrices', 4 * 1024 * 1024, GPUBufferUsage.STORAGE);
  }

  begin() {
    this.boneCount = this.draws = this.scenes = 0;
    this.skeletons.clear();
  }

  view(camera: THREE.Camera, shared: SharedUniforms, width: number, height: number) {
    if (this.scenes >= views) throw Error('Too many scene passes');
    const start = this.scenes++ * words;
    this.offsets[0] = start * 4;
    const data = this.views.data;
    for (const f of viewLayout.list) {
      const at = start + f.offset;
      switch (f.name) {
        case 'viewMatrix':
          data.set(camera.matrixWorldInverse.elements, at);
          break;
        case 'projectionMatrix':
          data.set(camera.projectionMatrix.elements, at);
          break;
        case 'cameraPosition':
          camera.position.toArray(data, at);
          break;
        case 'resolution':
          data[at] = width;
          data[at + 1] = height;
          break;
        default:
          write(data, at, shared[f.name].value);
      }
    }
  }

  private page(i: number) {
    if (this.pages[i]) return this.pages[i];
    const page = buffer(this.device, 'Draw uniforms', stride * perPage, GPUBufferUsage.UNIFORM);
    const group = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.views.gpu, size: stride } },
        { binding: 1, resource: { buffer: page.gpu, size: stride } },
        { binding: 2, resource: { buffer: this.bones.gpu } },
      ],
    });
    return (this.pages[i] = { ...page, group });
  }

  private pose(mesh: THREE.SkinnedMesh) {
    const old = this.skeletons.get(mesh);
    if (old !== undefined) return old;
    const skeleton = mesh.skeleton;
    const offset = this.boneCount;
    this.boneCount += skeleton.bones.length + 2;
    const data = this.bones.data;
    if (this.boneCount * 16 > data.length) throw Error('Skin matrix capacity exceeded');
    skeleton.update();
    data.set(mesh.bindMatrix.elements, offset * 16);
    data.set(mesh.bindMatrixInverse.elements, (offset + 1) * 16);
    // A skeleton that was rendered in WebGL may have texture padding.
    data.set(skeleton.boneMatrices!.subarray(0, skeleton.bones.length * 16), (offset + 2) * 16);
    this.skeletons.set(mesh, offset);
    return offset;
  }

  draw(pass: GPURenderPassEncoder, layout: Layout, object: THREE.Object3D, material: Surface) {
    const page = this.page(Math.floor(this.draws / perPage));
    const start = (this.draws++ % perPage) * words;
    const data = page.data;
    const u = material.uniforms;
    data.set(object.matrixWorld.elements, start);
    data.set(object.modelViewMatrix.elements, start + 16);
    for (let i = 2; i < layout.list.length; i++) {
      const field = layout.list[i],
        at = start + field.offset,
        name = field.name;
      switch (name) {
        case 'uBaseColorFactor':
          if (u?.uBaseColorFactor) write(data, at, u.uBaseColorFactor.value);
          else data.fill(1, at, at + 3);
          break;
        case 'skinOffset':
          data[at] = this.pose(object as THREE.SkinnedMesh);
          break;
        case 'normalMatrix':
          write(data, at, object.normalMatrix);
          break;
        case 'torchLayer':
          data[at] = Number(material.defines?.TORCH_LAYER ?? -1);
          break;
        case 'baseColor':
          write(data, at, material.color);
          data[at + 3] = material.opacity;
          break;
        case 'mapMatrix': {
          const map = material.map;
          if (map?.matrixAutoUpdate) map.updateMatrix();
          write(data, at, map?.matrix);
          break;
        }
        case 'alphaTest':
          data[at] = material.alphaTest;
          break;
        case 'layersA':
        case 'layersB': {
          const layers = u?.uLayers.value as number[];
          const first = name === 'layersA' ? 0 : 3;
          for (let j = 0; j < 3; j++) data[at + j] = layers[first + j];
          break;
        }
        default:
          write(data, at, u?.[name]?.value);
      }
    }
    this.offsets[1] = start * 4;
    pass.setBindGroup(0, page.group, this.offsets);
  }

  upload() {
    const q = this.device.queue;
    const send = (page: ReturnType<typeof buffer>, count: number) => {
      if (count) q.writeBuffer(page.gpu, 0, page.data.buffer, 0, count);
    };
    send(this.views, this.scenes * stride);
    send(this.bones, this.boneCount * 64);
    for (let n = 0; n < this.draws; n += perPage) send(this.pages[n / perPage], Math.min(this.draws - n, perPage) * stride);
    this.skeletons.clear();
  }
}
