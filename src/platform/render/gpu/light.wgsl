// ---------------------------------------------------------------------------------------------
// Lighting environment, shadows, clouds and fog shared by terrain and water.
// ---------------------------------------------------------------------------------------------

fn cloudCoverage(p: vec2f) -> f32 {
  if (view.uCloud.x < 0.0) {
    return 0.0;
  }
  let uv = p * (1.0 / 2600.0) + view.uCloud.yz;
  let base = textureSampleLevel(uNoise, uNoiseSampler, uv, 0.).r;
  let billow = textureSampleLevel(uNoise, uNoiseSampler, uv * 2.1 + vec2f(0.37, 0.11), 0.).b;
  let detail = textureSampleLevel(uNoise, uNoiseSampler, uv * 5.3 + vec2f(0.71, 0.29), 0.).g;
  let n = base * 0.62 + billow * 0.3 + detail * 0.12;
  let c = view.uCloud.x;
  return smoothstep(0.66 - c * 0.28, 0.8 - c * 0.28, n);
}

// Cloud shadow on the ground for the dominant light.
fn cloudShadow(worldPos: vec3f) -> f32 {
  if (view.uCloud.x < 0.0) {
    return 1.0;
  }
  let t = (view.uCloud.w - worldPos.y) / max(view.uLightDir.y, 0.08);
  let p = worldPos.xz + view.uLightDir.xz * t;
  return 1.0 - cloudCoverage(p) * 0.32;
}

fn skyRadiance(dir: vec3f) -> vec3f {
  if (view.uVoid > 1.5) {
    // High-altitude daylight. Match the far fog to the same pale blue beneath the islands.
    let sky = textureSampleLevel(uSkyLut, uSkyLutSampler, skyLutUV(normalize(vec3f(dir.x, max(0.02, dir.y), dir.z))), 0.).rgb;
    let high = vec3f(0.052, 0.315, 1.05);
    let low = vec3f(0.26, 0.74, 1.55);
    var air = mix(low, high, smoothstep(-0.17, 0.56, dir.y));
    air *= 1.0 - 0.42 * smoothstep(0.18, 0.87, -dir.y);
    return mix(sky, air, 0.9 * smoothstep(0.0, 0.42, view.uSunDir.y));
  }
  if (view.uVoid > 0.5 && dir.y < 0.02) {
    // Below the horizon of a void world: the horizon haze deepening into a dusky abyss.
    let hz = textureSampleLevel(uSkyLut, uSkyLutSampler, skyLutUV(normalize(vec3f(dir.x, 0.02, dir.z))), 0.).rgb;
    let deep = view.uAmbientSky * vec3f(0.20, 0.32, 0.65) + hz * 0.032;
    return mix(hz, deep, smoothstep(0.0, 0.7, -dir.y + 0.02));
  }
  return textureSampleLevel(uSkyLut, uSkyLutSampler, skyLutUV(dir), 0.).rgb;
}

// Aerial perspective + render-distance fade. `skyVis` darkens fog seen deep underground.
fn applyFog(color: vec3f, rel: vec3f, worldY: f32, skyVis: f32) -> vec3f {
  let dist = length(rel);
  let dir = rel / max(dist, 1e-4);
  var fogCol = skyRadiance(vec3f(dir.x, max(dir.y, select(-0.2, -1.0, view.uVoid > 0.5)), dir.z));
  fogCol *= mix(0.06, 1.0, smoothstep(0.0, 0.55, skyVis));
  let heightF = exp(-max(worldY - 63.0, 0.0) * 0.011);
  let haze = 1.0 - exp(-dist * view.uFog.x * heightF);
  // Short-range haze must not pick up the full-atmosphere Mie glow around the sun.
  let hazeCol = mix(fogCol / (1.0 + luma(fogCol) * 0.75), view.uAmbientSky * 0.59 * skyVis, 0.39);
  let hazed = mix(color, hazeCol, haze);
  let edge = smoothstep(view.uFog.y, view.uFog.z, dist);
  return mix(hazed, fogCol, edge);
}

fn D_GGX(NoH: f32, a: f32) -> f32 {
  var a2 = a * a;
  let f = (NoH * a2 - NoH) * NoH + 1.0;
  return a2 / (PI * f * f + 1e-7);
}

fn V_SmithGGX(NoV: f32, NoL: f32, a: f32) -> f32 {
  let a2 = a * a;
  let gl = NoV * sqrt((-NoL * a2 + NoL) * NoL + a2);
  let gv = NoL * sqrt((-NoV * a2 + NoV) * NoV + a2);
  return 0.5 / (gl + gv + 1e-5);
}
