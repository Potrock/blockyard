import * as THREE from 'three';
import type { Weather } from '../api/types';

const side = 32;
const kinds = ['rain', 'snow', 'petals', 'fireflies'] as const;
const budget = [4050, 1880, 240, 165] as const;
export function weatherCount(kind: Weather['kind'], amount: number, lean: boolean) {
  const i = kinds.indexOf(kind);
  return i < 0 || !Number.isFinite(amount) ? 0 : Math.round(Math.max(0, Math.min(1, amount)) * budget[i] * (lean ? 0.3 : 1));
}

// Wrap the *volume* about the eye, not its motion. Each drop continues to move
// through world space as the camera turns. Generate every quad from the same
// six indices, with no CPU animation or per-instance uploads.
const vertexShader = /* glsl */ `
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform vec3 uShift;
uniform vec3 uLight;
uniform vec2 uWind;
uniform vec2 uOrigin;
uniform float uTime;
uniform int uKind;
uniform highp sampler2D uRoof;
in vec3 position;
out vec2 vUv;
out vec4 vColor;

float unit(uint x) {
  x = ((x >> 16u) ^ x) * 0x7feb352du;
  x = ((x >> 15u) ^ x) * 0x846ca68bu;
  return float((x >> 16u) ^ x) * (1.0/4294967296.0);
}
void main(){
  uint seed=uint(gl_InstanceID)*5u+211u;
  vec3 random=vec3(unit(seed),unit(seed+1u),unit(seed+2u));
  float phase=unit(seed+3u)*6.2831853;
  float f=unit(seed+4u);
  bool rain=uKind==0;
  bool snow=uKind==1;
  bool petals=uKind==2;
  bool bugs=uKind==3;
  float tempo=rain?0.0:uTime*(.87+.43*f)+phase;
  vec3 span=vec3(23.,bugs?5.8:14.,23.);
  vec3 drift=rain?vec3(0.):vec3(sin(tempo),sin(tempo*1.8)*.48,cos(tempo*.72))*(snow?.32:bugs?.83:.64);
  vec3 r=mod(random*span+uShift+drift-cameraPosition+span*.5,span)-span*.5;
  vec3 p=cameraPosition+r;
  vec2 at=floor(p.xz)-uOrigin;
  // The texture stores the first clear Y above a roof, water or the ground.
  float y=texelFetch(uRoof,clamp(ivec2(at),ivec2(0),ivec2(31)),0).r;
  float dist=length(r);
  float a=smoothstep(.72,2.2,dist)*(1.-smoothstep(8.6,11.4,dist));
  a*=1.-smoothstep(.35,.499,abs(r.y)/span.y);
  a*=smoothstep(y-.03,y+(rain?.2:.55),p.y);
  if(bugs)a*=.45+.55*pow(.5+.5*sin(tempo*2.08),2.);
  vec4 eye=viewMatrix*vec4(p,1.);
  if(a<=.001||eye.z>=-.1){
    gl_Position=vec4(2.,2.,2.,1.);vColor=vec4(0.);vUv=vec2(0.);return;
  }
  vec2 uv=position.xy;
  vec3 color;
  if(rain){
    vec3 line=mat3(viewMatrix)*vec3(uWind.x,-17.,uWind.y);
    vec2 streak=line.xy-line.z*(eye.xy/eye.z);
    float size=max(.0035,-eye.z*.00058);
    vec2 axis=streak/max(length(streak),.001);
    eye.xy+=axis*uv.y*clamp(length(streak)*(.005+.004*f),size,.25)+vec2(axis.y,-axis.x)*uv.x*size;
    color=vec3(.43,.7,.96)*(.34+uLight);
    a*=.45;
  }else{
    float w=(.65+f*.68)*(snow?.026:petals?.053:.022);
    if(petals)uv.x*=.28+.73*abs(sin(tempo*1.7));
    float c=cos(tempo),s=sin(tempo);
    eye.xy+=mat2(c,s,-s,c)*uv*w;
    if(snow) color=vec3(.87,.96,1.)*(.18+uLight);
    else if(petals) color=mix(vec3(1.,.14,.25),vec3(1.,.62,.59),f)*(.21+uLight);
    else color=vec3(3.6,2.8,.62)*(.6+f);
  }
  vColor=vec4(color,a);
  vUv=position.xy;
  gl_Position=projectionMatrix*eye;
}
`;
const fragmentShader = /* glsl */ `
precision highp float;
precision highp int;
uniform int uKind;
in vec2 vUv;
in vec4 vColor;
out vec4 fragColor;
void main(){
  float a=vColor.a;
  if(uKind==0)a*=1.-.77*smoothstep(.16,1.,vUv.y);
  else if(uKind==3)a*=1.-smoothstep(.26,1.,length(vUv));
  else if(abs(vUv.x)+abs(vUv.y)>1.64)discard;
  fragColor=vec4(vColor.rgb,a);
}
`;

/** Created only for clients requesting weather. One transparent draw and a 4 KB
 * local height texture. The integer roof query also tracks block edits. */
export class WeatherField {
  private readonly heights = new Float32Array(side * side);
  private readonly texture = new THREE.DataTexture(this.heights, side, side, THREE.RedFormat, THREE.FloatType);
  private readonly u = {
    uKind: { value: 0 },
    uRoof: { value: this.texture },
    uTime: { value: 0 },
    uShift: { value: new THREE.Vector3() },
    uWind: { value: new THREE.Vector2() },
    uOrigin: { value: new THREE.Vector2() },
    uLight: { value: new THREE.Vector3(1, 1, 1) },
  };
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = new THREE.RawShaderMaterial({
    uniforms: this.u,
    name: 'weather',
    vertexShader,
    fragmentShader,
    glslVersion: THREE.GLSL3,
    depthWrite: false,
    depthTest: true,
    transparent: true,
  });
  private readonly mesh = new THREE.Mesh(this.geometry, this.material);
  private kind: Weather['kind'] = 'rain';
  private intensity = 0;
  get overcast() {
    return (this.kind === 'rain' ? 0.98 : this.kind === 'snow' ? 0.33 : 0) * Math.sqrt(Math.min(1, Math.max(0, this.intensity)));
  }
  private acc = Infinity;
  constructor(
    scene: THREE.Scene,
    private readonly patch: (x: number, z: number, size: number) => Uint16Array,
  ) {
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh.name = 'sky/weather';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }
  configure(effect: Weather) {
    const i = kinds.indexOf(effect.kind),
      wind = effect.wind;
    if (i < 0 || !Number.isFinite(effect.intensity ?? 1) || (wind && (!Number.isFinite(wind.x) || !Number.isFinite(wind.z))))
      throw Error('Invalid weather');
    this.kind = effect.kind;
    this.intensity = effect.intensity ?? 1;
    const clamp = (v: number) => Math.max(-12, Math.min(12, v));
    this.u.uKind.value = i;
    this.u.uWind.value.set(clamp(wind?.x ?? (i === 3 ? 0.05 : i === 0 ? 2.3 : 0.68)), clamp(wind?.z ?? (i === 3 ? 0.03 : 0.24)));
  }
  update(eye: THREE.Vector3, light: THREE.Vector3, dt: number, lean: boolean) {
    const count = weatherCount(this.kind, this.intensity, lean);
    this.mesh.visible = count > 0;
    if (!count) return;
    this.geometry.instanceCount = count;
    const u = this.u,
      shift = u.uShift.value,
      wind = u.uWind.value,
      origin = u.uOrigin.value;
    const f = this.kind === 'rain' ? -17 : this.kind === 'snow' ? -2.2 : this.kind === 'petals' ? -0.92 : 0.08;
    u.uTime.value += dt;
    shift.x = (shift.x + wind.x * dt) % 23;
    shift.z = (shift.z + wind.y * dt) % 23;
    shift.y = (shift.y + f * dt) % (this.kind === 'fireflies' ? 5.8 : 14);
    u.uLight.value.copy(light);
    const x = Math.floor(eye.x) - side / 2,
      z = Math.floor(eye.z) - side / 2;
    this.acc += dt;
    if (this.acc > (lean ? 0.45 : 0.22) || Math.abs(x - origin.x) > 3 || Math.abs(z - origin.y) > 3) {
      origin.set(x, z);
      this.heights.set(this.patch(x, z, side));
      this.texture.needsUpdate = true;
      this.acc = 0;
    }
  }
  dispose() {
    this.mesh.removeFromParent();
    this.texture.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
