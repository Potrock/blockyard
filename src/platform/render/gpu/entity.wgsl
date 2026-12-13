@fragment
fn fs(f: Body, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let texel = textureSample(uAtlas, uAtlasSampler, f.uv);
  let mr = textureSample(uMaterialMap, uMaterialMapSampler, f.uv);
  let glow = textureSample(uEmissiveMap, uEmissiveMapSampler, f.uv).r;
  if (texel.a < .5 || (obj.uOpacity < .999 && ign(f.pos.xy) > obj.uOpacity)) {
    discard;
  }
  let base = texel.rgb * f.rgb * obj.uBaseColorFactor;
  let N = normalize(select(-f.normal, f.normal, front));
  let light = probe(f, N);
  let wrap = saturate(dot(N, view.uLightDir) * .5 + .5) * .12;
  let metal = saturate(obj.uMaterial.x * mr.b);
  let rough = clamp(obj.uMaterial.y * mr.g, .06, 1.);
  var color = base * (1. - metal) * (light.direct + light.ambient * (.85 + wrap) + light.torch + view.uMinLight);
  let V = normalize(-f.rel);
  let NoV = clamp(dot(N, V), .001, 1.);
  let edge = 1. - NoV;
  color += view.uAmbientSky * vec3f(.15, .21, .30) * (edge * edge * edge * light.sky * light.sky);
  if (metal > .001 || rough < .97) {
    let F0 = mix(vec3f(.04), base, metal);
    let a = rough * rough;
    let H = normalize(view.uLightDir + V);
    let F = F0 + (1. - F0) * pow(1. - saturate(dot(V, H)), 5.);
    color += view.uLightColor * D_GGX(saturate(dot(N, H)), a) * V_SmithGGX(NoV, light.ndl, a) * F * light.ndl * light.vis;
    let R = reflect(-V, N);
    var sharp = mix(view.uAmbientSky, view.uAmbientGround, .7) * .6;
    if (R.y > 0.) {
      sharp = skyRadiance(normalize(vec3f(R.x, max(R.y, .02), R.z)));
    }
    let soft = mix(view.uAmbientGround, view.uAmbientSky, R.y * .5 + .5);
    let Fv = F0 + (max(vec3f(1. - rough), F0) - F0) * pow(1. - NoV, 5.);
    let env = mix(sharp, soft, rough) * max(light.sky * light.sky, .05) + light.torch * .5;
    color += env * Fv * mix(1., .35, rough);
  }
  return finish(f, color + base * glow * 4.);
}
