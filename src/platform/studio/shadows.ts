import * as THREE from 'three';
import type { Box, Point } from './project';
import type { SceneObject } from '../api/scene';

export type Ground = (x: number, z: number, ceiling?: number) => number;

/** Find the highest supporting block at or below a placement. Coordinates use
 * game space, so a column starts at x, z and ends just before x + 1, z + 1. */
export function floorOf(boxes: Box[]): Ground {
  return (x, z, ceiling = Infinity) => {
    let floor = -Infinity;
    for (const [bx, y, bz, w, h, d] of boxes) {
      if (x < bx || x >= bx + w || z < bz || z >= bz + d || y + h > ceiling) continue;
      floor = Math.max(floor, y + h);
    }
    return floor;
  };
}

/** One soft footprint batch for the entire scene. Use the supporting ground height so a
 * dragged item never leaves a dark rectangle hovering in the air between platforms. */
export class StageShadows {
  private readonly indices = new Map<string, number>();
  private readonly matrix = new THREE.Matrix4();
  private readonly mesh: THREE.InstancedMesh;

  constructor(readonly ground: Ground, count: number, markers: Point[], root: THREE.Group) {
    const size = 32;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = Math.abs((x + .5) / 16 - 1), v = Math.abs((y + .5) / 16 - 1);
      const a = Math.max(0, 1 - Math.pow(u ** 3 + v ** 3, .63));
      const offset = (y * size + x) * 4;
      pixels[offset + 3] = Math.round(100 * a * a);
    }
    const map = new THREE.DataTexture(pixels, size, size);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, count + markers.length);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    root.add(this.mesh);
    for (const [x,z] of markers) this.place(this.mesh.count++, x, 70, z, 0, 1.16, .8);
  }

  private place(index: number, x: number, y: number, z: number, yaw: number, width: number, depth: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.matrix.set(
      c * width, 0, s * depth, x + .085,
      0, 1, 0, y - 70.486,
      -s * width, 0, c * depth, z - .07,
      0, 0, 0, 1,
    );
    this.mesh.setMatrixAt(index, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.boundingBox = null;
    this.mesh.boundingSphere = null;
  }

  update(o: SceneObject, width = .75, depth = .62) {
    const ground = this.ground(o.x, o.z, o.y + .05);
    let index = this.indices.get(o.id);
    if (index === undefined) {
      index = this.mesh.count++;
      this.indices.set(o.id, index);
    }
    if (o.y - ground > 3) {
      this.mesh.setMatrixAt(index, this.matrix.makeScale(0, 0, 0));
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.boundingBox = this.mesh.boundingSphere = null;
      return;
    }
    const scale = o.scale * Math.max(.42, 1.17 - .25 * (o.y - ground));
    this.place(index, o.x - .5, ground, o.z - .5, o.yaw * Math.PI / 180, width * scale + .38, depth * scale + .38);
  }
}
