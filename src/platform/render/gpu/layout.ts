/// <reference types="@webgpu/types" />
import common from './common.wgsl?raw';
import type * as THREE from 'three';

/** Compact descriptions of the engine's fixed drawing programs. WGSL declarations,
 * pipeline layouts and CPU packing are derived together, once per variant. */
export type Field = 'f32' | 'vec2f' | 'vec3f' | 'vec4f' | 'mat3x3f' | 'mat4x4f';
export type TextureKind = 'map' | 'array' | 'shadow' | 'depth' | 'depth4' | 'load' | 'blocks';
export type Attributes = Record<string, GPUVertexFormat>;
export type Fields = Record<string, Field>;
export type Maps = Record<string, TextureKind>;
export interface Program {
  name: string;
  source: string;
  attributes?: Attributes;
  fields?: Fields;
  maps?: Maps;
  /** Particles expand one point into two triangles in the vertex shader. */
  particles?: boolean;
  /** Full-screen triangle, generated from vertex_index. */
  screen?: boolean;
  /** The final output isn't flipped like our intermediate render textures. */
  display?: boolean;
}
export type Surface = THREE.Material &
  Partial<Pick<THREE.RawShaderMaterial, 'uniforms' | 'defines' | 'vertexShader' | 'fragmentShader'>> & {
    color?: THREE.Color;
    map?: THREE.Texture | null;
  };

const globals: Fields = {
  viewMatrix: 'mat4x4f',
  projectionMatrix: 'mat4x4f',
  uShadowFromView: 'mat4x4f',
  cameraPosition: 'vec3f',
  resolution: 'vec2f',
  uTime: 'f32',
  uWind: 'vec4f',
  uSunDir: 'vec3f',
  uLightDir: 'vec3f',
  uLightColor: 'vec3f',
  uAmbientSky: 'vec3f',
  uAmbientGround: 'vec3f',
  uBlockLight: 'vec3f',
  uMinLight: 'vec3f',
  uFog: 'vec4f',
  uVoid: 'f32',
  uShadowParams: 'vec4f',
  uCloud: 'vec4f',
};

export const stride = 512;
export const words = stride / 4;

export function fields(fields: Fields) {
  let size = 0;
  const list = Object.entries(fields).map(([name, type]) => {
    const offset = size;
    size += type === 'mat4x4f' ? 16 : type === 'mat3x3f' ? 12 : 4;
    return { name, type, offset };
  });
  if (size > words) throw Error('GPU uniform capacity exceeded');
  const declaration = list.map((f) => `@align(16) ${f.name}: ${f.type},`).join('\n');
  return { list, declaration };
}
export type Layout = ReturnType<typeof fields>;
export const viewLayout = fields(globals);
export const drawLayout = (program: Program) => fields({ modelMatrix: 'mat4x4f', modelViewMatrix: 'mat4x4f', ...program.fields });
export const sampled = (kind: TextureKind) => kind === 'map' || kind === 'array' || kind === 'shadow';
export const textureType = (kind: TextureKind) => {
  if (kind === 'depth4') return 'texture_depth_multisampled_2d';
  if (kind === 'depth' || kind === 'shadow') return 'texture_depth_2d';
  return kind === 'array' || kind === 'blocks' ? 'texture_2d_array<f32>' : 'texture_2d<f32>';
};

export function source(p: Program, layout: Layout) {
  let slot = 0,
    bindings = '';
  for (const [name, kind] of Object.entries(p.maps ?? {})) {
    bindings += `@group(1) @binding(${slot++}) var ${name}: ${textureType(kind)};\n`;
    if (sampled(kind))
      bindings += `@group(1) @binding(${slot++}) var ${name}Sampler: ${kind === 'shadow' ? 'sampler_comparison' : 'sampler'};\n`;
  }
  // Keep texture coordinates and positions in our existing lower-left frame
  // through all offscreen passes. Only the final triangle is presented upright.
  return `
struct View {
${viewLayout.declaration}
}
struct Draw {
${layout.declaration}
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> obj: Draw;
@group(0) @binding(2) var<storage, read> bones: array<mat4x4f>;
${bindings}
${common}
fn clipSpace(p: vec4f) -> vec4f {
  return vec4f(p.x,${p.display ? 'p.y' : '-p.y'},.5*(p.z+p.w),p.w);
}
${p.screen ? screen : ''}
${p.source}
`;
}

const screen = `
struct Quad {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) ndc: vec2f,
}
@vertex fn vs(@builtin(vertex_index) vertex: u32) -> Quad {
  let uv=vec2f(f32((vertex<<1u)&2u),f32(vertex&2u));
  let ndc=uv*2.-1.;
  return Quad(clipSpace(vec4f(ndc,1.,1.)),uv,ndc);
}
`;
