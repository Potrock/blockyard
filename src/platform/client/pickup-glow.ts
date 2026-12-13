import * as THREE from 'three';
import type { PickupFrame } from '../sim/items';
import { Shaders } from '../render/shaders';

const halo = [-0.8, 0, -0.8, 0.8, 0, -0.8, -0.8, 0, 0.8, 0.8, 0, 0.8];
// Two intersecting ribbons, fading from the foot to the top.
const beam = [-0.45, 7, 0, 0.45, 7, 0, -0.45, 0, 0, 0.45, 0, 0, 0, 7, 0.45, 0, 7, -0.45, 0, 0, 0.45, 0, 0, -0.45];

/** All additive glows of a colour share a material. Only moving, new and
 * rearranged pickups need fresh positions. Item spins never move the glow. */
class GlowSheet {
  private readonly shape: number[];
  private readonly node: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  private points?: THREE.BufferAttribute;
  private count = 0;
  private filled = 0;
  private dirty = false;
  constructor(scene: THREE.Scene, color: string, rays: boolean, intensity: number) {
    this.shape = rays ? beam : halo;
    const material = new THREE.RawShaderMaterial({
      vertexShader: Shaders.fx.vertex,
      fragmentShader: Shaders.fx.fragment,
      glslVersion: THREE.GLSL3,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uIntensity: { value: intensity },
        uTime: { value: 0 },
        uMode: { value: rays ? 0 : 2 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.node = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.node.name = rays ? 'pickup beams' : 'pickup halos';
    this.node.frustumCulled = false;
    this.node.matrixAutoUpdate = false;
    scene.add(this.node);
  }
  private resize() {
    const capacity = Math.max(4, 2 * this.count);
    const planes = (capacity * this.shape.length) / 12;
    const data = new Float32Array(planes * 12);
    if (this.points) data.set(this.points.array);
    this.points = new THREE.BufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(planes * 8);
    const indices = planes * 4 > 65535 ? new Uint32Array(planes * 6) : new Uint16Array(planes * 6);
    for (let i = 0; i < planes; i++) {
      const j = 4 * i;
      uv.set([0, 1, 1, 1, 0, 0, 1, 0], 8 * i);
      indices.set([j, j + 2, j + 1, j + 2, j + 3, j + 1], 6 * i);
    }
    this.node.geometry.dispose();
    const geo = (this.node.geometry = new THREE.BufferGeometry());
    geo.setAttribute('position', this.points);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  add({ x, y, z }: PickupFrame) {
    const shape = this.shape,
      offset = this.count * shape.length;
    if (!this.points || offset >= this.points.array.length) this.resize();
    this.count++;
    const data = this.points!.array;
    y -= 0.28;
    if (
      this.count <= this.filled &&
      data[offset] === Math.fround(x + shape[0]) &&
      data[offset + 1] === Math.fround(y + shape[1]) &&
      data[offset + 2] === Math.fround(z + shape[2])
    )
      return;
    this.filled = Math.max(this.filled, this.count);
    for (let i = 0; i < shape.length; i += 3) {
      data[offset + i] = x + shape[i];
      data[offset + i + 1] = y + shape[i + 1];
      data[offset + i + 2] = z + shape[i + 2];
    }
    this.dirty = true;
  }
  finish(time: number) {
    if (!this.count) return false;
    this.node.material.uniforms.uTime.value = time;
    this.node.geometry.setDrawRange(0, (this.count * this.shape.length) / 2);
    if (this.dirty) this.points!.needsUpdate = true;
    this.dirty = false;
    this.count = 0;
    return true;
  }
  dispose() {
    this.node.removeFromParent();
    this.node.geometry.dispose();
    this.node.material.dispose();
  }
}

export class PickupGlow {
  private readonly sheets = new Map<string, GlowSheet>();
  constructor(private readonly scene: THREE.Scene) {}
  private paint(f: PickupFrame, rays: boolean) {
    const key = f.beam ? (rays ? 'b:' : 'h:') + f.beam : 'default';
    let sheet = this.sheets.get(key);
    if (!sheet) {
      sheet = new GlowSheet(this.scene, f.beam ?? '#fff3c4', rays, rays ? 1.3 : f.beam ? 1.6 : 0.6);
      this.sheets.set(key, sheet);
    }
    sheet.add(f);
  }
  add(f: PickupFrame) {
    this.paint(f, false);
    if (f.beam) this.paint(f, true);
  }
  finish(time: number) {
    for (const [key, sheet] of this.sheets)
      if (!sheet.finish(time)) {
        sheet.dispose();
        this.sheets.delete(key);
      }
  }
  clear() {
    for (const s of this.sheets.values()) s.dispose();
    this.sheets.clear();
  }
}
