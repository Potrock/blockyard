struct Particle {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
  @location(2) glow: f32,
}

// WebGPU points have fixed size. Expand particles to six vertices on the GPU
// and keep one instance and the original compact attributes for each fleck.
@vertex
fn vs(
  @builtin(vertex_index) vertex: u32,
  @location(0) position: vec3f,
  @location(1) color: vec4f,
  @location(2) size: f32,
  @location(3) glow: f32,
) -> Particle {
  let corners = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1), vec2f(1, 1), vec2f(0, 1), vec2f(0, 0));
  let uv = corners[vertex];
  let eye = obj.modelViewMatrix * vec4f(position, 1.);
  let q = view.projectionMatrix * eye;
  let fade = smoothstep(.07, .55, -eye.z);
  let pixels = max(1., size * obj.uScale * fade / max(-eye.z, .32));
  let offset = (uv * 2. - 1.) * pixels * q.w / view.resolution;
  return Particle(clipSpace(vec4f(q.xy + offset, q.zw)), vec2f(uv.x, 1. - uv.y), vec4f(color.rgb, color.a * fade), glow);
}

@fragment
fn fs(f: Particle) -> @location(0) vec4f {
  let rim = abs(f.uv - .5);
  if (f.color.a <= 0. || rim.x + rim.y > .88) {
    discard;
  }
  let bevel = 1. + .15 * step(f.uv.y, .18) - .19 * step(.78, f.uv.y);
  return vec4f(f.color.rgb * (obj.uLight * bevel + f.glow * 5.), 1.);
}
