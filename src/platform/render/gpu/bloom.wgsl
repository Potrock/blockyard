fn sampleOffset(uv: vec2f, delta: vec2f) -> vec3f {
  return textureSampleLevel(uSrc, uSrcSampler, uv + obj.uTexel * delta, 0.).rgb;
}

fn karis(c: vec3f) -> vec4f {
  return vec4f(c, 1.) / (1. + luma(c));
}

fn reduce(uv: vec2f, prefilter: bool, threshold: vec2f) -> vec3f {
  let a = sampleOffset(uv, vec2f(-2, 2));
  let b = sampleOffset(uv, vec2f(0, 2));
  let c = sampleOffset(uv, vec2f(2, 2));
  let d = sampleOffset(uv, vec2f(-2, 0));
  let e = sampleOffset(uv, vec2f(0, 0));
  let f = sampleOffset(uv, vec2f(2, 0));
  let g = sampleOffset(uv, vec2f(-2, -2));
  let h = sampleOffset(uv, vec2f(0, -2));
  let i = sampleOffset(uv, vec2f(2, -2));
  let center =
    sampleOffset(uv, vec2f(-1, 1))
      + sampleOffset(uv, vec2f(1, 1))
      + sampleOffset(uv, vec2f(-1, -1))
      + sampleOffset(uv, vec2f(1, -1));
  if (!prefilter) {
    return (e + center) * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625;
  }
  let groups =
    karis((a + b + d + e) * .25)
      + karis((b + c + e + f) * .25)
      + karis((d + e + g + h) * .25)
      + karis((e + f + h + i) * .25)
      + karis(center * .25) * 4.;
  let col = groups.rgb / groups.w;
  let br = max(col.x, max(col.y, col.z));
  let rq = clamp(br - threshold.x + threshold.y, 0., 2. * threshold.y);
  let factor = max(rq * rq / (4. * threshold.y + .00001), br - threshold.x) / max(br, .00001);
  return col * factor;
}

fn expand(uv: vec2f, r: f32) -> vec3f {
  let corners =
    sampleOffset(uv, vec2f(-r, r))
      + sampleOffset(uv, vec2f(r, r))
      + sampleOffset(uv, vec2f(-r, -r))
      + sampleOffset(uv, vec2f(r, -r));
  let edges =
    sampleOffset(uv, vec2f(-r, 0))
      + sampleOffset(uv, vec2f(r, 0))
      + sampleOffset(uv, vec2f(0, -r))
      + sampleOffset(uv, vec2f(0, r));
  return (sampleOffset(uv, vec2f(0)) * 4. + edges * 2. + corners) / 16.;
}
