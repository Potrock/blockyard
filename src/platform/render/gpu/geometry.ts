import * as THREE from 'three';
import type { Attributes } from './layout';

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Packed = Uint8Array | Uint16Array | Uint32Array | Float32Array;
type Allocation = { gpu: GPUBuffer; version: number; refs: number };
type Resident = { allocations: Map<string, Allocation>; dispose: () => void; last: number };
type VertexBinding = { name: string; format: GPUVertexFormat; key: string };

export function vertexLayout(attrs: Attributes, particles = false) {
  return Object.entries(attrs).map(([name, format], shaderLocation): GPUVertexBufferLayout => {
    const bytes = format === 'unorm8x4' || format === 'uint8x4' ? 4 : 4 * components(format);
    const instance = particles || name === 'iPos' || name === 'iRot' || name === 'iColor' || name === 'iStrength' || name.startsWith('iAxis');
    return { arrayStride: bytes, stepMode: instance ? 'instance' : 'vertex', attributes: [{ shaderLocation, offset: 0, format }] };
  });
}
const components = (format: string) => Number(format.split('x')[1] ?? 1);

/** Padded for queue writes. Preserve packed chunk words and 8-bit joints.
 * Convert imported interleaved or differently sized attributes once on upload. */
export function vertices(attribute: Attribute, format: GPUVertexFormat): Packed {
  const n = components(format);
  const data = attribute.array;
  const wanted = format.startsWith('uint32') ? Uint32Array : format === 'unorm8x4' || format === 'uint8x4' ? Uint8Array : Float32Array;
  if (!data) throw Error('Terrain upload pending');
  if (
    attribute.itemSize === n &&
    data instanceof wanted &&
    !(attribute instanceof THREE.InterleavedBufferAttribute) &&
    (!attribute.normalized || format === 'unorm8x4')
  )
    return data;
  const out = new wanted(attribute.count * n);
  const scale = format === 'unorm8x4' ? 255 : 1;
  for (let i = 0; i < attribute.count; i++) {
    out[n * i] = attribute.getX(i) * scale;
    if (n > 1) out[n * i + 1] = attribute.getY(i) * scale;
    if (n > 2) out[n * i + 2] = attribute.itemSize > 2 ? attribute.getZ(i) * scale : 0;
    if (n > 3) out[n * i + 3] = attribute.itemSize > 3 ? attribute.getW(i) * scale : 0;
  }
  return out;
}

function indices(a: Attribute): Packed {
  const data = a.array;
  if (data instanceof Uint32Array) return data;
  if (data instanceof Uint16Array && data.length % 2 === 0) return data;
  const out = new Uint16Array(a.count + (a.count % 2));
  for (let i = 0; i < a.count; i++) out[i] = a.getX(i);
  return out;
}

/** The index of terrain quads and wrapped columns' vertices are shared.
 * An individual column can't destroy a buffer still in use by its neighbours. */
export class GeometryBank {
  private attributes = new WeakMap<Attribute, Map<string, Allocation>>();
  private entries = new WeakMap<THREE.BufferGeometry, Resident>();
  private active = new Set<Resident>();
  private readonly retired: GPUBuffer[] = [];
  private readonly bound: GPUBuffer[] = [];
  private index?: GPUBuffer;
  private frame = 0;
  private defaults = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferAttribute>>();
  private fallback(g: THREE.BufferGeometry, name: string, format: GPUVertexFormat) {
    if (!['uv', 'crease', 'hinges', 'fold'].includes(name)) throw Error('Missing vertex attribute ' + name);
    let defaults = this.defaults.get(g);
    if (!defaults) this.defaults.set(g, (defaults = new Map()));
    const cached = defaults.get(name);
    if (cached && cached.count === g.getAttribute('position').count) return cached;
    const n = components(format),
      data = new Float32Array(n * g.getAttribute('position').count);
    if (name === 'crease') data.fill(1);
    const attr = new THREE.BufferAttribute(data, n);
    defaults.set(name, attr);
    return attr;
  }
  constructor(private device: GPUDevice) {}
  startPass() {
    this.index = undefined;
    this.bound.length = 0;
  }
  private collect() {
    for (const buffer of this.retired) buffer.destroy();
    this.retired.length = 0;
  }
  begin() {
    this.collect();
    if (++this.frame % 240 === 0) {
      for (const entry of this.active) if (entry.last + 360 < this.frame) entry.dispose();
    }
  }

  private resident(geometry: THREE.BufferGeometry) {
    let entry = this.entries.get(geometry);
    if (!entry) {
      const allocations = new Map<string, Allocation>();
      const dispose = () => {
        geometry.removeEventListener('dispose', dispose);
        this.entries.delete(geometry);
        this.active.delete(entry!);
        for (const a of allocations.values()) this.release(a);
        allocations.clear();
      };
      this.entries.set(geometry, (entry = { allocations, dispose, last: this.frame }));
      this.active.add(entry);
      geometry.addEventListener('dispose', dispose);
    }
    entry.last = this.frame;
    return entry;
  }

  // An attribute can be replaced in place while another mesh or an earlier
  // pass still references its previous buffer. Retire it after submission.
  private release(a: Allocation) {
    if (--a.refs === 0) this.retired.push(a.gpu);
  }
  private bind(entry: Resident, attr: Attribute, format: GPUVertexFormat | 'index', key: string) {
    let variants = this.attributes.get(attr);
    if (!variants) this.attributes.set(attr, (variants = new Map()));
    let a = variants.get(format);
    const current = attr instanceof THREE.InterleavedBufferAttribute ? attr.data.version : attr.version;
    if (!a || !a.refs || a.version !== current) {
      const data = format === 'index' ? indices(attr) : vertices(attr, format);
      const size = Math.max(data.byteLength, 4);
      if (!a || !a.refs || a.gpu.size < size) {
        const usage = format === 'index' ? GPUBufferUsage.INDEX : GPUBufferUsage.VERTEX;
        const gpu = this.device.createBuffer({ label: 'Geometry ' + format, size, usage: usage | GPUBufferUsage.COPY_DST });
        variants.set(format, (a = { gpu, version: current, refs: 0 }));
      }
      this.device.queue.writeBuffer(a.gpu, 0, data.buffer, data.byteOffset, data.byteLength);
      a.version = current;
    }
    const old = entry.allocations.get(key);
    if (old !== a) {
      if (old) this.release(old);
      entry.allocations.set(key, a);
      a.refs++;
    }
    return a.gpu;
  }

  draw(pass: GPURenderPassEncoder, g: THREE.BufferGeometry, attrs: VertexBinding[], particles: boolean, subset?: THREE.GeometryGroup) {
    const idx = g.index;
    const available = idx?.count ?? g.getAttribute(attrs[0].name)?.count ?? 0;
    const start = Math.max(0, g.drawRange.start, subset?.start ?? 0);
    const end = Math.min(available, g.drawRange.start + g.drawRange.count, subset ? subset.start + subset.count : Infinity);
    const count = end - start;
    const instances = g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1;
    if (count <= 0 || instances <= 0) return 0;
    const entry = this.resident(g);
    for (let slot = 0; slot < attrs.length; slot++) {
      const { name, format, key } = attrs[slot];
      const attr = g.getAttribute(name) ?? this.fallback(g, name, format);
      const buffer = this.bind(entry, attr, format, key);
      if (this.bound[slot] !== buffer) {
        pass.setVertexBuffer(slot, buffer);
        this.bound[slot] = buffer;
      }
    }
    if (particles) {
      pass.draw(6, count, 0, start);
      return count * 6;
    } else if (idx) {
      const buffer = this.bind(entry, idx, 'index', 'index');
      if (this.index !== buffer) {
        pass.setIndexBuffer(buffer, idx.array instanceof Uint32Array ? 'uint32' : 'uint16');
        this.index = buffer;
      }
      pass.drawIndexed(count, instances, start);
    } else pass.draw(count, instances, start);
    return count * instances;
  }
  clear() {
    for (const e of this.active) e.dispose();
    this.collect();
    this.startPass();
  }
}
