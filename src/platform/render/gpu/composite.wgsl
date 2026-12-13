// ACES filmic fit, adapted from the engine's GLSL colour pipeline.
fn aces(c: vec3f) -> vec3f {
  let into = mat3x3f(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  let fromFilm = mat3x3f(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  let v = into * c;
  let a = v * (v + .0245786) - .000090537;
  let b = v * (.983729 * v + .4329510) + .238081;
  return saturate(fromFilm * (a / b));
}

fn srgb(c: vec3f) -> vec3f {
  return select(c * 12.92, 1.055 * pow(c, vec3f(1. / 2.4)) - .055, c >= vec3f(.0031308));
}

fn sceneAt(uv: vec2f) -> vec3f {
  return textureSampleLevel(uScene, uSceneSampler, uv, 0.).rgb;
}

// Low-contrast edge detail at reduced resolution. Operate on the HDR target
// in this same pass, without a full-frame transfer through a second canvas.
fn detail(uv: vec2f, c: vec3f) -> vec3f {
  let stepUV = 1. / vec2f(textureDimensions(uScene));
  let dx = vec2f(stepUV.x, 0.);
  let dy = vec2f(0., stepUV.y);
  let left = sceneAt(uv - dx);
  let right = sceneAt(uv + dx);
  let up = sceneAt(uv + dy);
  let down = sceneAt(uv - dy);
  let hi = max(max(left, right), max(up, down));
  let lo = min(min(left, right), min(up, down));
  let gain = .42 * (1. - smoothstep(.06, .52, luma(hi - lo)));
  return clamp(c + gain * (c - (left + right + up + down) * .25), max(vec3f(0.), min(c, lo) - .012), max(c, hi) + .012);
}

@fragment
fn fs(f: Quad) -> @location(0) vec4f {
  var uv = f.uv;
  if (obj.uUnderwater > .5) {
    uv += vec2f(sin(uv.y * 24. + view.uTime * 2.1), cos(uv.x * 19. + view.uTime * 1.7)) * .0022;
  }
  var c = sceneAt(uv);
  if (f32(textureDimensions(uScene).x) < view.resolution.x * .98) {
    c = detail(uv, c);
  }
  if (obj.uBloomStrength > 0.) {
    c += textureSampleLevel(uBloom, uBloomSampler, uv, 0.).rgb * obj.uBloomStrength;
  }
  if (any(obj.uRayColor > vec3f(0.))) {
    c += textureSampleLevel(uRays, uRaysSampler, uv, 0.).rgb * obj.uRayColor;
  }
  if (obj.uUnderwater > .5) {
    let hot = obj.uUnderwater > 1.5;
    let amount = 1. - exp(-linearDepth(uv) * select(.07, 1.2, hot));
    c = mix(c * select(vec3f(.55, .85, .95), vec3f(1.), hot), obj.uWaterFog, amount);
  }
  c = aces(max(c * obj.uExposure, vec3f(0.)));
  c = mix(vec3f(luma(c)), c, obj.uSaturation);
  c = c * c * (3. - 2. * c) * .18 + c * .82;
  let q = f.uv - .5;
  c *= 1. - obj.uVignette * dot(q, q) * 1.6;
  c = srgb(saturate(c));
  c += (ign(f.pos.xy + fract(view.uTime) * 91.) - .5) / 255.;
  return vec4f(c, 1.);
}
