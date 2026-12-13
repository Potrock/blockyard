import * as THREE from 'three';

const MAX = 4096;

const vert = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 color;
in float size;
in float glow;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float uScale;
out vec4 vColor;
out float vGlow;
void main() {
  vGlow = glow;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // A fleck that flies into the camera should recede before it covers the scene.
  float nearFade = smoothstep(0.07, 0.55, -mv.z);
  gl_PointSize = max(1.0, size * uScale * nearFade / max(-mv.z, 0.32));
  vColor = color;
  vColor.a *= nearFade;
}`;

const frag = /* glsl */ `
precision highp float;
in vec4 vColor;
in float vGlow;
uniform vec3 uLight;
layout(location = 0) out vec4 fragColor;
void main() {
  if (vColor.a <= 0.0) discard;
  vec2 rim = abs(gl_PointCoord - 0.5);
  if (rim.x + rim.y > 0.88) discard;
  float bevel = 1.0 + 0.15 * step(gl_PointCoord.y, 0.18) - 0.19 * step(0.78, gl_PointCoord.y);
  fragColor = vec4(vColor.rgb * (uLight * bevel + vGlow * 5.0), 1.0);
}`;

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Block-break debris: small lit squares with simple physics against the voxel world. */
export class Particles {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private size = new Float32Array(MAX);
  private glow = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private collide = new Uint8Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private origin = new THREE.Vector3();
  private count = 0;
  private changed = false;
  private next = 0;
  private material: THREE.RawShaderMaterial;

  constructor(private isSolid: (x: number, y: number, z: number) => boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('glow', new THREE.BufferAttribute(this.glow, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.RawShaderMaterial({
      name: 'particles',
      vertexShader: vert,
      fragmentShader: frag,
      glslVersion: THREE.GLSL3,
      uniforms: { uScale: { value: 400 }, uLight: { value: new THREE.Vector3(1, 1, 1) } },
    });
    this.points = new THREE.Points(g, this.material);
    g.setDrawRange(0, 0);
    this.points.visible = false;
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
  }

  setViewport(heightPx: number, fovDeg: number) {
    (this.material.uniforms.uScale as { value: number }).value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  setLight(c: THREE.Vector3) {
    (this.material.uniforms.uLight as { value: THREE.Vector3 }).value.copy(c);
  }

  /** Spawn debris for a broken block using colours sampled from its texture. */
  burst(x: number, y: number, z: number, pixels: Uint8Array, tint: [number, number, number] | null) {
    this.rebase(x, y, z);
    for (let i = 0; i < 28; i++) {
      const p = this.allocate();
      let r = 0.5, g = 0.5, b = 0.5;
      for (let tries = 0; tries < 8; tries++) {
        const px = (Math.random() * 256) | 0;
        if (pixels[px * 4 + 3] < 128 && tries < 7) continue;
        r = pixels[px * 4] / 255;
        g = pixels[px * 4 + 1] / 255;
        b = pixels[px * 4 + 2] / 255;
        if (tint) {
          r *= tint[0];
          g *= tint[1];
          b *= tint[2];
        }
        break;
      }
      this.col.set([srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), 1], p * 4);
      this.pos.set([x + 0.15 + Math.random() * 0.7 - this.origin.x, y + 0.15 + Math.random() * 0.7 - this.origin.y, z + 0.15 + Math.random() * 0.7 - this.origin.z], p * 3);
      this.vel.set([(Math.random() - 0.5) * 3.2, Math.random() * 3.5 + 1.0, (Math.random() - 0.5) * 3.2], p * 3);
      this.size[p] = 0.06 + Math.random() * 0.06;
      this.life[p] = 0.7 + Math.random() * 0.6;
      this.glow[p] = 0;
      this.drag[p] = 0;
      this.grav[p] = 22;
      this.collide[p] = 1;
    }
  }

  /** Coloured burst: `color` is linear RGB. `glow` makes particles emissive (fireworks, magic). */
  burstColor(
    x: number,
    y: number,
    z: number,
    color: [number, number, number],
    opts: { count?: number; speed?: number; size?: number; gravity?: number; glow?: number; life?: number; spread?: number; up?: number; velocity?: { x: number; y: number; z: number }; drag?: number; collide?: boolean } = {},
  ) {
    this.rebase(x, y, z);
    const count = Math.min(MAX, opts.count ?? 16);
    const speed = opts.speed ?? 3;
    const v = opts.velocity;
    for (let i = 0; i < count; i++) {
      const p = this.allocate();
      // Random direction on a sphere.
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = speed * (0.4 + Math.random() * 0.6);
      const j = 0.85 + Math.random() * 0.3;
      this.col.set([color[0] * j, color[1] * j, color[2] * j, 1], p * 4);
      const sp0 = opts.spread ?? 0.3;
      this.pos.set([x - this.origin.x + (Math.random() - 0.5) * sp0, y - this.origin.y + (Math.random() - 0.5) * sp0, z - this.origin.z + (Math.random() - 0.5) * sp0], p * 3);
      this.vel.set([r * Math.cos(a) * sp + (v?.x ?? 0), u * sp + (opts.up ?? 1.5) + (v?.y ?? 0), r * Math.sin(a) * sp + (v?.z ?? 0)], p * 3);
      this.size[p] = (opts.size ?? 0.08) * (0.7 + Math.random() * 0.6);
      this.life[p] = (opts.life ?? 0.8) * (0.7 + Math.random() * 0.6);
      this.glow[p] = opts.glow ?? 0;
      this.drag[p] = opts.drag ?? 0;
      this.grav[p] = opts.gravity ?? 18;
      this.collide[p] = opts.collide === false ? 0 : 1;
    }
  }

  private rebase(x: number, y: number, z: number) {
    const o = this.origin;
    if ((o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 > 256 * 256) {
      this.origin.set(Math.floor(x), Math.floor(y), Math.floor(z));
      this.count = this.next = 0;
    }
  }

  private allocate() {
    this.changed = true;
    if (this.count < MAX) return this.count++;
    const p = this.next;
    this.next = (p + 1) % MAX;
    return p;
  }

  // Keep live points contiguous for the draw range and the GPU buffer updates.
  private retire(i: number) {
    const last = --this.count;
    if (i === last) return;
    this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.col.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.glow[i] = this.glow[last];
    this.size[i] = this.size[last];
    this.grav[i] = this.grav[last];
    this.drag[i] = this.drag[last];
    this.collide[i] = this.collide[last];
    this.life[i] = this.life[last];
    this.changed = true;
  }

  update(dt: number) {
    if (!this.count && !this.points.visible) return;
    const o = this.origin;
    const shrink = Math.pow(.9, dt * 60);
    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.retire(i--);
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      if (this.drag[i] > 0) {
        const k = Math.exp(-this.drag[i] * dt);
        this.vel[i * 3] *= k;
        this.vel[i * 3 + 1] *= k;
        this.vel[i * 3 + 2] *= k;
      }
      for (let a = 0; a < 3; a++) {
        const np = this.pos[i * 3 + a] + this.vel[i * 3 + a] * dt;
        if (!this.collide[i]) {
          this.pos[i * 3 + a] = np;
          continue;
        }
        const x = (a === 0 ? np : this.pos[i * 3]) + o.x;
        const y = (a === 1 ? np : this.pos[i * 3 + 1]) + o.y;
        const z = (a === 2 ? np : this.pos[i * 3 + 2]) + o.z;
        if (this.isSolid(Math.floor(x), Math.floor(y), Math.floor(z))) {
          this.vel[i * 3 + a] *= a === 1 ? -0.25 : -0.3;
          if (a === 1) {
            this.vel[i * 3] *= 0.6;
            this.vel[i * 3 + 2] *= 0.6;
          }
        } else {
          this.pos[i * 3 + a] = np;
        }
      }
      if (this.life[i] < 0.2) this.size[i] *= shrink;
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    if (!this.count) return;
    this.points.position.copy(o);
    this.points.updateMatrix();
    this.points.matrixWorld.copy(this.points.matrix);
    this.upload('position');
    this.upload('size');
    if (this.changed) {
      this.upload('color');
      this.upload('glow');
      this.changed = false;
    }
  }

  private upload(name: string) {
    const a = this.points.geometry.attributes[name] as THREE.BufferAttribute;
    a.clearUpdateRanges();
    a.addUpdateRange(0, this.count * a.itemSize);
    a.needsUpdate = true;
  }
}
