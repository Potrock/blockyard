struct Weather {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
}

fn unit(seed: u32) -> f32 {
  var x = ((seed >> 16u) ^ seed) * 0x7feb352du;
  x = ((x >> 15u) ^ x) * 0x846ca68bu;
  return f32((x >> 16u) ^ x) * (1. / 4294967296.);
}

@vertex
fn vs(@builtin(instance_index) id: u32, @location(0) position: vec3f) -> Weather {
  let seed = id * 5u + 211u;
  let random = vec3f(unit(seed), unit(seed + 1u), unit(seed + 2u));
  let phase = unit(seed + 3u) * TAU;
  let f = unit(seed + 4u);
  let rain = obj.uKind == 0.;
  let snow = obj.uKind == 1.;
  let petals = obj.uKind == 2.;
  let bugs = obj.uKind == 3.;
  let tempo = select(obj.uTime * (.87 + .43 * f) + phase, 0., rain);
  let span = vec3f(23., select(14., 5.8, bugs), 23.);
  let drift =
    vec3f(sin(tempo), sin(tempo * 1.8) * .48, cos(tempo * .72)) * select(select(select(.64, .83, bugs), .32, snow), 0., rain);
  let r = fract(random + (obj.uShift + drift - view.cameraPosition) / span + .5) * span - span * .5;
  let p = view.cameraPosition + r;
  let at = floor(p.xz) - obj.uOrigin;
  let y = textureLoad(uRoof, clamp(vec2i(at), vec2i(0), vec2i(31)), 0).r;
  let dist = length(r);
  var a = smoothstep(.72, 2.2, dist) * (1. - smoothstep(8.6, 11.4, dist));
  a *= 1. - smoothstep(.35, .499, abs(r.y) / span.y);
  a *= smoothstep(y - .03, y + select(.55, .2, rain), p.y);
  if (bugs) {
    a *= .45 + .55 * pow(.5 + .5 * sin(tempo * 2.08), 2.);
  }
  let eye = view.viewMatrix * vec4f(p, 1.);
  if (a <= .001 || eye.z >= -.1) {
    return Weather(vec4f(2., 2., 2., 1.), vec2f(0.), vec4f(0.));
  }
  var uv = position.xy;
  var color: vec3f;
  var offset: vec2f;
  if (rain) {
    let line = rotation(view.viewMatrix) * vec3f(obj.uWind.x, -17., obj.uWind.y);
    let streak = line.xy - line.z * (eye.xy / eye.z);
    let size = max(.0035, -eye.z * .00058);
    let axis = streak / max(length(streak), .001);
    offset = axis * uv.y * clamp(length(streak) * (.005 + .004 * f), size, .25) + vec2f(axis.y, -axis.x) * uv.x * size;
    color = vec3f(.43, .7, .96) * (.34 + obj.uLight);
    a *= .45;
  } else {
    let w = (.65 + f * .68) * select(select(.022, .053, petals), .026, snow);
    if (petals) {
      uv.x *= .28 + .73 * abs(sin(tempo * 1.7));
    }
    let c = cos(tempo);
    let s = sin(tempo);
    offset = mat2x2f(c, s, -s, c) * uv * w;
    if (snow) {
      color = vec3f(.87, .96, 1.) * (.18 + obj.uLight);
    } else if (petals) {
      color = mix(vec3f(1., .14, .25), vec3f(1., .62, .59), f) * (.21 + obj.uLight);
    } else {
      color = vec3f(3.6, 2.8, .62) * (.6 + f);
    }
  }
  return Weather(clipSpace(view.projectionMatrix * vec4f(eye.xy + offset, eye.zw)), position.xy, vec4f(color, a));
}

@fragment
fn fs(f: Weather) -> @location(0) vec4f {
  var a = f.color.a;
  if (obj.uKind == 0.) {
    a *= 1. - .77 * smoothstep(.16, 1., f.uv.y);
  } else if (obj.uKind == 3.) {
    a *= 1. - smoothstep(.26, 1., length(f.uv));
  } else if (abs(f.uv.x) + abs(f.uv.y) > 1.64) {
    discard;
  }
  return vec4f(f.color.rgb, a);
}
