export type Piece = [number, number, number, number, number, number, string];

/** Normalize the pivot and remove overwritten faces before preview and placement. */
export function shape(pieces: Piece[], unit: number) {
  const ends = [0, 1, 2].map((i) => Math.min(...pieces.map((p) => p[i] as number)));
  const [w, t, d] = ends.map((start, i) => Math.max(...pieces.map((p) => (p[i] as number) + (p[i + 3] as number))) - start);
  for (const p of pieces) {
    p[0] -= ends[0];
    p[1] -= ends[1];
    p[2] -= ends[2];
  }
  // A later fill replaces the old cells just as it does in Blueprint. Split only
  // intersections so the editor has no coincident faces or per-voxel draw calls.
  let visible: Piece[] = [];
  for (const piece of pieces) {
    const next: Piece[] = [];
    for (const prev of visible) {
      if (
        prev[0] >= piece[0] + piece[3] ||
        prev[1] >= piece[1] + piece[4] ||
        prev[2] >= piece[2] + piece[5] ||
        piece[0] >= prev[0] + prev[3] ||
        piece[1] >= prev[1] + prev[4] ||
        piece[2] >= prev[2] + prev[5]
      ) {
        next.push(prev);
        continue;
      }
      const overlap: Piece = [...prev];
      for (const i of [0, 1, 2] as const) {
        const extent = (i + 3) as 3 | 4 | 5;
        const start = piece[i],
          end = start + piece[extent],
          last = overlap[i] + overlap[extent];
        if (overlap[i] < start) {
          const low: Piece = [...overlap];
          low[extent] = start - overlap[i];
          next.push(low);
          overlap[i] = start;
          overlap[extent] = last - start;
        }
        if (last > end) {
          const high: Piece = [...overlap];
          high[i] = end;
          high[extent] = last - end;
          next.push(high);
          overlap[extent] = end - overlap[i];
        }
      }
    }
    if (next.length >= 512) throw Error('Too many intersecting boxes. Use fewer overlapping details.');
    next.push(piece);
    visible = next;
  }
  return { pieces: visible, w, h: t, d, unit };
}
