import * as THREE from 'three';
import { EYE } from '../client/camera';
import { horizon } from '../render/horizon';
import type { WorldLighting } from '../api/types';
import type { Light } from './stage';

export interface StartView {
  spawn: { x: number; y: number; z: number };
  spawnPitch?: number;
  spawnYaw?: number;
}

/** An inspection camera, without collisions. Keep game coordinates and angles
 * until projection so returning to spawn is exact, even for a custom world. */
export class PlayerView {
  readonly eye = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  zoom = 1;
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.035, 480);

  constructor(
    readonly start: StartView,
    readonly time: number,
    readonly backdrop?: WorldLighting['backdrop'],
  ) {
    this.reset();
  }

  reset() {
    const { spawn, spawnYaw = 0, spawnPitch = 0 } = this.start;
    this.eye.set(spawn.x, spawn.y + EYE, spawn.z);
    this.yaw = spawnYaw;
    this.pitch = spawnPitch;
    this.zoom = 1;
  }

  copy(old: PlayerView) {
    this.eye.copy(old.eye);
    this.pitch = old.pitch;
    this.yaw = old.yaw;
    this.zoom = old.zoom;
  }

  move(forward: number, right: number, up: number) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    this.eye.x = THREE.MathUtils.clamp(this.eye.x + c * right - s * forward, -260, 260);
    this.eye.z = THREE.MathUtils.clamp(this.eye.z - s * right - c * forward, -260, 260);
    this.eye.y = THREE.MathUtils.clamp(this.eye.y + up, 0, 256);
  }

  project(aspect: number, gpu = false) {
    const cam = this.camera;
    cam.position.set(this.eye.x - 0.5, this.eye.y - 70.5, this.eye.z - 0.5);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    cam.coordinateSystem = gpu ? THREE.WebGPUCoordinateSystem : THREE.WebGLCoordinateSystem;
    cam.aspect = aspect;
    cam.zoom = this.zoom * Math.max(0.7, Math.min(1, aspect));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    return cam;
  }
}

// A vertex-colour sky works with both Studio renderers, without a post pass,
// render target or downloaded panorama. The band below the horizon is visible
// from floating courses and matches the far end of the atmospheric fade.
const skies = {
  day: { top: 0x2575d1, horizon: 0xd4f2ff, below: 0x6bbddc, cloud: 0xffffff, sun: 0xffe7c5, fill: 0xcadfff },
  dusk: { top: 0x5b68bc, horizon: 0xffd69d, below: 0xb47279, cloud: 0xffecd7, sun: 0xffbc77, fill: 0xffccbd },
  cool: { top: 0x101337, horizon: 0x836cbc, below: 0x181646, cloud: 0x7565ab, sun: 0x97bbff, fill: 0xa7c4ff },
};

export class PreviewWorld {
  readonly scene = new THREE.Scene();
  readonly distant = new THREE.Group();
  private readonly dome = new THREE.Group();
  private readonly sky = new THREE.Mesh(
    new THREE.SphereGeometry(360, 64, 48),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true, fog: false, depthWrite: false }),
  );
  private readonly suns = [new THREE.DirectionalLight(), new THREE.DirectionalLight()];
  private sun = this.suns[0];
  private readonly direction = new THREE.Vector3();
  private readonly fill = new THREE.HemisphereLight(0xcadfff, 0x967586, 1.56);
  private readonly rim = new THREE.DirectionalLight(0xa7cdff, 1.18);
  private readonly clouds = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ fog: false }), 96);
  private readonly stars = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ fog: false }), 560);
  private light?: Light;
  private ridge?: THREE.MeshBasicMaterial;

  constructor(private readonly lean: boolean, backdrop?: WorldLighting['backdrop']) {
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    const geo = this.sky.geometry;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    this.rim.position.set(1.4, 1, -2.5);
    this.scene.add(this.dome, this.distant, this.sun, this.sun.target, this.rim, this.fill);
    if (!lean)
      for (const sun of this.suns) {
        sun.castShadow = true;
        const { shadow } = sun;
        shadow.mapSize.set(1024, 1024);
        shadow.normalBias = 0.041;
        shadow.bias = -0.00028;
        shadow.radius = 2;
        shadow.intensity = 0.76;
        shadow.autoUpdate = false;
        Object.assign(shadow.camera, { left: -23, right: 23, top: 23, bottom: -23, near: 0.5, far: 112 });
        shadow.camera.updateProjectionMatrix();
      }
    this.dome.add(this.sky, this.clouds, this.stars);
    if (backdrop) {
      // Map the same pixels and angles as the in-game sky onto a strip of
      // the studio dome. Preserve the unwrapped U at the +/- pi seam.
      const band = new THREE.SphereGeometry(148, 96, 14, Math.PI, Math.PI * 2, Math.acos(0.35), 1.05);
      const { position, uv } = band.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), (position.getY(i) / 148) * 2.55 + 0.1);
      this.ridge = new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: horizon(backdrop), fog: false, alphaTest: 0.5 });
      this.dome.add(new THREE.Mesh(band, this.ridge));
    }
    this.scene.fog = new THREE.Fog(0xc2e4ef, 16, 94);

    const t = new THREE.Matrix4(),
      tint = new THREE.Color();
    let seed = 81;
    const rnd = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296;
    for (let i = 0; i < this.stars.count; i++) {
      const a = rnd() * Math.PI * 2,
        y = rnd(),
        r = Math.sqrt(1 - y * y);
      const size = 0.34 + rnd() ** 5 * 1.26;
      this.stars.setMatrixAt(i, t.makeScale(size, size, size).setPosition(Math.sin(a) * r * 275, y * 275, Math.cos(a) * r * 275));
      this.stars.setColorAt(i, tint.setScalar(0.43 + 0.57 * rnd()));
    }
    for (let i = 0; i < 24; i++) {
      const a = ((i + rnd() * 0.35) * Math.PI) / 12,
        h = 10 + Math.pow(rnd(), 2) * 64;
      for (let j = 0; j < 4; j++) {
        const w = 18 + rnd() * 42;
        const height = j === 0 ? 2 : 3 + rnd() * 8;
        const dx = j === 0 ? 0 : (rnd() - 0.5) * 40;
        this.clouds.setMatrixAt(
          i * 4 + j,
          t.makeScale(w, height, 16 + 16 * rnd()).setPosition(187 * Math.sin(a) + dx, h + height * 0.5, 187 * Math.cos(a) + rnd() * 11),
        );
        this.clouds.setColorAt(i * 4 + j, tint.setScalar(0.83 + j * 0.052));
      }
    }
  }

  dirty() {
    for (const sun of this.suns) sun.shadow.needsUpdate = true;
  }

  dispose() {
    for (const sun of this.suns) sun.dispose();
  }

  update(camera: THREE.Camera, light: Light, time: number, gpu: boolean) {
    this.dome.position.copy(camera.position);
    // GL and WebGPU own distinct shadow targets. Keep each map frozen until
    // the sunlight, camera neighbourhood or static scenery actually changes.
    const sun = this.suns[Number(gpu)];
    if (this.sun !== sun) {
      this.sun.removeFromParent();
      this.sun.target.removeFromParent();
      this.sun = sun;
      this.scene.add(sun, sun.target);
      this.light = undefined;
    }
    if (!this.lean && sun.target.position.distanceToSquared(camera.position) > 64) {
      sun.target.position.copy(camera.position);
      sun.position.copy(sun.target.position).add(this.direction);
      sun.shadow.needsUpdate = true;
    }
    const preset = light ?? (time < 0.21 || time > 0.79 ? 'cool' : time < 0.315 || time > 0.68 ? 'dusk' : 'day');
    if (preset === this.light) return;
    this.light = preset;
    const p = skies[preset];
    const night = preset === 'cool',
      dusk = preset === 'dusk';
    this.scene.fog!.color.setHex(p.horizon);
    if (this.ridge) {
      this.ridge.color.setHex(p.fill).multiplyScalar(night ? 0.25 : dusk ? 0.94 : 1.34);
      this.scene.fog!.color.lerp(this.ridge.color.clone().multiply(new THREE.Color(0.03, 0.16, 0.18)), 0.85);
    }
    this.sun.color.setHex(p.sun);
    this.direction.set(night ? 2.4 : -2.4, dusk ? 1.38 : 3.05, 2.1).setLength(55);
    sun.position.copy(sun.target.position).add(this.direction);
    sun.shadow.needsUpdate = true;
    this.sun.intensity = night ? 1.82 : dusk ? 3.12 : 2.62;
    this.fill.color.setHex(p.fill);
    this.fill.intensity = night ? 1.37 : 1.68;
    this.rim.intensity = night ? 1.94 : 1.05;
    this.stars.visible = night;
    this.clouds.material.color.setHex(p.cloud);
    const top = new THREE.Color(p.top),
      horizon = new THREE.Color(p.horizon),
      below = new THREE.Color(p.below);
    const { position, color } = this.sky.geometry.attributes;
    const c = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const h = position.getY(i) / 360;
      c.copy(horizon).lerp(h >= 0 ? top : below, Math.min(1, Math.abs(h) * (night ? 1.9 : 1.35)) ** 0.56);
      color.setXYZ(i, c.r, c.g, c.b);
    }
    color.needsUpdate = true;
  }
}
