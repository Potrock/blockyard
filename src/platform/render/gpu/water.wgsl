struct Surface {
  @builtin(position) pos: vec4f,
  @location(0) vWorldPos: vec3f,
  @location(1) vRelPos: vec3f,
  @location(2) vNormal: vec3f,
  @location(3) vViewPos: vec3f,
  @location(4) vLight: vec4f,
  @location(5) shadow: vec4f,
}

@vertex
fn vs(@location(0) data: vec2u) -> Surface {
  let origin = obj.modelMatrix[3].xyz;
  let v = unpackVertex(origin, data);
  let eye = obj.modelViewMatrix * vec4f(v.pos, 1.);
  let rot = rotation(view.viewMatrix);
  let shadow = view.uShadowFromView * vec4f(eye.xyz + rot * v.normal * view.uShadowParams.z, 1.);
  return
    Surface(
      clipSpace(view.projectionMatrix * eye),
      origin + v.pos,
      transpose(rot) * eye.xyz,
      v.normal,
      eye.xyz,
      vec4f(v.sky, v.blk, v.ao, 0.),
      shadow,
    );
}

fn readScene(uv: vec2f) -> vec4f {
  let pixel = clamp(vec2i(uv * obj.uResolution), vec2i(0), vec2i(obj.uResolution) - 1);
  return textureLoad(uSceneCopy, pixel, 0);
}

fn waterHeight(p: vec2f) -> f32 {
  var t = view.uTime;
  var h = textureSampleLevel(uNoise, uNoiseSampler, p * 0.019 + vec2f(t * 0.010, t * 0.006), 0.).a * 0.5;
  h += textureSampleLevel(uNoise, uNoiseSampler, p * 0.053 + vec2f(-t * 0.016, t * 0.011), 0.).a * 0.32;
  h += textureSampleLevel(uNoise, uNoiseSampler, p * 0.137 + vec2f(t * 0.027, -t * 0.024), 0.).a * 0.18;
  return h;
}

fn waterNormal(p: vec2f, dist: f32) -> vec3f {
  var e = 0.1;
  let h = waterHeight(p);
  let hx = waterHeight(p + vec2f(e, 0.0));
  let hz = waterHeight(p + vec2f(0.0, e));
  let k = 1.25 * exp(-dist * 0.015) + 0.1;
  return normalize(vec3f(-(hx - h) / e * k, 1.0, -(hz - h) / e * k));
}

fn toScreen(viewPos: vec3f) -> vec2f {
  let c = view.projectionMatrix * vec4f(viewPos, 1.0);
  return c.xy / c.w * 0.5 + 0.5;
}

fn traceSSR(origin: vec3f, dir: vec3f) -> vec4f {
  if (dir.z > 0.35) {
    return vec4f(0.0);
  }
  var stepLen = 0.45;
  var p = origin + dir * 0.2;
  let STEPS = 30;
  for (var i = 0; i < STEPS; i++) {
    p += dir * stepLen;
    var uv = toScreen(p);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || p.z > -0.05) {
      break;
    }
    let sceneZ = readScene(uv).a;
    let diff = -p.z - sceneZ;
    if (diff > 0.0 && diff < stepLen * 2.0 + 0.4) {
      var lo = p - dir * stepLen;
      var hi = p;
      for (var j = 0; j < 5; j++) {
        let mid = (lo + hi) * 0.5;
        if (-mid.z > readScene(toScreen(mid)).a) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      uv = toScreen(hi);
      let s = readScene(uv);
      if (s.a > obj.uFar * 0.98) {
        return vec4f(0.0);
      }
      let e = smoothstep(vec2f(0.0), vec2f(0.07), uv) * (vec2f(1.) - smoothstep(vec2f(0.93), vec2f(1.), uv));
      let fade = e.x * e.y * (1.0 - f32(i) / f32(STEPS)) * (1.0 - smoothstep(0.05, 0.35, dir.z));
      return vec4f(s.rgb, fade);
    }
    stepLen *= 1.16;
  }
  return vec4f(0.0);
}

@fragment
fn fs(f: Surface, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let dist = length(f.vRelPos);
  let Ng = normalize(f.vNormal);
  let top = Ng.y > 0.5;
  var Nw = select(Ng, waterNormal(f.vWorldPos.xz, dist), top);
  let below = !front;
  if (below) {
    Nw = -Nw;
  }
  let viewRot = rotation(view.viewMatrix);
  let Nv = normalize(viewRot * Nw);
  let Vv = normalize(-f.vViewPos);
  let Vw = transpose(viewRot) * Vv;

  let suv = f.pos.xy / obj.uResolution;
  let waterZ = -f.vViewPos.z;
  let behind = readScene(suv);
  let thick = max(behind.a - waterZ, 0.0);

  // Refraction with Beer-Lambert absorption and in-scattering.
  let roff = Nv.xy * 0.045 * saturate(thick * 0.4) / (1.0 + waterZ * 0.04);
  var rs = readScene(clamp(suv + roff, vec2f(0.001), vec2f(0.999)));
  if (rs.a < waterZ) {
    rs = behind;
  }
  let th = max(rs.a - waterZ, 0.0);
  let trans = exp(-vec3f(0.34, 0.068, 0.05) * th);
  let sky = f.vLight.x;
  let scatterLight = view.uAmbientSky * 0.9 + view.uLightColor * 0.16 * saturate(view.uLightDir.y);
  let scatter = obj.uDeepWater.rgb * scatterLight * (0.25 + 0.75 * sky * sky);
  var refr = rs.rgb * trans + scatter * (1.0 - exp(-th * 0.09));

  // Shallow water takes its colour from the vertical depth, keeping the reef in
  // place at grazing angles. Use the original depth so ripples don't move the shore.
  if (obj.uShallows.a > 0.0 && top && !below) {
    let depth = thick * abs(Vw.y);
    let reef = 1.0 - smoothstep(1.0, 8.0, depth);
    let lagoon = mix(obj.uDeepWater.rgb, obj.uShallows.rgb, reef);
    let clarity = smoothstep(0.0, 3.0, depth);
    refr = mix(refr, lagoon * scatterLight * (0.24 + 0.76 * sky * sky), 0.34 + 0.38 * clarity);
  }

  // Reflection: sky + screen-space reflections of the terrain.
  let Rv = reflect(-Vv, Nv);
  let Rw = transpose(viewRot) * Rv;
  var refl = skyRadiance(normalize(vec3f(Rw.x, max(Rw.y, 0.015), Rw.z)));
  if (Rw.y > 0.0) {
    let t = (view.uCloud.w - f.vWorldPos.y) / max(Rw.y, 0.02);
    let cov = cloudCoverage(f.vWorldPos.xz + Rw.xz * t) * exp(-t * 0.0004);
    refl = mix(refl, view.uAmbientSky * 1.1 + view.uLightColor * 0.5, cov * 0.8);
  }
  refl *= mix(0.15, 1.0, sky);
  if (obj.uSSR > 0.5 && top && !below) {
    let ssr = traceSSR(f.vViewPos, Rv);
    refl = mix(refl, ssr.rgb, ssr.a);
  }

  let NoV = saturate(dot(Nv, Vv));
  let F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);

  // Sun glint.
  let vis =
    shadowFactor(f.shadow, f.pos.xy, f.vRelPos, saturate(view.uLightDir.y))
      * smoothstep(0.3, 0.85, sky)
      * cloudShadow(f.vWorldPos);
  let H = normalize(view.uLightDir + Vw);
  let NoH = saturate(dot(Nw, H));
  let NoL = saturate(dot(Nw, view.uLightDir));
  let rough = 0.06;
  let spec = view.uLightColor * D_GGX(NoH, rough) * V_SmithGGX(NoV + 1e-4, NoL, rough) * F * NoL * vis;

  var color = mix(refr, refl, F) + spec;

  // Shoreline foam where the water is only a few pixels deep.
  if (top && !below) {
    let vdepth = thick * abs(Vw.y);
    let edge = 1.0 - smoothstep(0.02, 0.42, vdepth);
    if (edge > 0.0) {
      let fp = f.vWorldPos.xz;
      let n1 = textureSampleLevel(uNoise, uNoiseSampler, fp * 0.22 + vec2f(view.uTime * 0.03, -view.uTime * 0.02), 0.).g;
      let n2 = textureSampleLevel(uNoise, uNoiseSampler, fp * 0.47 - vec2f(view.uTime * 0.025, view.uTime * 0.035), 0.).b;
      let foam = smoothstep(0.35, 0.75, n1 * 0.6 + n2 * 0.55 + edge * 0.45) * edge;
      let foamLight = view.uAmbientSky * 0.9 + view.uLightColor * saturate(view.uLightDir.y) * vis * 0.8;
      color = mix(color, foamLight * 0.95, foam * 0.85);
    }
  }

  if (below) {
    // Looking up from underwater: Snell's window, total internal reflection outside it.
    let surfaceWindow = smoothstep(0.6, 0.72, NoV);
    let deep = mix(vec3f(0.02, 0.09, 0.11), 0.46 * obj.uDeepWater.rgb, obj.uDeepWater.a) * scatterLight;
    color = mix(deep, rs.rgb * 0.85 + spec * 0.2, surfaceWindow);
  } else {
    color = applyFog(color, f.vRelPos, f.vWorldPos.y, sky);
  }
  return vec4f(color, 1.0);
}
