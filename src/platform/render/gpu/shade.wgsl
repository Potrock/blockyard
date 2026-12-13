const taps =
  array<vec2f, 8>(
    vec2f(-.7071, .7071),
    vec2f(0., -.875),
    vec2f(.5303, .5303),
    vec2f(-.625, 0.),
    vec2f(.3536, -.3536),
    vec2f(0., .375),
    vec2f(-.1768, -.1768),
    vec2f(.125, 0.),
  );

fn shadowFactor(coord: vec4f, pixel: vec2f, rel: vec3f, ndl: f32) -> f32 {
  let params = view.uShadowParams;
  if (params.w < .5) {
    return 1.;
  }
  let sc = coord.xyz / coord.w;
  if (any(sc.xy <= vec2f(.002)) || any(sc.xy >= vec2f(.998)) || sc.z >= 1.) {
    return 1.;
  }
  let a = ign(pixel) * TAU;
  let rot = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
  let r = params.x * 1.75;
  let bias = .00004 + .00014 * (1. - ndl);
  var total = 0.;
  for (var i = 0; i < 8; i++) {
    total += textureSampleCompareLevel(uShadowMap, uShadowMapSampler, sc.xy + rot * taps[i] * r, sc.z - bias);
  }
  return mix(total * .125, 1., smoothstep(params.y * .8, params.y * .97, length(rel.xz)));
}
