struct Item {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) n: vec3f,
  @location(2) eye: vec3f,
  @location(3) localPos: vec3f,
  @location(4) crease: vec3f,
  @location(5) shade: f32,
  @location(6) tint: vec3f,
}

fn hinge(a: f32) -> mat2x2f {
  return mat2x2f(cos(a), -sin(a), sin(a), cos(a));
}

fn lightAt(n: vec3f) -> f32 {
  return .42 + .45 * max(dot(n, obj.uKey), 0.) + .18 * saturate(n.z);
}

fn item(p: vec3f, localNormal: vec3f, uv: vec2f, crease: vec3f, tint: vec3f) -> Item {
  let n = normalize(obj.normalMatrix * localNormal);
  let eye = obj.modelViewMatrix * vec4f(p, 1.);
  return Item(heldClip(eye), uv, n, eye.xyz, p, crease, lightAt(n), tint);
}

@fragment
fn fs(f: Item, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let a = textureSample(uAtlas, uAtlasSampler, f.uv) * vec4f(f.tint, 1.);
  let mr = textureSample(uMaterialMap, uMaterialMapSampler, f.uv);
  let emission = textureSample(uEmissive, uEmissiveSampler, f.uv).r;
  let metal = saturate(obj.uMaterial.x * mr.b);
  var rough = clamp(obj.uMaterial.y * mr.g, .06, 1.);
  var N = normalize(select(-f.n, f.n, front));
  let V = normalize(-f.eye);
  var shade = f.shade;
  var rim = 0.;
  if (contact && obj.uFinish.w > 0.) {
    let dx = dpdx(f.crease);
    let dy = dpdy(f.crease);
    let scale = inverseSqrt(max(dx * dx + dy * dy, vec3f(1e-10)));
    let d = f.crease * scale;
    let roll = 1. - smoothstep(vec3f(.15), vec3f(2.65), d);
    let outward = -vec2f(dot(dx * scale, roll), dot(dy * scale, roll));
    var tangent = vec3f(outward, 0.);
    tangent -= dot(tangent, N) * N;
    N = normalize(N + tangent * min(1., 2. * obj.uFinish.w));
    shade = lightAt(N);
    rim = 1. - smoothstep(.1, 1.75, min(d.x, min(d.y, d.z)));
    rough = min(rough, 1. - .64 * obj.uFinish.w);
  }
  if (a.a < .5) {
    discard;
  }
  var c = a.rgb * (1. - metal) * obj.uLight * shade;
  if (metal > .001 || rough < .97) {
    let L = obj.uKey;
    let H = normalize(L + V);
    let NoV = clamp(dot(N, V), .001, 1.);
    let NoL = max(dot(N, L), 0.);
    let NoH = max(dot(N, H), 0.);
    let a2 = rough * rough * rough * rough;
    let d = (NoH * a2 - NoH) * NoH + 1.;
    let D = a2 / (PI * d * d + 1e-7);
    let Vis = .5 / (NoL * sqrt(NoV * NoV * (1. - a2) + a2) + NoV * sqrt(NoL * NoL * (1. - a2) + a2) + 1e-5);
    let F0 = mix(vec3f(.04), a.rgb, metal);
    let F = F0 + (1. - F0) * pow(1. - saturate(dot(V, H)), 5.);
    c += obj.uLight * 1.4 * D * Vis * F * NoL;
    let R = reflect(-V, N);
    let up = smoothstep(-.35, .65, R.y);
    let horizon = 1. - smoothstep(.025, .34, abs(R.y - .18));
    let sky = mix(vec3f(.18, .14, .12), vec3f(1.12, 1.25, 1.38), up) + horizon * vec3f(.42, .48, .57);
    let env = obj.uLight * mix(sky, vec3f(.69), rough * rough);
    let Fv = F0 + (max(vec3f(1. - rough), F0) - F0) * pow(1. - NoV, 5.);
    c += env * Fv * mix(1., .4, rough);
  }
  if (contact) {
    if (obj.uFinish.w > 0.) {
      let cell = floor(f.localPos * vec3f(620., 710., 120.));
      var h = fract(cell * .1031);
      h += dot(h, h.yzx + 33.33);
      let grain = fract((h.x + h.y) * h.z) - .5;
      c *= 1. + grain * obj.uFinish.w * mix(.09, .36, metal);
      c += obj.uFinish.rgb * obj.uLight * obj.uFinish.w * (rim * (.34 + .36 * metal) * shade + .025 * max(N.y, 0.));
    }
    let nearest = min(distance(f.eye, obj.uRight), distance(f.eye, obj.uLeft));
    c *= mix(.62, 1., smoothstep(.027, .119, nearest));
  }
  return vec4f(c + a.rgb * emission * 3., 1.);
}
