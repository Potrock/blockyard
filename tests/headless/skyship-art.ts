import { PerspectiveCamera, Vector3 } from 'three';
import type { MicroModel } from '@platform/art';
import { PlayerCamera } from '../../src/platform/client/camera';
import type { PlayerFrame } from '../../src/platform/sim/player';
import { airship, airshipWheel, airshipRotor } from '../../src/platform/art/micro';
import { HOME, ISLES, ground, grove } from '../../src/games/skyship/world';
import { harborPlan } from '../../src/games/skyship/client/harbor';
import { check } from './_harness';

function checkZoom() {
  const camera = new PlayerCamera(new PerspectiveCamera(75, 16 / 9, 0.01, 500));
  const player = { x: 0, y: 0, z: 14, view: { seq: 1, yaw: 0, pitch: 0 }, vx: 0, vz: 0, bob: 0, onGround: true } as PlayerFrame;
  const center = new Vector3(0, 7, 0);
  const orbit = { seq: 1, prop: 1, offset: null, min: 0, max: 70, distance: 0, firstStep: 41 };
  function settle(want: number) {
    for (let i = 0; i < 90; i++) camera.follow(1 / 60, player, center);
    check(
      Math.abs(camera.distance - want) < 0.02 && camera.thirdPerson === want > 1.2,
      'zoom expected ' + want + ' got ' + camera.distance,
    );
  }
  camera.setOrbit(orbit);
  settle(0);
  camera.zoom(1);
  camera.setOrbit(orbit);
  settle(41);
  camera.zoom(1);
  settle(53.3);
  camera.toggleOrbit();
  settle(0);
  camera.toggleOrbit();
  settle(41);
  camera.zoom(-1);
  settle(0);
  camera.setOrbit({ ...orbit, seq: 2, firstStep: undefined });
  camera.zoom(1);
  settle(2);
  camera.setOrbit({ ...orbit, seq: 3, min: 6, distance: 6, wheel: false });
  camera.toggleOrbit();
  settle(6);
  camera.setOrbit(null);
  camera.toggleOrbit();
  settle(0);
}

function tris(m: MicroModel) {
  const data = m.mesh();
  check(data.indices.length > 0 && data.positions.every(Number.isFinite), 'finite mesh');
  return data.indices.length / 3;
}

export default function skyshipArt() {
  checkZoom();
  const hull = tris(airship()),
    small = tris(airship({ fabric: 'indigo', detail: false }));
  check(
    hull < 35000 && small < 0.65 * hull && tris(airshipWheel()) < 2000 && tris(airshipRotor()) < 1500,
    'moving parts stay within budget',
  );
  const parts = harborPlan(() => false);
  const made = new Set<string>();
  for (const part of parts) {
    if (made.has(part.name)) continue;
    made.add(part.name);
    const n = tris(part.make());
    if (part.distant) check(tris(part.distant()) < n * 0.65, 'distant model should be cheaper for ' + part.name);
    check(n < 48000, 'sculpture budget for ' + part.name + ' ' + n);
  }
  for (const island of [HOME, ...ISLES]) {
    const groundAt = new Set<string>();
    ground(island, (x, z) => groundAt.add(x + '/' + z));
    for (const t of grove(island)) check(groundAt.has(Math.floor(t.x) + '/' + Math.floor(t.z)), 'solid tree base on ' + island.name);
    if (island === HOME) continue;
    for (const x of [-4, 4]) check(groundAt.has(island.at.x + x + '/' + island.at.z), 'lift on solid ground at ' + island.name);
  }
  console.log(
    '  ' +
      made.size +
      ' designs, ' +
      parts.length +
      ' placements, ' +
      hull +
      ' hull triangles, ' +
      small +
      ' distant, unobstructed first zoom step',
  );
}
