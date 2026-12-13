import { ok } from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { sidelineCamera } from '@platform/client/kits';
import { CAMERA as hoop, FLOOR, HALF_LENGTH as court, HALF_WIDTH as width } from '../../src/games/blockjam/court';
import { CAMERA as ice, ICE, HALF_LENGTH as rink, HALF_WIDTH as boards } from '../../src/games/blockice/rink';

const venues = [
  { floor: ICE, halfLength: rink, halfWidth: boards, camera: ice },
  { floor: FLOOR, halfLength: court, halfWidth: width, camera: hoop },
];
export default function sideline() {
  const camera = new PerspectiveCamera();
  const v = new Vector3();
  let samples = 0;
  for (const opts of venues) {
    const { floor, halfLength: x, halfWidth: z } = opts;
    for (const aspect of [390 / 844, 1, 1440 / 840, 844 / 390]) {
      camera.aspect = aspect;
      const project = (pose: ReturnType<ReturnType<typeof sidelineCamera>>, point: Vector3) => {
        camera.position.copy(pose.position);
        camera.fov = pose.fov;
        camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        v.copy(point).project(camera);
        samples++;
        ok(
          Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.88 && v.z < 1,
          `action stays inside ${aspect.toFixed(2)} frame at ${point.toArray()}: ${v.toArray()}`,
        );
      };
      for (const px of [-x, 0, x])
        for (const pz of [-z, 0, z])
          for (const height of [0, 2, 5]) {
            const point = new Vector3(px, floor + height, pz);
            for (const local of [null, new Vector3(-px, floor, -pz), new Vector3(px, floor, pz)]) {
              const pose = sidelineCamera(opts)(1 / 60, aspect, point, local);
              project(pose, point);
              if (height === 0) project(pose, point.clone().add(new Vector3(0, 2.3, 0)));
            }
          }
      // Cross the whole venue on a fast pass, then return via the near boards.
      for (const fps of [24, 60]) {
        const follow = sidelineCamera(opts);
        const local = new Vector3(0.35 * x, floor, 0);
        const point = new Vector3();
        for (let frame = 0; frame <= fps * 3; frame++) {
          const t = frame / fps;
          point.set(
            -x * Math.cos((Math.PI * t) / 1.5),
            floor + 0.05 + Math.sin((t * Math.PI) / 1.5) ** 2 * 3,
            z * 0.86 * Math.sin((Math.PI * t) / 1.5),
          );
          const pose = follow(1 / fps, aspect, point, local, frame === fps * 1.5);
          project(pose, point);
        }
      }
    }
  }
  ok(samples > 2800);
}
