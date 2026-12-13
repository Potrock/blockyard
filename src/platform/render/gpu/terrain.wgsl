struct Terrain {
  @builtin(position) pos: vec4f,
  @location(0) vWorldPos: vec3f,
  @location(1) vRelPos: vec3f,
  @location(2) vNormal: vec3f,
  @location(3) vTangent: vec3f,
  @location(4) vBitangent: vec3f,
  @location(5) vUV: vec2f,
  @location(6) vLight: vec4f,
  @location(7) shadow: vec4f,
  @location(8) @interpolate(flat) vLayer: u32,
  @location(9) @interpolate(flat) vFlags: u32,
}

@vertex
fn vs(@location(0) aData: vec2u) -> Terrain {
  let origin = obj.modelMatrix[3].xyz;
  let v = unpackVertex(origin, aData);
  let eye = obj.modelViewMatrix * vec4f(v.pos, 1.);
  let rot = rotation(view.viewMatrix);
  let plant = v.normalIdx >= 6u;
  let offset = view.uShadowParams.z * select(1., .25, plant);
  let shadow = view.uShadowFromView * vec4f(eye.xyz + rot * v.normal * offset, 1.);
  let flags = select(0u, 1u, plant) | select(0u, 2u, v.cutout > .5) | select(0u, 4u, v.fine);
  return
    Terrain(
      clipSpace(view.projectionMatrix * eye),
      origin + v.pos,
      transpose(rot) * eye.xyz,
      v.normal,
      v.tangent,
      v.bitangent,
      v.uv,
      vec4f(v.sky, v.blk, v.ao, v.tint),
      shadow,
      v.layer,
      flags,
    );
}

const FOLIAGE: vec3f = vec3f(0.64, 0.81, 0.87);

@fragment
fn fs(f: Terrain, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let dx = dpdx(f.vUV);
  let dy = dpdy(f.vUV);
  var tuv = vec2f(fract(f.vUV.x), 1.0 - fract(f.vUV.y));
  if ((f.vFlags & 4u) != 0u) {
    // A block model's face shows part of one tile, and its texture needn't tile (a bed's top).
    // Its coordinates are already the tile's (0..1): clamp rather than wrap them (multisampling
    // reads edge pixels a little outside the face), and keep the filtering (mip blends,
    // anisotropic taps) from reaching round to the far edge.
    var lod = log2(max(max(length(dx), length(dy)) * 16.0, 1.0));
    let h = min(0.5, 0.5 * max(exp2(ceil(lod)) / 16.0, max(max(abs(dx.x), abs(dy.x)), max(abs(dx.y), abs(dy.y)))));
    let c = clamp(f.vUV, vec2f(h), vec2f(1.0 - h));
    tuv = vec2f(c.x, 1.0 - c.y);
  }
  var outAlpha = 1.0;
  let albedo = textureSampleGrad(uAlbedo, uAlbedoSampler, tuv, f.vLayer, dx, dy);
  let isCross = (f.vFlags & 1u) != 0u;

  if (cutout) {
    // Coverage-preserving alpha test: boost alpha with mip level, then sharpen for alpha-to-coverage.
    let lod = log2(max(max(length(dx), length(dy)) * 16.0, 1e-4));
    var a = albedo.a * (1.0 + max(lod, 0.0) * 0.28);
    a = (a - 0.5) / max(fwidth(a), 1e-4) + 0.5;
    if (a < 0.08) {
      discard;
    }
    outAlpha = saturate(a);
  }

  var base = albedo.rgb;
  if (f.vLight.w > 0.5) {
    let tint = textureSampleLevel(uBiome, uBiomeSampler, f.vWorldPos.xz / 1024.0, 0.).rgb;
    if (cutout) {
      base *= tint * (select(FOLIAGE, vec3f(1.0), isCross));
    } else {
      base = mix(base, base * tint, 1.0 - albedo.a);
    }
  }

  let mat = textureSampleGrad(uMaterial, uMaterialSampler, tuv, f.vLayer, dx, dy);
  var Ng = f.vNormal;
  var T = f.vTangent;
  let B = f.vBitangent;
  if (cutout) {
    if (!front && !isCross) {
      Ng = -Ng;
      T = -T;
    }
  }
  var N = Ng;

  if (!isCross) {
    let nxy = mat.rg * 2.0 - 1.0;
    N = normalize(T * nxy.x + B * nxy.y + Ng * sqrt(saturate(1.0 - dot(nxy, nxy))));
  }

  let sky = f.vLight.x;
  // (Clamped: MSAA shades an edge pixel at its centre, which can be just off the triangle, and the
  // light is extrapolated there, a hair below 0 where it changes across it: pow of that is NaN,
  // which comes out black, dashes along the triangles' edges.)
  let blk = max(f.vLight.y, 0.0);
  let ao = f.vLight.z;
  var aoF = 0.47 + 0.53 * ao * ao;
  let plantH = select(1.0, fract(f.vUV.y), isCross);
  if (isCross) {
    aoF *= mix(0.5, 1.0, plantH);
  }

  let V = -normalize(f.vRelPos);
  let ndlRaw = dot(N, view.uLightDir);
  let geomNdl = dot(Ng, view.uLightDir);
  let ndl = select(saturate(ndlRaw), 0.5 + 0.35 * saturate(view.uLightDir.y), isCross);
  let skyOcc = smoothstep(0.3, 0.85, sky);

  var vis = 0.0;

  if ((geomNdl > 0.0 || isCross || (f.vFlags & 2u) != 0u) && skyOcc > 0.0 && view.uLightDir.y > -0.05) {
    vis = shadowFactor(f.shadow, f.pos.xy, f.vRelPos, saturate(geomNdl)) * skyOcc * cloudShadow(f.vWorldPos);
  }

  // Underwater floors (below sea level, not open to the sky): scattering softens shadows and the
  // wavy surface focuses light into caustics.
  if (f.vWorldPos.y < 63.0 && sky < 0.985 && sky > 0.2) {
    let depth = clamp(62.9 - f.vWorldPos.y, 0.0, 30.0);
    let cp = f.vWorldPos.xz + view.uLightDir.xz * depth * 0.4;
    let c1 = textureSampleLevel(uNoise, uNoiseSampler, cp * 0.055 + vec2f(view.uTime * 0.012, view.uTime * 0.009), 0.).b;
    let c2 = textureSampleLevel(uNoise, uNoiseSampler, cp * 0.071 - vec2f(view.uTime * 0.010, -view.uTime * 0.013), 0.).b;
    // Caustics need strong direct light: they fade out under moonlight.
    let caustic = pow(1.0 - abs(c1 - c2), 7.0) * 1.8 * smoothstep(0.2, 1.0, luma(view.uLightColor));
    let soft = mix(0.55, 0.35, saturate(depth / 12.0));
    let shadowLight = skyOcc * cloudShadow(f.vWorldPos) * saturate(view.uLightDir.y * 4.0);
    vis = mix(vis, shadowLight, soft) * (0.75 + caustic * exp(-depth * 0.12));
  }

  var direct = view.uLightColor * ndl * vis;
  if (cutout) {
    // Light transmitted through leaves and grass blades.
    let trans = select(saturate(-ndlRaw) * .55 + .1, .35, isCross);
    direct += view.uLightColor * trans * vis * 0.7;
  }

  let skyVis = sky * sky;
  let amb = mix(view.uAmbientGround, view.uAmbientSky, N.y * 0.5 + 0.5) * skyVis;
  let torch = view.uBlockLight * (pow(blk, 3.2) * 1.8 + blk * 0.06);
  var lighting = direct * mix(1.0, aoF, 0.6) + (amb + torch + view.uMinLight) * aoF;
  // Keep sunlit planes warm and silhouettes legible in cool open shade.
  lighting += view.uAmbientSky * vec3f(0.025, 0.052, 0.11) * (1.0 - ndl * vis) * skyVis * aoF;
  var color = base * lighting;

  let smoothness = mat.b;
  if (smoothness > 0.03 && !isCross) {
    let rough = max((1.0 - smoothness) * (1.0 - smoothness), 0.045);
    let H = normalize(view.uLightDir + V);
    let NoH = saturate(dot(N, H));
    let NoV = saturate(dot(N, V)) + 1e-4;
    let NoL = saturate(ndlRaw);
    let F = 0.04 + 0.96 * pow(1.0 - saturate(dot(H, V)), 5.0);
    color += view.uLightColor * D_GGX(NoH, rough) * V_SmithGGX(NoV, NoL, rough) * F * NoL * vis;
    let R = reflect(-V, N);
    let Fv = 0.04 + 0.96 * pow(saturate(1.0 - NoV), 5.0);
    color += skyRadiance(vec3f(R.x, abs(R.y), R.z)) * Fv * smoothness * smoothness * skyVis * aoF * 0.8;
  }

  color += base * mat.a * 4.0;
  color = applyFog(color, f.vRelPos, f.vWorldPos.y, sky);
  return vec4f(color, outAlpha);
}
