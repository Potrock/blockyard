import type { Program, Attributes, Fields } from './layout';
import { illumination, lighting } from './terrain';
import body from './body.wgsl?raw';
import entity from './entity.wgsl?raw';

const probe = { uProbe: 'vec2f', uTint: 'vec4f' } as const;
const depthFields = `
struct Depth {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) layer:f32,
}
fn depth(p:vec3f,uv:vec2f,layer:f32)->Depth{
  return Depth(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(p,1.)),uv,layer);
}
`;

const prop = `
@vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) layer:f32,
             @location(3) normal:vec3f,@location(4) ao:f32)->Body{
  return place(p,normal,uv,vec3f(1.),layer,ao);
}
@fragment fn fs(f:Body)->@location(0) vec4f{
  let uv=vec2f(f.uv.x,1.-f.uv.y);
  let layer=i32(f.layer);
  let albedo=textureSample(uAlbedo,uAlbedoSampler,uv,layer);
  let mat=textureSample(uMaterial,uMaterialSampler,uv,layer);
  if(albedo.a<.5){discard;}
  let N=normalize(f.normal);
  let light=probe(f,N);
  let halfV=normalize(view.uLightDir-normalize(f.rel));
  let spec=pow(saturate(dot(N,halfV)),8.+mat.b*120.)*mat.b*.6*light.vis;
  let color=albedo.rgb*(light.direct+(light.ambient+light.torch)*f.ao+view.uMinLight)+view.uLightColor*spec;
  return finish(f,color+albedo.rgb*mat.a*3.);
}
`;
const propDepth = `
@vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) layer:f32)->Depth{
  return depth(p,uv,layer);
}
@fragment fn fs(f:Depth){
  if(textureSample(uAlbedo,uAlbedoSampler,vec2f(f.uv.x,1.-f.uv.y),i32(f.layer)).a<.5){discard;}
}
`;

const props = { position: 'float32x3', uv: 'float32x2', layer: 'float32' } as const;
export const bodies: Program[] = [
  {
    name: 'prop',
    attributes: { ...props, normal: 'float32x3', ao: 'float32' },
    fields: probe,
    maps: { ...illumination, uAlbedo: 'array', uMaterial: 'array' },
    source: lighting + body + prop,
  },
  { name: 'propShadow', attributes: props, maps: { uAlbedo: 'array' }, source: depthFields + propDepth },
];

const skin = `
fn skinMatrix(index:vec4u,weight:vec4f)->mat4x4f{
  let offset=u32(obj.skinOffset);
  let j=index+offset+2u;
  var m=weight.x*bones[j.x];
  if(any(weight.yzw!=vec3f(0.))){
    m+=weight.y*bones[j.y]+weight.z*bones[j.z]+weight.w*bones[j.w];
  }
  return bones[offset+1u]*m*bones[offset];
}
`;
for (const mode of ['', 'ByteSkin', 'Skin', 'Copies'])
  for (const shadow of [false, true])
    for (const painted of shadow ? [false] : [false, true]) {
      const copies = mode === 'Copies';
      if (painted && copies) continue;
      const attributes: Attributes = { position: 'float32x3', uv: 'float32x2' };
      const fields: Fields = {};
      let args = '@location(0) position:vec3f,@location(1) uv:vec2f';
      if (copies) {
        attributes.iAxisX = 'float32x4';
        attributes.iAxisY = 'float32x4';
        attributes.iAxisZ = 'float32x4';
        args += ',@location(2) ax:vec4f,@location(3) ay:vec4f,@location(4) az:vec4f';
      } else if (mode) {
        fields.skinOffset = 'f32';
        attributes.skinIndex = mode === 'ByteSkin' ? 'uint8x4' : 'uint32x4';
        attributes.skinWeight = mode === 'ByteSkin' ? 'unorm8x4' : 'float32x4';
        args += ',@location(2) joints:vec4u,@location(3) weights:vec4f';
      }
      if (!shadow) {
        attributes.normal = 'float32x3';
        args += `,@location(${copies ? 5 : mode ? 4 : 2}) normal:vec3f`;
        if (painted) {
          attributes.color = 'float32x3';
          args += `,@location(${mode ? 5 : 3}) color:vec3f`;
        }
      }
      const pos = copies
        ? 'let axes=mat3x3f(ax.xyz,ay.xyz,az.xyz);let p=axes*position+vec3f(ax.w,ay.w,az.w);'
        : mode
          ? 'let skin=skinMatrix(joints,weights);let p=(skin*vec4f(position,1.)).xyz;'
          : 'let p=position;';
      const normal = copies ? 'axes*normal' : mode ? 'rotation(skin)*normal' : 'normal';
      const name = (shadow ? 'entityShadow' : 'entity') + mode + (painted ? 'Color' : '');
      const vertex = (mode && !copies ? skin : '') + `@vertex fn vs(${args})->`;
      if (shadow)
        bodies.push({
          name,
          attributes,
          fields,
          maps: { uAtlas: 'map' },
          source:
            depthFields +
            vertex +
            `Depth{${pos}return depth(p,uv,0.);}
      @fragment fn fs(f:Depth){if(textureSample(uAtlas,uAtlasSampler,f.uv).a<.5){discard;}}`,
        });
      else
        bodies.push({
          name,
          attributes,
          fields: { ...fields, ...probe, uOpacity: 'f32', uBaseColorFactor: 'vec3f', uMaterial: 'vec2f' },
          maps: { ...illumination, uAtlas: 'map', uEmissiveMap: 'map', uMaterialMap: 'map' },
          source: lighting + body + vertex + `Body{${pos}return place(p,${normal},uv,${painted ? 'color' : 'vec3f(1.)'},0.,1.);}` + entity,
        });
    }
