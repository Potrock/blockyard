import * as THREE from 'three';
import type { WorldLighting } from '../api/types';

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Sun path tilt: the sun passes south of the zenith so noon shadows have direction. */
const TILT = 0.42;
/** Relative extinction of sunlight per unit airmass (Rayleigh + aerosols + ozone). */
const EXTINCTION = [0.052, 0.12, 0.27];
const DUSK = new THREE.Vector3(0.42, 0.33, 0.53);
const NIGHT = new THREE.Vector3(0.05, 0.062, 0.123);
const GROUND = new THREE.Vector3(0.86, 0.65, 0.58);
const AXIS = new THREE.Vector3(0, -Math.sin(TILT), Math.cos(TILT));

/** Preserve average luminance. A strong cast still leaves the complementary colours readable. */
function tint(hex: string | undefined) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return;
  const { r, g, b } = new THREE.Color(hex);
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return new THREE.Vector3(r - y, g - y, b - y).multiplyScalar(0.55).addScalar(1);
}

/**
 * Time of day, sun / moon, light colours, fog, wind and cloud state. All values are in linear
 * HDR units shared by the terrain, water, sky and post-processing shaders.
 */
export class Environment {
  /** Day fraction: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset. */
  time = 0.3;
  dayLength = 1200;
  paused = false;
  elapsed = 0;

  readonly sunDir = new THREE.Vector3();
  readonly moonDir = new THREE.Vector3();
  readonly lightDir = new THREE.Vector3();
  readonly lightColor = new THREE.Vector3();
  readonly sunTransmittance = new THREE.Vector3();
  readonly ambientSky = new THREE.Vector3();
  readonly ambientGround = new THREE.Vector3();
  readonly sunDisk = new THREE.Vector3();
  readonly moonDisk = new THREE.Vector3();
  readonly rayColor = new THREE.Vector3();
  readonly waterFog = new THREE.Vector3();
  readonly deepWater = new THREE.Vector4(0.05, 0.20, 0.235, 0);
  readonly shallows = new THREE.Vector4(0, 0, 0, 0);
  private readonly submerged = new THREE.Vector3(0.02, 0.1, 0.13);
  readonly starRot = new THREE.Matrix3();
  readonly wind = new THREE.Vector4(0.6, 0.25, 1, 0);
  readonly cloud = new THREE.Vector4(0.45, 0, 0, 232);
  sunIntensity = 22;
  moonIntensity = 0.9;
  dayFactor = 1;
  /** Cloud veil driven by the active weather field. */
  overcast = 0;
  nightFactor = 0;
  exposure = 1;
  hazeDensity = 0.0016;
  private cloudPhase = Math.random() * 1000;
  private readonly skyTint?: THREE.Vector3;
  private readonly sunTint?: THREE.Vector3;
  private readonly haze: number;
  private readonly cover?: number;
  readonly backdrop?: WorldLighting['backdrop'];
  private readonly rotation = new THREE.Matrix4();

  constructor(lighting: WorldLighting = {}) {
    const { skylight, sunlight, haze, cloudCover } = lighting;
    const b = lighting.backdrop;
    if (b === 'alpine' || b === 'hills' || b === 'mesa') this.backdrop = b;
    this.skyTint = tint(skylight);
    this.sunTint = tint(sunlight);
    const setColor = (target: THREE.Vector4, hex?: string) => {
      if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      const { r, g, b } = new THREE.Color(hex);
      target.set(r, g, b, 1);
    };
    setColor(this.deepWater, lighting.water);
    setColor(this.shallows, lighting.shallows);
    if (this.deepWater.w) this.submerged.set(this.deepWater.x, this.deepWater.y, this.deepWater.z).multiplyScalar(0.46);
    this.haze = haze !== undefined && Number.isFinite(haze) ? THREE.MathUtils.clamp(haze, 0, 3) : 1;
    if (cloudCover !== undefined && Number.isFinite(cloudCover)) this.cover = cloudCover <= 0 ? -1 : Math.min(cloudCover, 1);
  }

  update(dt: number) {
    this.elapsed += dt;
    if (!this.paused) this.time = (this.time + dt / this.dayLength) % 1;
    const theta = (this.time - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(theta), Math.sin(theta) * Math.cos(TILT), Math.sin(theta) * Math.sin(TILT)).normalize();
    this.moonDir.copy(this.sunDir).negate();
    const sunY = this.sunDir.y;

    // Direct light: sun by day, moon by night, crossfading through twilight.
    const airmass = 1 / (Math.max(sunY, 0) + 0.15 * Math.pow(Math.max(93.885 - (Math.asin(Math.max(-1, Math.min(1, sunY))) * 180) / Math.PI, 0.1), -1.253));
    for (let i = 0; i < 3; i++) this.sunTransmittance.setComponent(i, Math.exp(-EXTINCTION[i] * Math.min(airmass, 40)));
    const sunUp = smoothstep(-0.03, 0.08, sunY);
    if (this.sunTint) this.sunTransmittance.multiply(this.sunTint);
    const moonUp = smoothstep(-0.03, 0.1, -sunY);
    this.dayFactor = smoothstep(-0.14, 0.12, sunY);
    this.nightFactor = smoothstep(0.02, -0.16, sunY);

    const sunI = 2.4 * sunUp;
    const moonI = 0.2 * moonUp;
    if (sunY > -0.02) {
      this.lightDir.copy(this.sunDir);
      this.lightColor.copy(this.sunTransmittance).multiplyScalar(sunI);
    } else {
      this.lightDir.copy(this.moonDir);
      this.lightColor.set(0.42, 0.55, 0.85).multiplyScalar(moonI);
    }

    // Sky ambient: bright blue by day, warm/purple at twilight, deep blue at night.
    const high = smoothstep(0.05, 0.5, sunY);
    this.ambientSky.set(0.53, 0.68, 0.98).multiplyScalar(lerp(0.81, 1.0, high)).lerp(DUSK, 1 - high);
    if (this.skyTint) this.ambientSky.multiply(this.skyTint);
    this.ambientSky.lerp(NIGHT, 1 - this.dayFactor);
    this.ambientGround.copy(this.ambientSky).multiply(GROUND).multiplyScalar(0.58);
    this.ambientGround.addScaledVector(this.sunTransmittance, 0.07 * sunUp);

    this.sunDisk.copy(this.sunTransmittance).multiplyScalar(70 * sunUp);
    this.moonDisk.set(0.9, 0.95, 1.1).multiplyScalar(1.2 * moonUp);
    this.rayColor.copy(this.sunTransmittance).multiplyScalar(lerp(0.55, 1.4, 1 - high) * sunUp);

    this.exposure = lerp(1.9, 1.0, this.dayFactor);
    const morning = smoothstep(0.2, 0.26, this.time) * smoothstep(0.34, 0.28, this.time);
    this.hazeDensity = (0.0021 + morning * 0.0016) * this.haze;

    this.waterFog.copy(this.submerged).multiplyScalar(lerp(0.12, 1.0, this.dayFactor));

    // Stars rotate with the sky around the same axis as the sun.
    this.starRot.setFromMatrix4(this.rotation.makeRotationAxis(AXIS, -theta));

    // Wind and weather drift slowly.
    const t = this.elapsed;
    this.wind.set(Math.cos(t * 0.013) * 0.6, Math.sin(t * 0.017) * 0.4, 0.85 + 0.25 * Math.sin(t * 0.05), t * 0.1);
    this.cloud.x = this.cover ?? (0.42 + 0.22 * Math.sin((t + this.cloudPhase) * 0.004) + 0.08 * Math.sin((t + this.cloudPhase) * 0.013));
    this.cloud.y += dt * 0.0000085 * (1 + this.wind.x);
    this.cloud.z += dt * 0.0000055;
    if(this.overcast>0){
      const k=this.overcast;
      this.cloud.x=Math.max(this.cloud.x,k*.92);
      this.hazeDensity*=1+1.62*k;
      this.lightColor.multiplyScalar(1-.77*k);
      this.sunDisk.multiplyScalar((1-k)**3);
      this.moonDisk.multiplyScalar((1-k)**2);
      this.rayColor.multiplyScalar((1-k)**3);
      this.ambientSky.multiplyScalar(1-.29*k);
      this.ambientGround.multiplyScalar(1-.22*k);
      this.wind.z*=1+.6*k;
    }
  }

  /** Human-readable clock (HH:MM) for the debug overlay. */
  clock(): string {
    const minutes = Math.floor(this.time * 24 * 60);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
