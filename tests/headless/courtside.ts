import { equal, ok } from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Client, KitControls } from '@platform/client';
import { courtsideCamera, matchCamera } from '@platform/client/kits';
import { CAMERA as hoop, FLOOR, HALF_LENGTH as court, HALF_WIDTH as width } from '../../src/games/blockjam/court';
import { CAMERA as ice, ICE, HALF_LENGTH as rink, HALF_WIDTH as boards } from '../../src/games/blockice/rink';

export default function closeViews() {
  const camera = new PerspectiveCamera();
  const point = new Vector3();
  const play = new Vector3();
  const local = new Vector3();
  let samples = 0;
  for (const opts of [
    { floor: ICE, halfLength: rink, halfWidth: boards, camera: ice },
    { floor: FLOOR, halfLength: court, halfWidth: width, camera: hoop },
  ]) {
    for (const aspect of [390 / 844, 1, 1.77, 844 / 390]) {
      camera.aspect = aspect;
      for (const watching of [false, true]) {
        const close = courtsideCamera(opts);
        for (let f = 0; f <= 350; f++) {
          const t = f / 35,
            reverse = watching && f >= 170;
          const x = Math.sin(t) * opts.halfLength;
          const z = Math.cos(1.32 * t) * opts.halfWidth;
          const lift = Math.max(0, Math.cos(t * 2));
          local.set(x, opts.floor + 2 * lift, z);
          play.set(f % 103 === 1 ? -x : x + Math.sin(t * 3), opts.floor + lift * 5.8, f > 35 && f < 80 ? -z : z);
          const pose = close(1 / 35, aspect, play, watching ? null : local, reverse);
          camera.position.copy(pose.position);
          camera.fov = pose.fov;
          camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
          camera.updateMatrixWorld();
          camera.updateProjectionMatrix();
          ok(Math.abs(camera.position.z) < 29, 'camera stays in front of the gallery');
          ok(camera.position.z > pose.target.z !== reverse);
          for (const height of watching ? [0] : [0, 2.35]) {
            point.copy(watching ? play : local);
            point.y += height;
            point.project(camera);
            ok(
              Math.abs(point.x) < 0.81 && Math.abs(point.y) < 0.82 && point.z < 1,
              'subject stays visible through a jump, pass or reverse cut',
            );
            samples++;
          }
        }
      }
    }
    const selected: string[] = [];
    const match = matchCamera(opts);
    const client = {
      hud: { toast: (message: string) => selected.push(message) },
      view: { camera },
      camera: { take() {} },
    } as unknown as Client;
    const key = {
      pressed: (code: string, watching: boolean) => code === 'KeyV' && watching,
      consume: (code: string) => equal(code, 'KeyV'),
    } as unknown as KitControls;
    match.controls(client, key, false);
    match.controls(client, key, false);
    ok(match.reverse);
    match.frame(client, 0.02, play, local);
    ok(!match.reverse, 'joining a team resets the reverse camera');
    match.controls(client, key, true);
    match.controls(client, key, true);
    equal(selected.join(','), 'Close view,Reverse view,Player view,Broadcast');
  }
  ok(samples > 8000);
}
