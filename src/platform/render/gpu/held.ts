import type { Attributes, Program } from './layout';
import hand from './hand.wgsl?raw';

const layer = `
fn heldClip(p:vec4f)->vec4f{
  let q=clipSpace(view.projectionMatrix*p);
  return vec4f(q.xy,q.z*.01,q.w);
}
`;
const block =
  layer +
  `
struct Block {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) eye:vec3f,
  @location(2) shade:f32,
  @location(3) @interpolate(flat) layer:f32,
  @location(4) @interpolate(flat) face:u32,
}
@vertex fn vs(@location(0) position:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,
              @location(3) face:f32,@location(4) layer:f32)->Block{
  let eye=obj.modelViewMatrix*vec4f(position,1.);
  let n=normalize(obj.normalMatrix*normal);
  let shade=.55+.45*saturate(dot(n,obj.uKey));
  return Block(heldClip(eye),uv,eye.xyz,shade,layer,u32(face+.5));
}
@fragment fn fs(f:Block)->@location(0) vec4f{
  var index=f.layer;
  var uv=vec2f(f.uv.x,1.-f.uv.y);
  if(index<0.){
    if(f.face<3u){index=obj.layersA[f.face];}else{index=obj.layersB[f.face-3u];}
  }else{
    uv=clamp(uv,vec2f(1./64.),vec2f(1.-1./64.));
  }
  let a=textureSample(uAlbedo,uAlbedoSampler,uv,i32(index));
  let glow=textureSample(uMaterial,uMaterialSampler,uv,i32(index)).a;
  if(obj.uCutout>.5&&a.a<.5){discard;}
  var base=a.rgb;
  if(obj.uTintMode>1.5){base*=obj.uTint;}
  else if(obj.uTintMode>.5){base=mix(base,base*obj.uTint,1.-a.a);}
  let nearest=min(distance(f.eye,obj.uRight),distance(f.eye,obj.uLeft));
  let occlusion=mix(.46,1.,smoothstep(.02,.137,nearest));
  return vec4f(base*obj.uLight*f.shade*occlusion+base*glow*3.,1.);
}
`;

const line =
  layer +
  `
struct Line {
  @builtin(position) pos:vec4f,
  @location(0) edge:f32,
}
@vertex fn vs(@location(0) p:vec3f)->Line{
  let t=p.x+.5;
  var point=mix(obj.uStart,obj.uEnd,t);
  var dir=obj.uEnd-obj.uStart;
  point.y-=4.*obj.uSag*t*(1.-t);
  dir.y-=4.*obj.uSag*(1.-2.*t);
  let eye=obj.modelViewMatrix*vec4f(point,1.);
  let dv=rotation(obj.modelViewMatrix)*dir;
  let tangent=dv.xy*eye.z-eye.xy*dv.z;
  let perp=vec2f(-tangent.y,tangent.x)/max(length(tangent),1e-6);
  let offset=perp*(p.y*obj.uWidth*eye.z/view.projectionMatrix[1][1]);
  return Line(heldClip(vec4f(eye.xy-offset,eye.zw)),p.y);
}
@fragment fn fs(f:Line)->@location(0) vec4f{
  return vec4f(obj.uColor,.94*(1.-smoothstep(.36,1.,abs(f.edge))));
}
`;

const fingers = `
  var p=position;
  var n=normal;
  if(fold.w<.5){
    let curl=1.-obj.uRelax;
    if(fold.w< -1.5){
      let tip=hinge(.69*curl);
      p=vec3f(p.x,tip*(p.yz-hinges.zw)+hinges.zw);
      n=vec3f(n.x,tip*n.yz);
    }
    if(fold.w< -.5){
      let middle=hinge(1.04*curl);
      p=vec3f(p.x,middle*(p.yz-hinges.xy)+hinges.xy);
      n=vec3f(n.x,middle*n.yz);
    }
    let rot=hinge(fold.z*curl);
    p=vec3f(p.x,rot*(p.yz-fold.xy)+fold.xy);
    n=vec3f(n.x,rot*n.yz);
  }else{
    let rot=hinge(fold.z*obj.uRelax);
    p=vec3f(rot*(p.xz-fold.xy)+fold.xy,p.y).xzy;
    n=vec3f(rot*n.xz,n.y).xzy;
  }
`;
const model = { position: 'float32x3', normal: 'float32x3', uv: 'float32x2' } as const;
const lights = { normalMatrix: 'mat3x3f', uLight: 'vec3f', uKey: 'vec3f', uRight: 'vec3f', uLeft: 'vec3f' } as const;
export const held: Program[] = [
  {
    name: 'heldBlock',
    source: block,
    maps: { uAlbedo: 'array', uMaterial: 'array' },
    attributes: { ...model, face: 'float32', layer: 'float32' },
    fields: { ...lights, layersA: 'vec3f', layersB: 'vec3f', uCutout: 'f32', uTintMode: 'f32', uTint: 'vec3f' },
  },
  {
    name: 'heldEffect',
    source: line,
    attributes: { position: 'float32x3' },
    fields: { uStart: 'vec3f', uEnd: 'vec3f', uSag: 'f32', uWidth: 'f32', uColor: 'vec3f' },
  },
];

for (const palm of [false, true])
  for (const contact of [false, true]) for (const painted of palm ? [false] : [false, true]) {
    const attributes: Attributes = { ...model };
    let args = '@location(0) position:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f';
    if (palm) {
      attributes.fold = 'float32x4';
      attributes.hinges = 'float32x4';
      args += ',@location(3) fold:vec4f,@location(4) hinges:vec4f';
    }
    if (contact) {
      attributes.crease = 'float32x3';
      args += `,@location(${palm ? 5 : 3}) crease:vec3f`;
    }
    if (painted) {
      attributes.color = 'float32x3';
      args += `,@location(${contact ? 4 : 3}) color:vec3f`;
    }
    held.push({
      name: 'heldItem' + (palm ? 'Palm' : '') + (contact ? 'Contact' : '') + (painted ? 'Color' : ''),
      attributes,
      maps: { uAtlas: 'map', uMaterialMap: 'map', uEmissive: 'map' },
      fields: { ...lights, uRelax: 'f32', uMaterial: 'vec2f', uFinish: 'vec4f' },
      source:
        layer +
        `const contact=${contact};\n` +
        hand +
        `
    @vertex fn vs(${args})->Item{
      ${palm ? fingers : 'let p=position;let n=normal;'}
      return item(p,n,uv,${contact ? 'crease' : 'vec3f(1.)'},${painted ? 'color' : 'vec3f(1.)'});
    }`,
    });
  }
