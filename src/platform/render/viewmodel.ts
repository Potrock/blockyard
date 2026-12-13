import * as THREE from 'three';
import type { BlockDef } from '../world/registry';
import { DEFAULT_TINT } from '../world/registry';
import { itemFaces } from './blockmodel';
import { surfaceUniforms } from '../client/gltf';

/**
 * How the first-person layer draws (see `ViewLayer`, `client/api/view.ts`): its own scene and
 * lens over the world, and its materials. Everything in it is lit by one light, the probe at the
 * player's eyes, with the sun transformed to view space and a soft fill; its depth is squeezed into the nearest
 * hundredth of the depth buffer, so it's never inside a wall.
 *
 * - Blocks: a cube's faces from the block texture array by face (or a block model's own faces),
 *   tinted as the world tints them.
 * - Everything else (items, models, arms): a texture, and how it shines (glTF's metallic-roughness).
 * - Sprites (a muzzle flash): unlit, over the rest.
 */

const DEPTH = 'gl_Position.z = (gl_Position.z + gl_Position.w) * 0.01 - gl_Position.w;';

const blockVert = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
in float face;
in float layer;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 uKey;
out vec2 vUv;
out float vShade;
out vec3 vView;
flat out int vFace;
flat out float vLayer;
void main() {
  vUv = uv;
  vFace = int(face + 0.5);
  vLayer = layer;
  vec3 n = normalize(normalMatrix * normal);
  vShade = 0.55 + 0.45 * clamp(dot(n, uKey), 0.0, 1.0);
  vec4 pos = modelViewMatrix * vec4(position, 1.);
  vView = pos.xyz;
  gl_Position = projectionMatrix * pos;
  ${DEPTH}
}`;

const blockFrag = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uAlbedo;
uniform sampler2DArray uMaterial;
uniform float uLayers[6];
uniform vec3 uTint;
uniform float uTintMode;   // 0 none, 1 alpha mask (grass block), 2 full (foliage)
uniform float uCutout;
uniform vec3 uLight;
in vec2 vUv;
in float vShade;
in vec3 vView;
uniform vec3 uRight;
uniform vec3 uLeft;
flat in int vFace;
flat in float vLayer;
layout(location = 0) out vec4 fragColor;
void main() {
  // A block model's faces carry their own texture; a cube's come from uLayers by face.
  float layer = vLayer >= 0.0 ? vLayer : uLayers[vFace];
  // A model's faces show part of one tile, which needn't tile: keep off its far edge.
  vec2 uv = vLayer >= 0.0 ? clamp(vec2(vUv.x, 1.0 - vUv.y), 1.0 / 64.0, 1.0 - 1.0 / 64.0) : vec2(vUv.x, 1.0 - vUv.y);
  vec4 a = texture(uAlbedo, vec3(uv, layer));
  if (uCutout > 0.5 && a.a < 0.5) discard;
  vec3 base = a.rgb;
  if (uTintMode > 1.5) base *= uTint;
  else if (uTintMode > 0.5) base = mix(base, base * uTint, 1.0 - a.a);
  float emissive = texture(uMaterial, vec3(uv, layer)).a;
  float nearest = min(distance(vView, uRight), distance(vView, uLeft));
  float contact = mix(.46, 1., smoothstep(.02, .137, nearest));
  vec3 c = base * uLight * vShade * contact + base * emissive * 3.0;
  fragColor = vec4(c, 1.0);
}`;

const spriteVert = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
#ifdef VERTEX_COLOR
in vec3 color;
out vec3 vColor;
#endif
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform vec3 uKey;
out vec2 vUv;
out float vShade;
out vec3 vView;
out vec3 vN;
#ifdef CONTACT
in vec3 crease;
out vec3 vCrease;
out vec3 vLocal;
#endif
#ifdef FINGERS
in vec4 fold;
in vec4 hinges;
uniform float uRelax;
mat2 hinge(float a) {
  return mat2(cos(a), -sin(a), sin(a), cos(a));
}
#endif
void main() {
  vUv = uv;
  #ifdef VERTEX_COLOR
  vColor = color;
  #endif
  vec3 p = position;
  vec3 local = normal;
  #ifdef CONTACT
  vCrease = crease;
  vLocal = position;
  #endif
  #ifdef FINGERS
  if (fold.w < .5) {
    float curl = 1. - uRelax;
    if (fold.w < -1.5) {
      mat2 tip = hinge(.69 * curl);
      p.yz = tip * (p.yz - hinges.zw) + hinges.zw;
      local.yz = tip * local.yz;
    }
    if (fold.w < -.5) {
      mat2 middle = hinge(1.04 * curl);
      p.yz = middle * (p.yz - hinges.xy) + hinges.xy;
      local.yz = middle * local.yz;
    }
    mat2 rot = hinge(fold.z * curl);
    p.yz = rot * (p.yz - fold.xy) + fold.xy;
    local.yz = rot * local.yz;
  } else {
    mat2 rot = hinge(fold.z * uRelax);
    p.xz = rot * (p.xz - fold.xy) + fold.xy;
    local.xz = rot * local.xz;
  }
  #endif
  vec3 n = normalize(normalMatrix * local);
  float key = max(dot(n,uKey), 0.0);
  float fill = clamp(n.z, 0.0, 1.0);
  vShade = 0.42 + 0.45 * key + 0.18 * fill;
  vec4 viewPos = modelViewMatrix * vec4(p, 1.0);
  vView = viewPos.xyz;
  vN = n;
  gl_Position = projectionMatrix * viewPos;
  // A standalone preview shares the depth buffer with a real avatar.
  // Reserve the front depth slice only for the in-game view layer.
  #ifndef DIRECT_DISPLAY
  ${DEPTH}
  #endif
}`;

const spriteFrag = /* glsl */ `
precision highp float;
#ifdef VERTEX_COLOR
in vec3 vColor;
#endif
uniform vec3 uKey;
#ifdef CONTACT
uniform vec3 uRight;
uniform vec3 uLeft;
in vec3 vCrease;
in vec3 vLocal;
uniform vec4 uFinish;
#endif
uniform sampler2D uAtlas;
uniform sampler2D uEmissive;
uniform sampler2D uMaterialMap; // glTF metallic-roughness: G roughness, B metalness
uniform vec2 uMaterial;         // metalness and roughness factors
uniform vec3 uLight;
in vec2 vUv;
in float vShade;
in vec3 vView;
in vec3 vN;
layout(location = 0) out vec4 fragColor;
const float PI = 3.14159265;
void main() {
  vec4 a = texture(uAtlas, vUv);
  #ifdef VERTEX_COLOR
  a.rgb *= vColor;
  #endif
  if (a.a < 0.5) discard;
  vec4 mr = texture(uMaterialMap, vUv);
  float metal = clamp(uMaterial.x * mr.b, 0.0, 1.0);
  float rough = clamp(uMaterial.y * mr.g, 0.06, 1.0);
  vec3 N = normalize(gl_FrontFacing ? vN : -vN);
  vec3 V = normalize(-vView);
  float shade = vShade;
  #ifdef CONTACT
  float rim = 0.;
  if (uFinish.w > 0.) {
    // Roll the normal toward each hard edge over a few pixels. Gradients of a triangle's
    // barycentric coordinates point away from its edges. Masked edges have zero gradient.
    vec3 dx = dFdx(vCrease), dy = dFdy(vCrease);
    vec3 scale = inversesqrt(max(dx*dx + dy*dy, vec3(1e-10)));
    vec3 d = vCrease * scale;
    vec3 roll = 1. - smoothstep(vec3(.15), vec3(2.65), d);
    vec2 outward = -vec2(dot(dx * scale, roll), dot(dy * scale, roll));
    vec3 tangent = vec3(outward, 0.);
    tangent -= dot(tangent, N) * N;
    N = normalize(N + tangent * min(1., 2. * uFinish.w));
    shade = .42 + .45 * max(dot(N,uKey),0.) + .18 * clamp(N.z,0.,1.);
    rim = 1. - smoothstep(.1, 1.75, min(d.x,min(d.y,d.z)));
    // A satin surface for painted props, including unlit, flat-colour source meshes.
    rough = min(rough, 1. - .64 * uFinish.w);
  }
  #endif
  vec3 c = a.rgb * (1.0 - metal) * uLight * shade;
  if (metal > 0.001 || rough < 0.97) {
    // The same key light shining off it, and a studio's bright top and dark floor in it.
    vec3 L = uKey;
    vec3 H = normalize(L + V);
    float NoV = clamp(dot(N, V), 1e-3, 1.);
    float NoL = max(dot(N, L), 0.0);
    float NoH = max(dot(N, H), 0.0);
    float al = rough * rough;
    float a2 = al * al;
    float d = (NoH * a2 - NoH) * NoH + 1.0;
    float D = a2 / (PI * d * d + 1e-7);
    float Vis = 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2) + 1e-5);
    vec3 F0 = mix(vec3(0.04), a.rgb, metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    c += uLight * 1.4 * D * Vis * F * NoL;
    vec3 R = reflect(-V, N);
    float up = smoothstep(-0.35, 0.65, R.y);
    // A broad horizon reflection separates brushed metal from cloth in low light.
    vec3 sky = mix(vec3(.18,.14,.12), vec3(1.12,1.25,1.38), up);
    float horizon = 1. - smoothstep(.025,.34,abs(R.y-.18));
    sky += horizon * vec3(.42,.48,.57);
    vec3 env = uLight * mix(sky, vec3(.69), rough*rough);
    vec3 Fv = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
    c += env * Fv * mix(1.0, 0.4, rough);
  }
  #ifdef CONTACT
  if (uFinish.w > 0.) {
    // A subtle brushed finish locked to the model, even during movement.
    vec3 cell = floor(vLocal * vec3(620., 710., 120.));
    vec3 h = fract(cell * .1031);
    h += dot(h, h.yzx + 33.33);
    float grain = fract((h.x+h.y)*h.z) - .5;
    c *= 1. + grain * uFinish.w * mix(.09,.36,metal);
    c += uFinish.rgb * uLight * uFinish.w * (rim * (.34 + .36 * metal) * shade + .025 * max(N.y,0.));
  }
  float nearest = min(distance(vView,uRight), distance(vView,uLeft));
  c *= mix(.62, 1.0, smoothstep(.027,.119,nearest));
  #endif
  fragColor = vec4(c + a.rgb * texture(uEmissive, vUv).r * 3.0, 1.0);
  #ifdef DIRECT_DISPLAY
  // Isolated try-on views render directly to a canvas, outside the world post-process.
  fragColor.rgb = pow(max(fragColor.rgb, vec3(0.)), vec3(1. / 2.2));
  #endif
}`;

type ViewLights = Pick<ViewScene, 'light' | 'key'> & Partial<Pick<ViewScene, 'contact'>>;

/** Use the same lighting and finger animation when trying clothes on and in play. */
export function viewMaterial(lights: ViewLights, side: THREE.Side, fingers = false, contact = false, direct = false) {
  const material = new THREE.RawShaderMaterial({
    defines: { ...(direct ? { DIRECT_DISPLAY: 1 } : {}), ...(fingers ? { FINGERS: 1 } : {}), ...(contact ? { CONTACT: 1 } : {}) },
    name: 'heldItem',
    vertexShader: spriteVert,
    fragmentShader: spriteFrag,
    glslVersion: THREE.GLSL3,
    side,
    uniforms: { uAtlas: { value: null }, uEmissive: { value: null }, ...surfaceUniforms(),
      uLight: { value: lights.light }, uKey: { value: lights.key },
      ...(fingers ? { uRelax: { value: 0 } } : {}),
      ...(contact ? { uFinish: { value: new THREE.Vector4(0,0,0,0) }, uRight: { value: lights.contact!.R }, uLeft: { value: lights.contact!.L } } : {})
    },
  });
  if (fingers) Object.assign(material.defaultAttributeValues, { hinges: [0, 0, 0, 0] });
  if (contact) Object.assign(material.defaultAttributeValues, { crease: [1, 1, 1] });
  return material;
}

const srgb = (c: number) => Math.pow(c, 2.2);

/**
 * The first-person layer's scene, lens, light and materials. The materials are made once, in a
 * fixed order (three.js draws opaque things material by material, in the order they were made),
 * and shared: what's drawn with one sets its textures as it's drawn (`bindSprite`, `bindBlock`).
 */
export class ViewScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.02, 10);
  /** The light at the player's eyes (every material's `uLight`). */
  readonly light = new THREE.Vector3(1, 1, 1);
  readonly key = new THREE.Vector3(.45,.85,.35).normalize();
  readonly contact = { L: new THREE.Vector3(0,0,10), R: new THREE.Vector3(0,0,10) };
  /** Blocks (a cube's faces), blocks drawn flat (plants: both sides), items and models, arms. */
  readonly blockMaterial: THREE.RawShaderMaterial;
  readonly crossMaterial: THREE.RawShaderMaterial;
  readonly itemMaterial: THREE.RawShaderMaterial;
  private paintedMaterial?: THREE.RawShaderMaterial;
  readonly armMaterial: THREE.RawShaderMaterial;
  /** A held block's cube (its faces' texture layers by face) and a plant's square. */
  readonly cubeGeometry: THREE.BufferGeometry;
  readonly crossGeometry: THREE.BufferGeometry;
  /** Block models' geometry (slabs, stairs, beds), by block id. */
  private models = new Map<number, THREE.BufferGeometry>();

  constructor(albedo: THREE.Texture, material: THREE.Texture) {
    const blockUniforms = {
      uAlbedo: { value: albedo },
      uMaterial: { value: material },
      uLayers: { value: [0, 0, 0, 0, 0, 0] },
      uTint: { value: new THREE.Vector3(...DEFAULT_TINT.map(srgb)) },
      uTintMode: { value: 0 },
      uCutout: { value: 0 },
      uRight: { value: this.contact.R },
      uLeft: { value: this.contact.L },
      uLight: { value: this.light },
      uKey: { value: this.key },
    };
    const blockMaterial = (side: THREE.Side) =>
      new THREE.RawShaderMaterial({ name: 'heldBlock', vertexShader: blockVert, fragmentShader: blockFrag, glslVersion: THREE.GLSL3, side, uniforms: blockUniforms });
    this.blockMaterial = blockMaterial(THREE.FrontSide);
    const box = (this.cubeGeometry = new THREE.BoxGeometry(1, 1, 1));
    box.setAttribute('face', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 24 }, (_, i) => Math.floor(i / 4))), 1));
    box.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(24).fill(-1), 1));
    const plane = (this.crossGeometry = new THREE.PlaneGeometry(1, 1));
    plane.setAttribute('face', new THREE.BufferAttribute(new Float32Array(4), 1));
    plane.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(4).fill(-1), 1));
    this.crossMaterial = blockMaterial(THREE.DoubleSide);
    this.itemMaterial = this.litMaterial(THREE.DoubleSide, false, true);
    this.armMaterial = this.litMaterial(THREE.FrontSide);
  }

  /** A textured material lit by the probe (items both sides, arms front only). */
  litMaterial(side: THREE.Side, fingers = false, contact = false): THREE.RawShaderMaterial {
    return viewMaterial(this, side, fingers, contact);
  }

  /** Share bindings between variants, including when a held model switches to a sprite. */
  materialForItem(geometry: THREE.BufferGeometry) {
    if (!geometry.hasAttribute('color')) return this.itemMaterial;
    if (!this.paintedMaterial) {
      const material = this.litMaterial(THREE.DoubleSide, false, true);
      material.defines.VERTEX_COLOR = 1;
      material.uniforms = this.itemMaterial.uniforms;
      this.paintedMaterial = material;
    }
    return this.paintedMaterial;
  }

  /** The block material's uniforms for a block (its faces' layers, how it's tinted, cut out). */
  bindBlock(def: BlockDef) {
    const u = this.blockMaterial.uniforms;
    (u.uLayers.value as number[]).splice(0, 6, ...def.tex);
    u.uTintMode.value = def.tint ? (def.layer === 0 ? 1 : 2) : 0;
    u.uCutout.value = def.layer === 1 ? 1 : 0;
  }

  /** The light drifts toward the probe's. */
  setLight(c: THREE.Vector3) {
    this.light.lerp(c, 0.2);
  }

  /** A block model (slab, stairs, a whole bed) as geometry the size a held cube is, centred like it. */
  blockGeometry(def: BlockDef, partner?: BlockDef): THREE.BufferGeometry {
    const cached = this.models.get(def.id);
    if (cached) return cached;
    const faces = itemFaces(def, partner);
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const layer: number[] = [];
    const index: number[] = [];
    // A bed is two blocks long: shrink it to a block's length.
    const zs = faces.flatMap((f) => f.corners.map((c) => c[2]));
    const [z0, z1] = [Math.min(...zs), Math.max(...zs)];
    const k = 1 / Math.max(1, z1 - z0);
    const zc = (z0 + z1) / 2;
    for (const f of faces) {
      const base = pos.length / 3;
      f.corners.forEach((c, i) => {
        pos.push((c[0] - 0.5) * k, (c[1] - 0.5) * k, (c[2] - zc) * k);
        nrm.push(...f.normal);
        uv.push(...f.uv[i]);
        layer.push(f.layer);
      });
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('face', new THREE.Float32BufferAttribute(new Float32Array(layer.length), 1));
    g.setAttribute('layer', new THREE.Float32BufferAttribute(layer, 1));
    g.setIndex(index);
    this.models.set(def.id, g);
    return g;
  }
}

let flashTex: THREE.Texture | null = null;

/** A muzzle flash: a hot core with spikes, white to orange (drawn additively). */
export function flashTexture(): THREE.Texture {
  if (flashTex) return flashTex;
  const n = 64;
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5;
      const dy = (y + 0.5) / n - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const a = Math.atan2(dy, dx);
      const spikes = Math.pow(Math.max(0, Math.cos(a * 4)), 18) * Math.max(0, 1 - r) * 1.2 + Math.pow(Math.max(0, Math.cos(a * 4 + Math.PI / 4)), 30) * Math.max(0, 1 - r * 1.3);
      const core = Math.pow(Math.max(0, 1 - r * 1.9), 1.6);
      const v = Math.min(1, core + spikes);
      const i = (y * n + x) * 4;
      px[i] = 255 * Math.min(1, v * 1.2);
      px[i + 1] = 255 * Math.min(1, v * (0.55 + core * 0.45));
      px[i + 2] = 255 * Math.min(1, v * core * 0.9);
      px[i + 3] = 255 * v;
    }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  t.needsUpdate = true;
  flashTex = t;
  return t;
}

/** One short strip with a camera-facing normal. Only its endpoints change on the CPU. */
export function viewLine(color: string, thickness: number) {
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uStart: { value: a }, uEnd: { value: b }, uSag: { value: 0 },
      uColor: { value: new THREE.Color(color) }, uWidth: { value: thickness },
    },
    name: 'heldEffect',
    vertexShader: /* glsl */ `
      precision highp float;
      in vec3 position;
      uniform mat4 projectionMatrix;
      uniform mat4 modelViewMatrix;
      uniform vec3 uStart, uEnd;
      uniform float uSag, uWidth;
      out float edge;
      void main() {
        float t = position.x + .5;
        edge = position.y;
        vec3 p = mix(uStart, uEnd, t);
        vec3 d = uEnd - uStart;
        p.y -= 4. * uSag * t * (1. - t);
        d.y -= 4. * uSag * (1. - 2. * t);
        vec4 v = modelViewMatrix * vec4(p, 1.);
        vec3 dv = mat3(modelViewMatrix) * d;
        vec2 tangent = dv.xy * v.z - v.xy * dv.z;
        vec2 perp = vec2(-tangent.y, tangent.x) / max(length(tangent), 1e-6);
        v.xy -= perp * (edge * uWidth * v.z / projectionMatrix[1][1]);
        gl_Position = projectionMatrix * v;
        ${DEPTH}
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      in float edge;
      layout(location = 0) out vec4 fragColor;
      void main() {
        fragColor = vec4(uColor, .94 * (1. - smoothstep(.36, 1., abs(edge))));
      }`,
  });
  material.forceSinglePass = true;
  const node = new THREE.Mesh(new THREE.PlaneGeometry(1, 2, 12, 1), material);
  node.visible = node.frustumCulled = false;
  return { node, between(from: THREE.Vector3, to: THREE.Vector3, sag = 0) {
    a.copy(from);
    b.copy(to);
    material.uniforms.uSag.value = sag;
    node.visible = true;
  } };
}
