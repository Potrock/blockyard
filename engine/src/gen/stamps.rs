//! Baked maps arrive as palette runs (src/platform/workers/config.ts).
//! Resolve them directly into ordered rows per chunk. No temporary full-size
//! grid, and generating a chunk only visits the rows that actually touch it.

use super::{bidx, BLUEPRINT_KEEP, H, W};
use std::collections::hash_map::Entry;
use std::collections::HashMap;

const _: () = assert!(W * W * H == 1 << 16);

struct Span {
    start: u16,
    len: u8,
    block: u8,
}

#[derive(Default)]
pub(super) struct Stamps {
    // Keep the full footprints, including untouched space. Terrain generation
    // reserves these columns against caves, trees and scatter.
    bounds: Vec<[i32; 4]>,
    chunks: HashMap<(i32, i32), Vec<Span>>,
}

type Parsed<T> = Result<T, &'static str>;

fn take<'a>(bytes: &mut &'a [u8], n: usize) -> Parsed<&'a [u8]> {
    let (value, rest) = bytes.split_at_checked(n).ok_or("Incomplete baked map")?;
    *bytes = rest;
    Ok(value)
}

fn integer(bytes: &mut &[u8]) -> Parsed<i32> {
    Ok(i32::from_le_bytes(take(bytes, 4)?.try_into().unwrap()))
}

// Each run stores the index followed by the number of additional cells.
fn length(bytes: &mut &[u8]) -> Parsed<usize> {
    let mut len: u32 = 0;
    for shift in (0..=28).step_by(7) {
        let byte = take(bytes, 1)?[0];
        if shift == 28 && byte > 7 {
            break;
        }
        len |= ((byte & 127) as u32) << shift;
        if byte < 128 {
            return Ok(len as usize + 1);
        }
    }
    Err("Invalid baked map run")
}

impl Stamps {
    pub(super) fn read(mut bytes: &[u8]) -> Parsed<Self> {
        let mut out = Self::default();
        let mut tiles = Vec::<Vec<Span>>::new();
        while !bytes.is_empty() {
            let mut next = || integer(&mut bytes);
            let [ox, oy, oz] = [next()?, next()?, next()?];
            let [sx, sy, sz] = [next()?, next()?, next()?];
            let len = next()?;
            let invalid = "Invalid baked map dimensions";
            if sx < 0 || sy < 0 || sz < 0 || len < 0 {
                return Err(invalid);
            }
            let xmax = ox.checked_add(sx).ok_or(invalid)?;
            let zmax = oz.checked_add(sz).ok_or(invalid)?;
            oy.checked_add(sy).ok_or(invalid)?;
            let count = sx
                .checked_mul(sy)
                .and_then(|a| a.checked_mul(sz))
                .ok_or(invalid)? as usize;
            let colors = take(&mut bytes, 1)?[0] as usize;
            let palette = take(&mut bytes, colors)?;
            let mut runs = take(&mut bytes, len as usize)?;
            out.bounds.push([ox, oz, xmax, zmax]);
            if count == 0 {
                if !runs.is_empty() {
                    return Err("Baked map run outside its tile");
                }
                continue;
            }

            // A structure is one rectangle even when the maps in a world are
            // miles apart. Index its local chunks directly, then merge once per
            // occupied chunk instead of looking it up for every short row.
            let cx0 = ox.div_euclid(W as i32);
            let cz0 = oz.div_euclid(W as i32);
            let width = ((xmax - 1).div_euclid(W as i32) - cx0 + 1) as usize;
            let depth = ((zmax - 1).div_euclid(W as i32) - cz0 + 1) as usize;
            tiles.resize_with(width * depth, Vec::new);
            let mut at = 0;
            while !runs.is_empty() {
                let index = take(&mut runs, 1)?[0];
                let n = length(&mut runs)?;
                if n > count - at {
                    return Err("Baked map run outside its tile");
                }
                let end = at + n;
                if index == BLUEPRINT_KEEP {
                    at = end;
                    continue;
                }
                let block = *palette
                    .get(index as usize)
                    .ok_or("Invalid baked palette index")?;
                if block == BLUEPRINT_KEEP {
                    at = end;
                    continue;
                }
                // A run can cross multiple rows and vertical layers. Clip at
                // each row and chunk edge, even for negative world coordinates.
                while at < end {
                    let row = at / sx as usize;
                    let y = oy + (row / sz as usize) as i32;
                    let z = oz + (row % sz as usize) as i32;
                    let mut x = ox + (at % sx as usize) as i32;
                    let stop = end.min(at + (xmax - x) as usize);
                    if !(0..H as i32).contains(&y) {
                        at = stop;
                        continue;
                    }
                    let cz = z.div_euclid(W as i32);
                    let lz = z.rem_euclid(W as i32) as usize;
                    while at < stop {
                        let cx = x.div_euclid(W as i32);
                        let lx = x.rem_euclid(W as i32) as usize;
                        let n = (stop - at).min(W - lx);
                        let start = bidx(lx, y as usize, lz) as u16;
                        let tile = (cz - cz0) as usize * width + (cx - cx0) as usize;
                        tiles[tile].push(Span {
                            start,
                            len: n as u8,
                            block,
                        });
                        at += n;
                        x += n as i32;
                    }
                }
            }
            if at != count {
                return Err("Incomplete baked map");
            }
            for (i, mut spans) in tiles.drain(..).enumerate() {
                if spans.is_empty() {
                    continue;
                }
                let key = (cx0 + (i % width) as i32, cz0 + (i / width) as i32);
                match out.chunks.entry(key) {
                    Entry::Vacant(entry) => {
                        entry.insert(spans);
                    }
                    Entry::Occupied(mut entry) => entry.get_mut().append(&mut spans),
                }
            }
        }
        for spans in out.chunks.values_mut() {
            spans.shrink_to_fit();
        }
        Ok(out)
    }

    pub(super) fn is_empty(&self) -> bool {
        self.bounds.is_empty()
    }

    pub(super) fn contains(&self, x: i32, z: i32, margin: i32) -> bool {
        self.bounds.iter().any(|&[x0, z0, x1, z1]| {
            x >= x0.saturating_sub(margin)
                && x < x1.saturating_add(margin)
                && z >= z0.saturating_sub(margin)
                && z < z1.saturating_add(margin)
        })
    }

    pub(super) fn apply(&self, x0: i32, z0: i32, blocks: &mut [u8]) {
        if let Some(spans) = self.chunks.get(&(x0 / W as i32, z0 / W as i32)) {
            for span in spans {
                let start = span.start as usize;
                blocks[start..start + span.len as usize].fill(span.block);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(size: [i32; 3], runs: &[u8]) -> Vec<u8> {
        let mut data = Vec::new();
        for value in [-1, 0, -2]
            .into_iter()
            .chain(size)
            .chain([runs.len() as i32])
        {
            data.extend(value.to_le_bytes());
        }
        data.extend([1, 37]);
        data.extend(runs);
        data
    }

    #[test]
    fn preserves_empty_regions_and_tree_clearance() {
        let stamps = Stamps::read(&sample([35, 2, 3], &[255, 209, 1])).unwrap();
        assert!(stamps.chunks.is_empty());
        assert!(stamps.contains(33, 0, 0));
        assert!(!stamps.contains(34, 0, 0));
        assert!(stamps.contains(37, 4, 4));
        assert!(!stamps.contains(-6, 0, 4));
    }

    #[test]
    fn rejects_incomplete_runs_bad_dimensions_and_wrong_palettes() {
        let data = sample([32, 2, 3], &[0, 191, 1]);
        for n in 1..data.len() {
            assert!(Stamps::read(&data[..n]).is_err());
        }
        for bad in [
            sample([1, 1, 1], &[1, 0]),
            sample([1, 1, 1], &[0, 1]),
            sample([1, 1, 1], &[0, 128]),
            sample([1, 1, 1], &[0, 128, 128, 128, 128, 16]),
            sample([2, 1, 1], &[255, 0]),
            sample([1, 0, 1], &[0, 0]),
            sample([1, -1, 1], &[]),
            sample([1, i32::MAX, 2], &[]),
        ] {
            assert!(Stamps::read(&bad).is_err());
        }
        assert!(Stamps::read(&sample([0, 0, 1], &[])).is_ok());
        assert!(Stamps::read(&data).is_ok());
    }
}
