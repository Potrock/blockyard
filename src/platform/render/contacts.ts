import * as THREE from 'three';
import type { Vec3 } from '../api/types';

const LIMIT = 128;
const vertexShader = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 iPos;
in float iStrength;
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
out vec3 vFootprint;
void main() {
  vFootprint = vec3(position.xz, iStrength);
  vec3 p = iPos.xyz + iPos.w*position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const fragmentShader = /* glsl */ `
precision highp float;
in vec3 vFootprint;
layout(location = 0) out vec4 fragColor;
void main() {
  float a = max(0., 1. - dot(vFootprint.xy, vFootprint.xy));
  fragColor = vec4(0.003, 0.006, 0.016, vFootprint.z*a*a);
}`;

/** A frame's soft ground contacts share a single draw even without a shadow map.
 * No textures, light probes or per-contact objects. */
export class ContactShadows {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly positions = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly strength = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT), 1).setUsage(THREE.DynamicDrawUsage);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;

  constructor(scene: THREE.Scene) {
    const g = this.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iPos', this.positions);
    g.setAttribute('iStrength', this.strength);
    const material = new THREE.RawShaderMaterial({
      name: 'contactShadow',
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetUnits: -1,
      polygonOffsetFactor: -1,
    });
    const mesh = (this.mesh = new THREE.Mesh(g, material));
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    this.reset();
    scene.add(mesh);
  }

  reset() {
    this.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  add(at: Vec3, radius: number, opacity: number) {
    const i = this.geometry.instanceCount;
    if (i >= LIMIT || !(radius > 0 && opacity > 0) || !Number.isFinite(at.x + at.y + at.z + radius + opacity)) return;
    this.positions.setXYZW(i, at.x, at.y, at.z, radius);
    this.strength.setX(i, Math.min(1, opacity));
    if (i === 0) {
      this.mesh.visible = true;
      this.positions.needsUpdate = true;
      this.strength.needsUpdate = true;
    }
    this.geometry.instanceCount = i + 1;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
