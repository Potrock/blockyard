import type { Maps, Program } from './layout';
import unpack from './unpack.wgsl?raw';
import light from './light.wgsl?raw';
import shade from './shade.wgsl?raw';
import water from './water.wgsl?raw';
import block from './terrain.wgsl?raw';

export const lighting = light + shade;
export const illumination: Maps = { uSkyLut: 'map', uNoise: 'map', uShadowMap: 'shadow' };
const attributes = { aData: 'uint32x2' } as const;
const fields = { torchLayer: 'f32' } as const;
const shadow =
  unpack +
  `
struct Cutout {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) layer:u32,
  @location(2) @interpolate(flat) cutout:f32,
}
@vertex fn vs(@location(0) data:vec2u)->Cutout{
  let v=unpackVertex(obj.modelMatrix[3].xyz,data);
  return Cutout(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(v.pos,1.)),v.uv,v.layer,v.cutout);
}
@fragment fn fs(f:Cutout){
  if(f.cutout>.5){
    let uv=vec2f(fract(f.uv.x),1.-fract(f.uv.y));
    if(textureSampleLevel(uAlbedo,uAlbedoSampler,uv,f.layer,1.).a<.5){discard;}
  }
}
`;
export const terrain: Program[] = [
  {
    name: 'water',
    attributes,
    fields: { ...fields, uDeepWater: 'vec4f', uShallows: 'vec4f', uResolution: 'vec2f', uFar: 'f32', uSSR: 'f32' },
    source: unpack + lighting + water,
    maps: { ...illumination, uLooks: 'load', uSceneCopy: 'load' },
  },
  { name: 'shadow', attributes, fields, source: shadow, maps: { uAlbedo: 'array', uLooks: 'load' } },
];
for (const name of ['chunk', 'leaves']) {
  terrain.push({
    name,
    attributes,
    fields,
    maps: { ...illumination, uLooks: 'load', uAlbedo: 'array', uMaterial: 'array', uBiome: 'map' },
    source: unpack + lighting + `const cutout=${name === 'leaves'};\n` + block,
  });
}
