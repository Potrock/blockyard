struct Body {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(perspective, centroid) uv: vec2f,
  @location(1) normal: vec3f,
  @location(2) rel: vec3f,
  @location(3) world: vec3f,
  @location(4) shadow: vec4f,
  @location(5) rgb: vec3f,
  @location(6) @interpolate(flat) layer: f32,
  @location(7) ao: f32,
}

fn place(p: vec3f, n: vec3f, uv: vec2f, color: vec3f, layer: f32, ao: f32) -> Body {
  let eye = obj.modelViewMatrix * vec4f(p, 1.);
  let rot = rotation(view.viewMatrix);
  let normal = normalize(rotation(obj.modelMatrix) * n);
  let shadow = view.uShadowFromView * vec4f(eye.xyz + rot * normal * view.uShadowParams.z, 1.);
  return
    Body(
      clipSpace(view.projectionMatrix * eye),
      uv,
      normal,
      transpose(rot) * eye.xyz,
      (obj.modelMatrix * vec4f(p, 1.)).xyz,
      shadow,
      color,
      layer,
      ao,
    );
}

struct Light {
  direct: vec3f,
  ambient: vec3f,
  torch: vec3f,
  sky: f32,
  ndl: f32,
  vis: f32,
}

fn probe(f: Body, n: vec3f) -> Light {
  let sky = obj.uProbe.x;
  let blk = max(obj.uProbe.y, 0.);
  let ndl = saturate(dot(n, view.uLightDir));
  var vis = 0.;
  if (ndl > 0. && view.uLightDir.y > -.05) {
    vis = shadowFactor(f.shadow, f.pos.xy, f.rel, ndl) * smoothstep(.25, .8, sky) * cloudShadow(f.world);
  }
  let direct = view.uLightColor * ndl * vis;
  let ambient = mix(view.uAmbientGround, view.uAmbientSky, n.y * .5 + .5) * max(sky * sky, .04);
  let torch = view.uBlockLight * (pow(blk, 3.2) * 1.8 + blk * .06);
  return Light(direct, ambient, torch, sky, ndl, vis);
}

fn finish(f: Body, color: vec3f) -> vec4f {
  let tinted = mix(color, obj.uTint.rgb * (.35 + luma(color) * .8), obj.uTint.a);
  return vec4f(applyFog(tinted, f.rel, f.world.y, obj.uProbe.x), 1.);
}
