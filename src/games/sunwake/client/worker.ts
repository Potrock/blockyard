import { sceneryPlan, surface, type Task } from './designs';

const plan = sceneryPlan();
self.onmessage = ({ data }: MessageEvent<Task>) => {
  const mesh = surface(plan, data);
  const { positions, normals, uvs, indices, pixels, emissive } = mesh;
  const transfer = [positions.buffer, normals.buffer, uvs.buffer, indices.buffer, pixels.buffer];
  if (emissive) transfer.push(emissive.buffer);
  (self as unknown as Worker).postMessage(mesh, transfer);
};
