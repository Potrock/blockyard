//! Tileable noise texture (RGBA8) used by the sky (clouds) and water shaders.
//!
//! R: 5-octave gradient fbm, G: fbm at double frequency, B: inverted Worley (billows),
//! A: independent fbm (water ripples). All channels tile seamlessly.

use crate::noise::hash2;

fn grad(seed: u32, ix: i32, iy: i32, period: i32) -> (f32, f32) {
    let h = hash2(seed, ix.rem_euclid(period), iy.rem_euclid(period));
    let a = (h >> 8) as f32 * (std::f32::consts::TAU / 16_777_216.0);
    (a.cos(), a.sin())
}

/// A 256² image reuses the same lattice points millions of times. Evaluate
/// angles once per octave, padding the last row and column with the first.
/// The same fractional coordinates and fade weights work on both axes.
struct Octave {
    stride: usize,
    gradients: Vec<(f32, f32)>,
    axis: Vec<(usize, f32, f32)>,
}

impl Octave {
    fn new(size: usize, seed: u32, period: i32) -> Self {
        let stride = period as usize + 1;
        let mut gradients = Vec::with_capacity(stride * stride);
        for y in 0..=period {
            for x in 0..=period {
                gradients.push(grad(seed, x, y, period));
            }
        }
        let axis = (0..size)
            .map(|i| {
                let p = i as f32 / size as f32 * period as f32;
                let cell = p as usize;
                let t = p - cell as f32;
                let fade = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
                (cell, t, fade)
            })
            .collect();
        Self {
            stride,
            gradients,
            axis,
        }
    }

    fn sample(&self, x: usize, y: usize) -> f32 {
        let (ix, fx, u) = self.axis[x];
        let (iy, fy, v) = self.axis[y];
        let top = iy * self.stride + ix;
        let row = |at: usize, dy: f32| {
            let (ax, ay) = self.gradients[at];
            let (bx, by) = self.gradients[at + 1];
            let left = ax * fx + ay * dy;
            let right = bx * (fx - 1.0) + by * dy;
            left + (right - left) * u
        };
        let n0 = row(top, fy);
        let n1 = row(top + self.stride, fy - 1.0);
        (n0 + (n1 - n0) * v) * 1.414
    }
}

fn fbm(out: &mut [u8], channel: usize, size: usize, seed: u32, base_period: i32, octaves: u32) {
    let layers: Vec<_> = (0..octaves)
        .map(|o| Octave::new(size, seed.wrapping_add(o * 7919), base_period << o))
        .collect();
    let norm = 1.0 - 1.0 / (1 << octaves) as f32;
    for y in 0..size {
        for x in 0..size {
            let mut sum = 0.0;
            let mut amp = 0.5;
            for layer in &layers {
                sum += layer.sample(x, y) * amp;
                amp *= 0.5;
            }
            let v = sum / norm * 1.3;
            out[(y * size + x) * 4 + channel] =
                ((v * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0 + 0.5) as u8;
        }
    }
}

/// One ring outside the tile, so the 3×3 search uses ordinary coordinates
/// even across a seam. Wrap the seed lookup but keep the point in its cell.
struct Worley {
    period: usize,
    points: Vec<(f32, f32)>,
}

impl Worley {
    fn new(seed: u32, period: i32) -> Self {
        let mut points = Vec::with_capacity(((period + 2) * (period + 2)) as usize);
        for y in -1..=period {
            for x in -1..=period {
                let h = hash2(seed, x.rem_euclid(period), y.rem_euclid(period));
                let ox = (h & 0xffff) as f32 / 65535.0;
                let oy = (h >> 16) as f32 / 65535.0;
                points.push((x as f32 + ox, y as f32 + oy));
            }
        }
        Self {
            period: period as usize,
            points,
        }
    }

    fn sample(&self, x: f32, y: f32) -> f32 {
        let px = x * self.period as f32;
        let py = y * self.period as f32;
        let mut best = 9.0f32;
        for row in 0..3 {
            let i = (py as usize + row) * (self.period + 2) + px as usize;
            for &(cx, cy) in &self.points[i..i + 3] {
                let dx = cx - px;
                let dy = cy - py;
                best = best.min(dx * dx + dy * dy);
            }
        }
        best.sqrt()
    }
}

pub fn generate(size: usize) -> Vec<u8> {
    let mut out = vec![0u8; size * size * 4];
    fbm(&mut out, 0, size, 11, 4, 5);
    fbm(&mut out, 1, size, 23, 8, 4);
    fbm(&mut out, 3, size, 53, 8, 4);
    let large = Worley::new(37, 8);
    let small = Worley::new(41, 16);
    for y in 0..size {
        for x in 0..size {
            let u = x as f32 / size as f32;
            let v = y as f32 / size as f32;
            let w = 1.0 - large.sample(u, v) * 1.2 + (1.0 - small.sample(u, v)) * 0.35;
            out[(y * size + x) * 4 + 2] = (w.clamp(0.0, 1.0) * 255.0) as u8;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_the_water_and_sky_texture() {
        // Samples of the original per-pixel generator, including both seams.
        let pixels = generate(256);
        for (i, rgba) in [
            (0, [128, 128, 79, 128]),
            (100, [133, 146, 189, 114]),
            (777, [108, 127, 126, 188]),
            (15386, [98, 108, 56, 130]),
            (10873, [166, 107, 219, 85]),
            (59084, [151, 126, 154, 145]),
            (65535, [126, 124, 80, 134]),
        ] {
            assert_eq!(pixels[i * 4..i * 4 + 4], rgba);
        }
    }
}
