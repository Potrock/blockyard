import type { Program } from './layout';
import weather from './weather.wgsl?raw';
import particles from './particles.wgsl?raw';

const solid = `
@vertex fn vs(@location(0) position:vec3f)->@builtin(position) vec4f{
  return clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(position,1.));
}
@fragment fn fs()->@location(0) vec4f{return obj.baseColor;}
`;
const shape = `
struct Shape {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
}
`;
const plane =
  shape +
  `
@vertex fn vs(@location(0) position:vec3f,@location(1) uv:vec2f)->Shape{
  return Shape(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(position,1.)),uv);
}
`;

const picture =
  plane +
  `
@fragment fn fs(f:Shape)->@location(0) vec4f{
  let uv=(obj.mapMatrix*vec3f(f.uv,1.)).xy;
  let c=obj.baseColor*textureSample(baseMap,baseMapSampler,uv);
  if(c.a<obj.alphaTest){discard;}
  return c;
}
`;
const glow =
  plane +
  `
@fragment fn fs(f:Shape)->@location(0) vec4f{
  var a=0.;
  if(obj.uMode<.5){
    let edge=saturate(1.-abs(f.uv.x-.5)*2.);
    a=edge*edge*pow(saturate(1.-f.uv.y),1.5)*(.8+.2*sin(obj.uTime*4.+f.uv.y*12.));
  }else if(obj.uMode<1.5){
    let d=length(f.uv-.5)*2.;
    a=smoothstep(.62,.88,d)*(1.-smoothstep(.9,1.,d));
  }else if(obj.uMode<2.5){
    let d=length(f.uv-.5)*2.;
    a=pow(saturate(1.-d),2.2);
  }else{
    let across=saturate(1.-abs(f.uv.x-.5)*2.);
    let along=smoothstep(0.,.18,f.uv.y)*(1.-smoothstep(.82,1.,f.uv.y));
    a=saturate(pow(across,.9)*along*1.25);
    let core=pow(across,5.)*along;
    return vec4f(mix(obj.uColor,vec3f(1.),core*.3)*obj.uIntensity,a);
  }
  return vec4f(obj.uColor*a*obj.uIntensity,1.);
}
`;
const contactShadow = `
struct Footprint {
  @builtin(position) pos:vec4f,
  @location(0) point:vec3f,
}
@vertex fn vs(@location(0) p:vec3f,@location(1) at:vec4f,@location(2) strength:f32)->Footprint{
  let world=at.xyz+p*at.w;
  return Footprint(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(world,1.)),vec3f(p.xz,strength));
}
@fragment fn fs(f:Footprint)->@location(0) vec4f{
  let a=max(0.,1.-dot(f.point.xy,f.point.xy));
  return vec4f(.003,.006,.016,f.point.z*a*a);
}
`;
const rubble = `
struct Chip{
  @builtin(position) pos:vec4f,
  @location(0) color:vec3f,
}
fn turn(q:vec4f,v:vec3f)->vec3f{return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
@vertex fn vs(@location(0) pos:vec3f,@location(1) normal:vec3f,@location(2) at:vec4f,
 @location(3) q:vec4f,@location(4) color:vec3f)->Chip{
  let p=turn(q,pos*at.w)+at.xyz;
  let n=turn(q,normal);
  let shade=.62+.28*n.y+.35*max(dot(n,obj.uSunDir),0.);
  return Chip(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(p,1.)),color*obj.uLight*shade);
}
@fragment fn fs(f:Chip)->@location(0) vec4f{return vec4f(f.color,1.);}
`;
const beam =
  shape +
  `
@vertex fn vs(@location(0) p:vec3f)->Shape{
  let a=(obj.modelViewMatrix*vec4f(obj.uBase,1.)).xyz;
  let b=(obj.modelViewMatrix*vec4f(obj.uTip,1.)).xyz;
  var point=mix(a,b,p.y);
  let dir=select(vec3f(0,1,0),normalize(b-a),length(b-a)>1e-5);
  let side=cross(dir,normalize(-point));
  point+=(select(vec3f(1,0,0),normalize(side),length(side)>1e-4)*p.x+dir*p.z)*obj.uRadius;
  return Shape(clipSpace(view.projectionMatrix*vec4f(point,1.)),p.xz);
}
@fragment fn fs(f:Shape)->@location(0) vec4f{
  let d=length(f.uv);
  if(d>=1.){discard;}
  let core=1.-smoothstep(obj.uCore*.55,obj.uCore,d);
  let inner=exp(-d*d*9.);
  let haze=exp(-d*d*2.4)*(1.-d);
  let color=obj.uColor*(inner*1.1+haze*.45)+mix(obj.uColor,vec3f(1.),.85)*core*1.8;
  return vec4f(color*obj.uIntensity,saturate(inner*.3+core));
}
`;
const ribbon = `
struct Ribbon{
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) strength:f32,
}
@vertex fn vs(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) strength:f32)->Ribbon{
  return Ribbon(clipSpace(view.projectionMatrix*obj.modelViewMatrix*vec4f(p,1.)),uv,strength);
}
@fragment fn fs(f:Ribbon)->@location(0) vec4f{
  let fade=f.strength*pow(saturate(1.-f.uv.x),2.8)*smoothstep(.15,1.,f.uv.y)*(.3+.7*f.uv.y*f.uv.y);
  return vec4f(obj.uColor*fade*obj.uIntensity,0.);
}
`;
const position = { position: 'float32x3' } as const;
const uv = { ...position, uv: 'float32x2' } as const;
const light = { uColor: 'vec3f', uIntensity: 'f32' } as const;

export const effects: Program[] = [
  { name: 'contactShadow', attributes: { ...position, iPos: 'float32x4', iStrength: 'float32' }, source: contactShadow },
  { name: 'fx', attributes: uv, fields: { ...light, uMode: 'f32', uTime: 'f32' }, source: glow },
  { name: 'solid', attributes: position, fields: { baseColor: 'vec4f' }, source: solid },
  { name: 'line', attributes: position, fields: { baseColor: 'vec4f' }, source: solid },
  {
    name: 'picture',
    attributes: uv,
    fields: { baseColor: 'vec4f', mapMatrix: 'mat3x3f', alphaTest: 'f32' },
    maps: { baseMap: 'map' },
    source: picture,
  },
  {
    name: 'rubble',
    source: rubble,
    fields: { uLight: 'vec3f', uSunDir: 'vec3f' },
    attributes: { ...position, normal: 'float32x3', iPos: 'float32x4', iRot: 'float32x4', iColor: 'float32x3' },
  },
  {
    name: 'particles',
    source: particles,
    particles: true,
    fields: { uLight: 'vec3f', uScale: 'f32' },
    attributes: { ...position, color: 'float32x4', size: 'float32', glow: 'float32' },
  },
  {
    name: 'weather',
    source: weather,
    attributes: position,
    fields: { uWind: 'vec2f', uShift: 'vec3f', uOrigin: 'vec2f', uTime: 'f32', uKind: 'f32', uLight: 'vec3f' },
    maps: { uRoof: 'load' },
  },
  { name: 'beam', source: beam, attributes: position, fields: { ...light, uBase: 'vec3f', uTip: 'vec3f', uRadius: 'f32', uCore: 'f32' } },
  { name: 'ribbon', source: ribbon, attributes: { ...uv, strength: 'float32' }, fields: light },
];
