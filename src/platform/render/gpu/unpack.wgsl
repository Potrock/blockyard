// ---------------------------------------------------------------------------------------------
// Packed chunk vertex decoding + vertex animation (shared by terrain, water and shadow passes).
//   w0: x(5) | z(5)<<5 | y(9)<<10 | normal(3)<<19 | ao(2)<<22 | anim(2)<<24 | tint<<26
//       | xmax<<27 | zmax<<28 | cutout<<29 | fine<<30 | uvt.0<<31
//   w1: layer(10) | uvt.1-2<<10 | sky*4(6)<<12 | block*4(6)<<18 | fx(4)<<24 | fz(4)<<28
// A fine vertex (block models: torches, slabs, stairs, beds) is its block's cell (x 4 bits, z 4, y 8)
// and an offset into it in sixteenths, 0..16 (see `mesher.rs`), so its texture maps exactly within
// the block's own tile. uvt turns the texture: 1 swaps u and v, 2 negates u, 4 negates v.
// ---------------------------------------------------------------------------------------------
struct Vtx {
  pos: vec3f,
  normal: vec3f,
  tangent: vec3f,
  bitangent: vec3f,
  uv: vec2f,
  layer: u32,
  normalIdx: u32,
  ao: f32,
  sky: f32,
  blk: f32,
  tint: f32,
  cutout: f32,
  plantV: f32,
  fine: bool,
}

fn windOffset(w: vec3f, amount: f32) -> vec3f {
  var t = view.uTime;
  let gust = 0.65 + 0.35 * sin(t * 0.35 + w.x * 0.013 + w.z * 0.017 + view.uWind.w);
  var o: vec3f;
  o.x = sin(t * 1.9 + w.x * 0.61 + w.y * 0.37) + 0.5 * sin(t * 3.7 + w.z * 1.13);
  o.y = 0.35 * sin(t * 2.3 + w.x * 0.43 + w.z * 0.51);
  o.z = cos(t * 1.7 + w.z * 0.57 + w.y * 0.23) + 0.5 * cos(t * 3.3 + w.x * 0.97);
  o += vec3f(view.uWind.x, 0., view.uWind.y) * .8;
  return o * amount * gust * view.uWind.z;
}

fn unpackVertex(chunkOrigin: vec3f, aData: vec2u) -> Vtx {
  var v: Vtx;
  let w0 = aData.x;
  let w1 = aData.y;
  var p = vec3f(f32(w0 & 31u), f32((w0 >> 10u) & 511u), f32((w0 >> 5u) & 31u));
  let n = (w0 >> 19u) & 7u;
  var fine = ((w0 >> 30u) & 1u) == 1u;
  v.fine = fine;
  let anim = select((w0 >> 24u) & 3u, 0u, fine);
  let uvt = ((w0 >> 31u) & 1u) | (((w1 >> 10u) & 3u) << 1u);
  // Where in its block's cell a fine vertex is, 0..1.
  var inCell = vec3f(0.0);
  if (fine) {
    p = vec3f(f32(w0 & 15u), f32((w0 >> 10u) & 255u), f32((w0 >> 5u) & 15u));
    let ox = ((w1 >> 24u) & 15u) | (((w0 >> 4u) & 1u) << 4u);
    let oy = ((w0 >> 24u) & 3u) | (((w0 >> 27u) & 3u) << 2u) | (((w0 >> 18u) & 1u) << 4u);
    let oz = ((w1 >> 28u) & 15u) | (((w0 >> 9u) & 1u) << 4u);
    inCell = vec3f(f32(ox), f32(oy), f32(oz)) / 16.0;
    p += inCell;
  }
  v.normalIdx = n;
  v.ao = f32((w0 >> 22u) & 3u) / 3.0;
  v.tint = f32((w0 >> 26u) & 1u);
  v.cutout = f32((w0 >> 29u) & 1u);
  let look = textureLoad(uLooks, vec2i(i32(w1 & 1023u), 0), 0).rg * 255.0 + 0.5;
  v.layer = u32(look.x) + (u32(look.y) << 8u);
  v.sky = f32((w1 >> 12u) & 63u) / 60.0;
  v.blk = f32((w1 >> 18u) & 63u) / 60.0;
  v.plantV = -1.0;
  var animRef = p;

  if (n == 0u) {
    v.normal = vec3f(1, 0, 0);
    v.tangent = vec3f(0, 0, -1);
    v.bitangent = vec3f(0, 1, 0);
    v.uv = vec2f(-p.z, p.y);
  } else if (n == 1u) {
    v.normal = vec3f(-1, 0, 0);
    v.tangent = vec3f(0, 0, 1);
    v.bitangent = vec3f(0, 1, 0);
    v.uv = vec2f(p.z, p.y);
  } else if (n == 2u) {
    v.normal = vec3f(0, 1, 0);
    v.tangent = vec3f(1, 0, 0);
    v.bitangent = vec3f(0, 0, 1);
    v.uv = vec2f(p.x, p.z);
  } else if (n == 3u) {
    v.normal = vec3f(0, -1, 0);
    v.tangent = vec3f(1, 0, 0);
    v.bitangent = vec3f(0, 0, -1);
    v.uv = vec2f(p.x, -p.z);
  } else if (n == 4u) {
    v.normal = vec3f(0, 0, 1);
    v.tangent = vec3f(1, 0, 0);
    v.bitangent = vec3f(0, 1, 0);
    v.uv = vec2f(p.x, p.y);
  } else if (n == 5u) {
    v.normal = vec3f(0, 0, -1);
    v.tangent = vec3f(-1, 0, 0);
    v.bitangent = vec3f(0, 1, 0);
    v.uv = vec2f(-p.x, p.y);
  } else {
    // Cross-plane plant: shrink toward the cell centre and jitter per cell.
    let xmax = f32((w0 >> 27u) & 1u);
    let zmax = f32((w0 >> 28u) & 1u);
    let cell = p.xz - vec2f(xmax, zmax);
    v.uv = vec2f(select(zmax, xmax, n == 6u), p.y);
    let inset = 0.14;
    p.x += select(inset, -inset, xmax > 0.5);
    p.z += select(inset, -inset, zmax > 0.5);
    if (v.layer != u32(obj.torchLayer)) {
      let j = hash22(chunkOrigin.xz + cell + 0.37) - 0.5;
      p += vec3f(j.x, 0., j.y) * 0.36;
    }
    // Animate both top corners of a plant together.
    animRef = vec3f(cell.x + 0.5, p.y, cell.y + 0.5);
    v.normal = vec3f(0, 1, 0);
    v.tangent = normalize(vec3f(select(-1., 1., n == 6u), 0., 1.));
    v.bitangent = vec3f(0, 1, 0);
    // The fragment shader derives the height along the plant from fract(uv.y).
    v.plantV = 0.0;
  }

  if (uvt != 0u) {
    if ((uvt & 1u) != 0u) {
      v.uv = v.uv.yx;
      let t = v.tangent;
      v.tangent = v.bitangent;
      v.bitangent = t;
    }
    if ((uvt & 2u) != 0u) {
      v.uv.x = -v.uv.x;
      v.tangent = -v.tangent;
    }
    if ((uvt & 4u) != 0u) {
      v.uv.y = -v.uv.y;
      v.bitangent = -v.bitangent;
    }
  }

  if (fine) {
    // Its block's own tile, from the cell (0..1 along each axis, turned as the texture is),
    // kept a hair inside it so it never wraps round to the tile's far edge.
    v.uv = vec2f(dot(inCell, v.tangent), dot(inCell, v.bitangent));
    v.uv += vec2f(select(0., 1., dot(v.tangent, vec3f(1.)) < 0.), select(0., 1., dot(v.bitangent, vec3f(1.)) < 0.));
    v.uv = clamp(v.uv, vec2f(1.0 / 1024.0), vec2f(1.0 - 1.0 / 1024.0));
    // Widen a hair along the face at the block's edges, like cube faces, so there are no cracks
    // between it and the next block's faces.
    let edge = step(vec3f(0.999), inCell) - step(inCell, vec3f(0.001));
    p += edge * (vec3f(1.0) - abs(v.normal)) * 0.0022;
  }

  if (n < 6u && !fine) {
    // Expand cube faces by a hair along their plane to close T-junction cracks.
    let EPS = 0.0022;
    let us = select(-EPS, EPS, ((w0 >> 27u) & 1u) == 1u);
    let vs = select(-EPS, EPS, ((w0 >> 28u) & 1u) == 1u);
    if (n < 2u) {
      p += vec3f(0.0, vs, us);
    } else if (n < 4u) {
      p += vec3f(us, 0., vs);
    } else {
      p += vec3f(us, vs, 0.);
    }
  }

  let world = chunkOrigin + animRef;
  if (anim == 1u) {
    p += windOffset(world, 0.045) * smoothstep(0.3, 0.9, v.sky);
  } else if (anim == 2u) {
    p += windOffset(world, 0.11) * vec3f(1., 0., 1.) * smoothstep(0.3, 0.9, v.sky);
  } else if (anim == 3u) {
    p.y -= 0.125;
    p.y += (sin(world.x * 0.8 + view.uTime * 1.6) + sin(world.z * 0.7 + view.uTime * 1.3 + world.x * 0.2)) * 0.018;
  }
  v.pos = p;
  return v;
}
