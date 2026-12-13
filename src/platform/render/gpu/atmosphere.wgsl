// Physically based single-scattering atmosphere (Rayleigh + Mie + ozone) rendered into a small
// equirectangular LUT that every other pass samples for sky colour, fog and reflections.

const RG: f32 = 6360e3;
const RT: f32 = 6440e3;
const BETA_R: vec3f = vec3f(5.802e-6, 13.558e-6, 33.1e-6);
const BETA_M: vec3f = vec3f(3.996e-6);
const BETA_O: vec3f = vec3f(0.650e-6, 1.881e-6, 0.085e-6);
const HR: f32 = 8000.0;
const HM: f32 = 1200.0;

fn raySphere(ro: vec3f, rd: vec3f, r: f32) -> vec2f {
  let b = dot(ro, rd);
  let c = dot(ro, ro) - r * r;
  var d = b * b - c;
  if (d < 0.0) {
    return vec2f(1e9, -1e9);
  }
  d = sqrt(d);
  return vec2f(-b - d, -b + d);
}

fn scatter(rd: vec3f, L: vec3f, intensity: f32) -> vec3f {
  if (intensity <= 0.0) {
    return vec3f(0.0);
  }
  let ro = vec3f(0.0, RG + 250.0, 0.0);
  var tmax = raySphere(ro, rd, RT).y;
  let tg = raySphere(ro, rd, RG);
  if (tg.x > 0.0) {
    tmax = min(tmax, tg.x);
  }
  let N = 18;
  let M = 6;
  let ds = tmax / f32(N);
  let mu = dot(rd, L);
  let phaseR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = 0.78;
  let phaseM = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  var sumR = vec3f(0.0);
  var sumM = vec3f(0.0);
  var odR = 0.0;
  var odM = 0.0;
  for (var i = 0; i < N; i++) {
    let p = ro + rd * (ds * (f32(i) + 0.5));
    let h = length(p) - RG;
    let hr = exp(-h / HR) * ds;
    let hm = exp(-h / HM) * ds;
    odR += hr;
    odM += hm;
    let tl = raySphere(p, L, RT).y;
    let dl = tl / f32(M);
    var lR = 0.0;
    var lM = 0.0;
    var lit = true;
    for (var j = 0; j < M; j++) {
      let q = p + L * (dl * (f32(j) + 0.5));
      let hl = length(q) - RG;
      if (hl < 0.0) {
        lit = false;
        break;
      }
      lR += exp(-hl / HR) * dl;
      lM += exp(-hl / HM) * dl;
    }
    if (lit) {
      let tau = BETA_R * (odR + lR) + BETA_M * 1.1 * (odM + lM) + BETA_O * (odR + lR);
      let att = exp(-tau);
      sumR += att * hr;
      sumM += att * hm;
    }
  }
  // Cheap multiple-scattering term: isotropic re-scattering of the single-scattered light keeps
  // the horizon bright and neutral instead of the dark orange band of pure single scattering.
  let single = sumR * BETA_R * phaseR + sumM * BETA_M * phaseM;
  let multi = (sumR * BETA_R + sumM * BETA_M) * (0.07 * smoothstep(-0.1, 0.25, L.y));
  return intensity * (single + multi);
}

@fragment
fn fs(f: Quad) -> @location(0) vec4f {
  let d = skyLutDir(f.uv);
  let below = min(d.y, 0.0);
  let rd = normalize(vec3f(d.x, max(d.y, 0.0), d.z));
  var col = scatter(rd, view.uSunDir, obj.uSunIntensity);
  // Moonlit sky reads as desaturated blue to the dark-adapted eye.
  let moon = scatter(rd, obj.uMoonDir, obj.uMoonIntensity);
  col += luma(moon) * vec3f(0.5, 0.68, 1.15);
  // Faint airglow so the night sky is deep blue rather than black.
  col += vec3f(0.0016, 0.0024, 0.0048) * (1.0 - rd.y * 0.5);
  // Pull the horizon toward a cool white (multiple scattering the single-scatter model misses).
  let hz = exp(-abs(rd.y) * 9.0);
  col = mix(col, luma(col) * vec3f(0.86, 0.95, 1.12), 0.4 * hz);
  // Shape the large colour masses here, so reflections, fog and the cheapest
  // graphics tier inherit the same palette without another full-screen pass.
  let day = smoothstep(-0.07, 0.35, view.uSunDir.y);
  let daylight = smoothstep(-0.18, 0.04, view.uSunDir.y);
  let warm = 1.0 - smoothstep(0.03, 0.55, view.uSunDir.y);
  let elevation = pow(rd.y, 0.65);
  let morning = mix(vec3f(1.66, 0.67, 0.37), vec3f(0.15, 0.12, 0.37), smoothstep(0.02, 0.68, elevation));
  let noon = mix(vec3f(0.48, 1.43, 2.18), vec3f(0.023, 0.15, 0.73), elevation);
  let night = mix(vec3f(0.044, 0.065, 0.155), vec3f(0.006, 0.01, 0.046), elevation);
  var painted = mix(night, mix(morning, noon, day), daylight);
  let facing = max(dot(rd, view.uSunDir), 0.0);
  painted += vec3f(1.0, 0.67, 0.36) * pow(facing, 10.0) * (0.13 + warm * 0.7) * daylight;
  col = mix(painted, col / (1.0 + luma(col) * 0.45), 0.25);
  var veil = mix(vec3f(0.46, 0.61, 0.82), vec3f(0.068, 0.132, 0.235), elevation);
  veil *= mix(vec3f(0.052, 0.06, 0.095), vec3f(1.0), daylight);
  col = mix(col, veil, obj.uOvercast);
  if (obj.uBackdropLight.w > 0.5 && d.y < 0.12) {
    let hill = textureSampleLevel(uBackdrop, uBackdropSampler, vec2f(f.uv.x - 0.5, d.y * 2.55 + 0.1), 0.);
    let weight = 0.86 * (1.0 - smoothstep(0.015, 0.12, d.y));
    col = col * (1.0 - hill.a * weight) + hill.rgb * obj.uBackdropLight.rgb * weight;
  }
  col *= 1.0 + below * 0.88;
  return vec4f(max(col, vec3f(0.0)), 1.0);
}
