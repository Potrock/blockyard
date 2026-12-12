import * as THREE from 'three';

/**
 * Mark only hard folds on a triangle soup. UV seams often duplicate vertices on exactly the
 * same edge. Weld positions for the adjacency test only, leaving the original normals and UVs.
 * The three interpolated components approach zero at painted edges, never at quad diagonals.
 */
export function finishEdges(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  if (!p || !normal || geo.index || !p.count || p.count > 240000 || p.count % 3) return;
  geo.computeBoundingBox();
  const min = geo.boundingBox!.min;
  const range = geo.boundingBox!.getSize(new THREE.Vector3());
  const factor = 65535 / Math.max(1e-6, range.x, range.y, range.z);
  const corners = new Map<number, number>();
  const edges = new Map<number, number>();
  const attr = new Uint8Array(p.count * 3).fill(255);
  const key = (i: number) => {
    const x = Math.round((p.getX(i) - min.x) * factor);
    const y = Math.round((p.getY(i) - min.y) * factor);
    const z = Math.round((p.getZ(i) - min.z) * factor);
    const k = (x * 65536 + y) * 65536 + z;
    const existing = corners.get(k);
    if (existing !== undefined) return existing;
    corners.set(k, i);
    return i;
  };
  const mark = (i: number) => {
    const opposite = i % 3;
    const start = 3 * (i - opposite);
    for (let v = 0; v < 3; v++) if (v !== opposite) attr[start + 3 * v + opposite] = 0;
  };
  const n = new THREE.Vector3();
  const other = new THREE.Vector3();
  const edge = (a: number, b: number, i: number) => {
    if (a === b) return;
    const k = Math.min(a, b) * p.count + Math.max(a, b);
    const j = edges.get(k);
    if (j === undefined) edges.set(k, i);
    else if (n.fromBufferAttribute(normal, i).dot(other.fromBufferAttribute(normal, j)) < 0.82) {
      mark(i);
      mark(j);
    }
  };
  for (let i = 0; i < p.count; i += 3) {
    const a = key(i),
      b = key(i + 1),
      c = key(i + 2);
    edge(b, c, i);
    edge(a, c, i + 1);
    edge(a, b, i + 2);
  }
  geo.setAttribute('crease', new THREE.Uint8BufferAttribute(attr, 3, true));
}
