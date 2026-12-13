import { chunkMesh } from './terrain-mesh';

/** Hand off the actual vertex, index and pixel buffers without copying or encoding them. */
self.onmessage = (e: MessageEvent<{ x0: number; z0: number; shaped: boolean; lean: boolean }>) => {
  const { x0, z0, shaped, lean } = e.data;
  const mesh = chunkMesh(x0, z0, shaped, lean);
  const { positions, normals, uvs, indices, pixels } = mesh;
  (self as unknown as Worker).postMessage(mesh, [positions.buffer, normals.buffer, uvs.buffer, indices.buffer, pixels.buffer]);
};
