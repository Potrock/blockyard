const PI = 3.14159265359;
const TAU = 6.28318530718;

fn luma(c: vec3f) -> f32 {
  return dot(c, vec3f(.2126, .7152, .0722));
}

fn hash12(p: vec2f) -> f32 {
  var a = fract(p.xyx * .1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}

fn hash22(p: vec2f) -> vec2f {
  var a = fract(p.xyx * vec3f(.1031, .1030, .0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy);
}

fn hash13(p: vec3f) -> f32 {
  var a = fract(p * .1031);
  a += dot(a, a.zyx + 31.32);
  return fract((a.x + a.y) * a.z);
}

fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715))));
}

fn skyLutUV(d: vec3f) -> vec2f {
  let az = atan2(d.z, d.x);
  let el = asin(clamp(d.y, -1., 1.));
  return vec2f(az / TAU + .5, .5 + .5 * sign(el) * sqrt(abs(el) / (.5 * PI)));
}

fn skyLutDir(uv: vec2f) -> vec3f {
  let az = (uv.x - .5) * TAU;
  let t = uv.y * 2. - 1.;
  let el = sign(t) * t * t * .5 * PI;
  return vec3f(cos(az) * cos(el), sin(el), sin(az) * cos(el));
}

fn rotation(m: mat4x4f) -> mat3x3f {
  return mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz);
}
