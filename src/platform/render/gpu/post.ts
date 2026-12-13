import type { Program } from './layout';
import bloom from './bloom.wgsl?raw';
import atmosphere from './atmosphere.wgsl?raw';
import sky from './sky.wgsl?raw';
import light from './light.wgsl?raw';
import composite from './composite.wgsl?raw';

const depth = `
fn readDepth(uv:vec2f)->f32{
  let size=textureDimensions(uDepth);
  let pixel=clamp(vec2i(uv*vec2f(size)),vec2i(0),vec2i(size)-1);
  return textureLoad(uDepth,pixel,0);
}
`;
const linear =
  depth +
  `
fn linearDepth(uv:vec2f)->f32{
  let z=readDepth(uv);
  if(z>=1.){return obj.uFar;}
  return (obj.uNear*obj.uFar)/(obj.uFar*(1.-z)+obj.uNear*z);
}
`;

const rays =
  depth +
  `
@fragment fn fs(f:Quad)->@location(0) vec4f{
  let delta=(f.uv-obj.uSunUV)*(.92/48.);
  var p=f.uv-delta*ign(f.pos.xy);
  var decay=1.;
  var sum=0.;
  for(var i=0;i<48;i++){
    if(all(p>=vec2f(0.))&&all(p<=vec2f(1.))&&readDepth(p)>=.99999){
      let d=length((p-obj.uSunUV)*vec2f(obj.uAspect,1.));
      let k=saturate(1.-d*1.6);
      sum+=k*k*k*decay;
    }
    p-=delta;
    decay*=.965;
  }
  return vec4f(vec3f(sum*obj.uIntensity/48.),1.);
}
`;
const copy =
  linear +
  `
@fragment fn fs(f:Quad)->@location(0) vec4f{
  let c=textureLoad(uColor,vec2i(f.pos.xy),0);
  return vec4f(c.rgb,linearDepth(f.uv));
}
`;

export const post: Program[] = [
  {
    name: 'skyLut',
    screen: true,
    fields: { uMoonDir: 'vec3f', uSunIntensity: 'f32', uMoonIntensity: 'f32', uOvercast: 'f32', uBackdropLight: 'vec4f' },
    maps: { uBackdrop: 'map' },
    source: atmosphere,
  },
  {
    name: 'sky',
    screen: true,
    fields: {
      uInvViewProj: 'mat4x4f',
      uSunDisk: 'vec3f',
      uMoonDisk: 'vec3f',
      uStarRot: 'mat3x3f',
      uMoonDir: 'vec3f',
      uNight: 'f32',
      uBackdropLight: 'vec4f',
      uCameraPos: 'vec3f',
    },
    maps: { uSkyLut: 'map', uNoise: 'map', uCloudBank: 'map', uBackdrop: 'map' },
    source: light + sky,
  },
  {
    name: 'bloomDown',
    screen: true,
    fields: { uTexel: 'vec2f', uThreshold: 'vec4f', uPrefilter: 'f32' },
    maps: { uSrc: 'map' },
    source:
      bloom +
      `
  @fragment fn fs(f:Quad)->@location(0) vec4f{
    return vec4f(clamp(reduce(f.uv,obj.uPrefilter>.5,obj.uThreshold.xy),vec3f(0.),vec3f(60000.)),1.);
  }`,
  },
  {
    name: 'bloomUp',
    screen: true,
    fields: { uTexel: 'vec2f', uRadius: 'f32' },
    maps: { uSrc: 'map' },
    source:
      bloom +
      `
  @fragment fn fs(f:Quad)->@location(0) vec4f{return vec4f(expand(f.uv,obj.uRadius),1.);}`,
  },
];
for (const uDepth of ['depth', 'depth4'] as const) {
  const suffix = uDepth === 'depth4' ? '4' : '';
  post.push(
    { name: 'copy' + suffix, screen: true, fields: { uNear: 'f32', uFar: 'f32' }, maps: { uColor: 'map', uDepth }, source: copy },
    {
      name: 'godrays' + suffix,
      screen: true,
      fields: { uSunUV: 'vec2f', uAspect: 'f32', uIntensity: 'f32' },
      maps: { uDepth },
      source: rays,
    },
    {
      name: 'composite' + suffix,
      screen: true,
      display: true,
      fields: {
        uNear: 'f32',
        uFar: 'f32',
        uUnderwater: 'f32',
        uExposure: 'f32',
        uBloomStrength: 'f32',
        uRayColor: 'vec3f',
        uWaterFog: 'vec3f',
        uSaturation: 'f32',
        uVignette: 'f32',
      },
      maps: { uScene: 'map', uBloom: 'map', uRays: 'map', uDepth },
      source: linear + composite,
    },
  );
}
