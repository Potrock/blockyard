import { exhibits } from './exhibits';

const list = exhibits();
self.onmessage = (e: MessageEvent<{ index: number; far: boolean }>) => {
  const { index, far } = e.data;
  const design = list[index];
  const data = (far ? design.distant! : design.make)().mesh();
  const { positions, normals, uvs, indices, pixels, emissive } = data;
  const buffers = [positions.buffer, normals.buffer, uvs.buffer, indices.buffer, pixels.buffer];
  if (emissive) buffers.push(emissive.buffer);
  (self as unknown as Worker).postMessage(data, buffers);
};
