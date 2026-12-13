fn stars(dir: vec3f) -> vec3f {
  let sd = obj.uStarRot * dir;
  let g = sd * 260.0;
  let cell = floor(g);
  let f = fract(g) - 0.5;
  let h = hash13(cell);
  var col = vec3f(0.0);
  if (h > 0.9955) {
    let b = (h - 0.9955) / 0.0045;
    let d = length(f);
    let tw = 0.75 + 0.25 * sin(view.uTime * (2.0 + h * 5.0) + h * 91.0);
    let tint = mix(vec3f(1.0, 0.82, 0.65), vec3f(0.7, 0.82, 1.0), hash13(cell + 7.1));
    col += tint * (1.0 - smoothstep(0.0, 0.32, d)) * b * b * tw * 2.5;
  }
  // Milky way band.
  let bd = dot(sd, normalize(vec3f(0.3, 0.2, 0.93)));
  let band = exp(-bd * bd * 18.0);
  let n = textureSampleLevel(uNoise, uNoiseSampler, sd.xz * 0.9 + sd.y * 0.3, 0.).r;
  col += vec3f(0.5, 0.55, 0.75) * band * smoothstep(0.35, 0.8, n) * 0.06;
  return col;
}

@fragment
fn fs(f: Quad) -> @location(0) vec4f {
  let p = obj.uInvViewProj * vec4f(f.ndc, 1.0, 1.0);
  let dir = normalize(p.xyz / p.w);
  var col = skyRadiance(dir);

  let horizon = smoothstep(select(-0.08, 0.018, obj.uBackdropLight.w > 0.5), 0.06, dir.y);
  if (obj.uNight > 0.01) {
    col += stars(dir) * obj.uNight * horizon;
  }

  // Sun disk with limb darkening.
  let cs = dot(dir, view.uSunDir);
  let sunEdge = 0.9988;
  let halo = max(cs, 0.0);
  col += obj.uSunDisk * (pow(halo, 45.0) * 0.007 + pow(halo, 280.0) * 0.024) * horizon;
  if (cs > sunEdge - 0.0003) {
    var r = saturate((1.0 - cs) / (1.0 - sunEdge));
    var disk = 1.0 - smoothstep(0.92, 1.0, r);
    let limb = 0.55 + 0.45 * sqrt(saturate(1.0 - r * r));
    col += obj.uSunDisk * disk * limb * horizon;
  }

  // Moon with a few craters.
  let cm = dot(dir, obj.uMoonDir);
  let moonEdge = 0.99865;
  if (cm > moonEdge - 0.0003) {
    let r = saturate((1.0 - cm) / (1.0 - moonEdge));
    let disk = 1.0 - smoothstep(0.91, 1.0, r);
    let side = normalize(cross(obj.uMoonDir, vec3f(0.0, 1.0, 0.0)));
    let up = cross(side, obj.uMoonDir);
    let mp = vec2f(dot(dir, side), dot(dir, up)) * 40.0;
    let craters = textureSampleLevel(uNoise, uNoiseSampler, mp * 0.8 + 0.5, 0.).b;
    col += obj.uMoonDisk * disk * (0.7 + 0.35 * craters) * horizon;
  }

  // Cloud layer.

  let t = (view.uCloud.w - obj.uCameraPos.y) / select(dir.y, 0.00001, abs(dir.y) < 0.00001);
  if (view.uCloud.x >= 0.0 && view.uVoid < 1.5 && t > 0.0 && abs(dir.y) > 0.001) {
    let cp = obj.uCameraPos.xz + dir.xz * t;
    let cov = cloudCoverage(cp);
    if (cov > 0.002) {
      let toward = cloudCoverage(cp + view.uLightDir.xz * 90.0);
      let lightAmt = exp(-toward * 2.2) * 0.8 + 0.2;
      let mu = dot(dir, view.uLightDir);
      let phase = 0.6 + 1.6 * pow(saturate(mu), 12.0) + 0.3 * pow(saturate(mu), 2.0);
      var cc = view.uAmbientSky * 1.25 + view.uLightColor * lightAmt * phase * 0.42;
      cc = mix(cc, cc * (0.7 + 0.3 * cov), 0.6);
      let fade = exp(-t * 0.00032) * smoothstep(0.0, 0.1, abs(dir.y));
      col = mix(col, cc, cov * fade * smoothstep(0.25, 0.7, abs(dir.y)) * 0.79);
    }
  }

  // The distant bank rotates slowly in azimuth. It remains level when
  // the camera pitches or rolls. Only floating worlds see the lower deck.
  let bankY = select(dir.y, (dir.y + 0.41) * 1.66, view.uVoid > 1.5);
  if (view.uCloud.x >= 0.0 && abs(bankY) < 0.66) {
    var uv = vec2f(atan2(dir.z, dir.x) / TAU + view.uTime * 0.00023, bankY * 0.76 + 0.5);
    if (view.uVoid > 1.5) {
      uv.x *= 2.0;
    }
    let bank = textureSampleLevel(uCloudBank, uCloudBankSampler, uv, 0.).rg;
    var veil = 1.0 - smoothstep(0.52, 0.65, abs(bankY));
    if (view.uVoid > 1.5) {
      veil *= 0.86 - 0.50 * smoothstep(-0.2, 0.48, bankY);
    }
    if (obj.uBackdropLight.w > 0.5) {
      veil *= smoothstep(0.035, 0.11, dir.y);
    } else if (view.uVoid < 0.5) {
      veil *= smoothstep(-0.025, 0.06, dir.y);
    }
    let shade = view.uAmbientSky * vec3f(1.06, 1.23, 1.68);
    let cream = view.uAmbientSky * 1.27 + view.uLightColor * vec3f(1.34, 1.30, 1.16);
    let rim = max(cream - shade, vec3f(0.0));
    col = col * (1.0 - bank.r * veil) + (shade * bank.r + rim * bank.g) * veil;
  }
  if (obj.uBackdropLight.w > 0.5 && dir.y > 0.0 && dir.y < 0.35) {
    let uv = vec2f(atan2(dir.z, dir.x) / TAU, dir.y * 2.55 + 0.1);
    let range = textureSampleLevel(uBackdrop, uBackdropSampler, uv, 0.);
    let veil = smoothstep(0.0, 0.06, dir.y);
    col = col * (1.0 - range.a * veil) + range.rgb * obj.uBackdropLight.rgb * veil;
  }
  return vec4f(col, 1.0);
}
