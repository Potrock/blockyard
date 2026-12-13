import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { loadEngineSync } from '../../src/platform/engine/wasm';
import type { SceneObject } from '../../src/platform/api/scene';
import { islandPlan } from '../../src/platform/studio/isles';
import { islandStage } from '../../src/platform/studio/island-stage';
import { PrefabSession } from '../../src/platform/studio/prefab/session';
import { assetGuide } from '../../src/platform/api/asset-guide';
import { stageMarkers } from '../../src/platform/studio/markers';
import { layout, starter, type Box } from '../../src/platform/studio/project';
import { floorOf, StageShadows } from '../../src/platform/studio/shadows';
import { studioGround } from '../../src/platform/studio/terrain';
import { PlayerView } from '../../src/platform/studio/player-view';
import { landscapePlan, landscapeStart } from '../../src/platform/art/landscape';
import { readLandscape } from '../../src/platform/art/landscape/settings';
import { islandStart } from '../../src/platform/art/coast';
import { EYE } from '../../src/platform/client/camera';
import { check } from './_harness';

export default async function terrain() {
  loadEngineSync(readFileSync('engine/pkg/voxel_engine_bg.wasm'));
  const pair: Box[] = [
    [-1, 69, 0, 2, 1, 1, 'oak_log'],
    [0, 69, 0, 1, 1, 1, 'grass_block'],
  ];
  let refreshed = 0;
  const mesh = studioGround(pair, false, () => refreshed++);
  const { geometry, material } = mesh;
  check(geometry.index?.count === 60, 'two adjacent blocks, ten exterior faces even after painting the right block twice');
  geometry.computeBoundingBox();
  const b = geometry.boundingBox!;
  check(
    b.min.equals(new THREE.Vector3(-1.5, -1.5, -0.5)) && b.max.equals(new THREE.Vector3(0.5, -0.5, 0.5)),
    'Studio origin and half-cell offset',
  );
  const { position, normal, uv } = geometry.attributes;
  check(
    uv.array.every((v) => v > 0 && v < 1),
    'atlas gutters on all sides',
  );
  for (let i = 0; i < geometry.index.count; i += 3) {
    const a = geometry.index.getX(i);
    const vertex = (j: number) => new THREE.Vector3().fromBufferAttribute(position, geometry.index!.getX(i + j));
    const n = vertex(1)
      .sub(vertex(0))
      .cross(vertex(2).sub(vertex(0)));
    check(n.equals(new THREE.Vector3().fromBufferAttribute(normal, a)), 'outward winding of every triangle');
  }
  const map = material.map!;
  const before = map.version;
  await Promise.resolve();
  check(refreshed === 1 && map.version > before, 'real engine tiles refresh the viewport once');
  const doomed = studioGround(pair, true, () => refreshed++);
  doomed.material.map!.dispose();
  await Promise.resolve();
  check(refreshed === 1, 'late texture loads leave discarded scenes alone');
  const { points, boxes } = layout(starter('hunt'));
  const full = studioGround(boxes),
    lean = studioGround(boxes, true);
  check(
    full.geometry.index!.count < 20000 && lean.geometry.index!.count === full.geometry.index!.count,
    'same silhouette, no buried faces',
  );
  const detailed = full.geometry.attributes.color.array,
    simple = lean.geometry.attributes.color.array;
  check(detailed.every((v, i) => v <= simple[i]) && detailed.some((v, i) => v < simple[i]), 'lean skips the canopy shadows');
  const root = new THREE.Group();
  const tick = stageMarkers(root, 'hunt', points);
  const tokens = root.children.find((o) => o instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
  check(tokens.count === points.length && tokens.count > 1, 'one batch of pickups');
  const prev = tokens.instanceMatrix.version;
  tick(0.4);
  check(tokens.instanceMatrix.version > prev, 'pickup movement');
  const mark = new THREE.Matrix4();
  tokens.getMatrixAt(0, mark);
  const enlarged = mark.determinant();
  tick(0, true);
  tokens.getMatrixAt(0, mark);
  check(
    mark.determinant() < enlarged && Math.abs(mark.elements[13] + 0.2) < 0.001 && !root.children[0].visible,
    'player sees settled pickups without the editor start arrow',
  );
  tick(0.5, false);
  check(root.children[0].visible, 'start returns in map view');
  const floor = floorOf(pair);
  check(floor(-0.1, 0) === 70 && floor(0, 1) === -Infinity && floor(0.5, 0.5, 69) === -Infinity, 'ground edges and overhead blocks');
  const shadows = new StageShadows(floor, 1, [], root);
  const seat: SceneObject = { asset: 'Bench Tall Orchard', id: 'seat', x: 0.5, y: 70, z: 0.5, yaw: 45, scale: 1, components: [] };
  const batch = root.children.at(-1) as THREE.InstancedMesh;
  const pose = new THREE.Matrix4();
  shadows.update(seat);
  batch.getMatrixAt(0, pose);
  check(pose.elements[13] > -0.5 && pose.elements[13] < -0.45, 'shadow on the supporting tile');
  shadows.update({ ...seat, x: 2 });
  batch.getMatrixAt(0, pose);
  check(batch.count === 1 && pose.determinant() === 0, 'no floating footprints between platforms or extra instances after a move');
  const plan = islandPlan(starter('isles'));
  const { landing } = plan.islands[0];
  const island = islandStage(plan);
  const editor=new PrefabSession(starter('isles'));
  editor.fromPack('crossing','ferry',[assetGuide('crossing').pack]);
  const anchor={x:plan.islands[0].x+.5,y:65,z:plan.islands[0].z+17};
  editor.place({...anchor,x:anchor.x+3.5,z:anchor.z-2},{
    obstacles:[{...anchor,radius:1.2}],ground:p=>island.ground(p.x,p.z,p.y),
  });
  check(editor.project.scene.length===6&&editor.project.scene.every(o=>island.ground(o.x,o.z)===o.y),'staged crossing has open sky and solid ground for each child');
  check(island.ground(landing.x, landing.z) === landing.y && !Number.isFinite(island.ground(256, 0)), 'actual pier and open water');
  check(
    island.mesh.geometry.index!.count / 3 < 100000 && island.scenery().length > 20,
    'painted port with decorative details and buried faces removed',
  );
  const port = new PlayerView(islandStart(), 0.395);
  const cam = port.project(1.5);
  check(
    cam.position.x === 0 && cam.position.z === 9 && Math.abs(cam.position.y - (65.08 + EYE - 70.5)) < 0.001,
    'the same eye as the player on the dock',
  );
  const view = landscapeStart(landscapePlan(readLandscape({ spawn: { x: -2, z: 1, yaw: 90 } }), 'meadow'));
  const player = new PlayerView(view, 0.6);
  const original = player.eye.clone();
  player.move(2, 1, 1);
  check(player.eye.distanceTo(original.clone().add(new THREE.Vector3(-2, 1, -1))) < 1e-6, 'motion relative to custom spawn yaw');
  player.zoom = 2;
  player.reset();
  check(
    player.eye.equals(original) && player.zoom === 1 && player.pitch === view.spawnPitch,
    'return to spawn restores position, pitch and zoom',
  );
  check(
    player.project(0.7, true).coordinateSystem === THREE.WebGPUCoordinateSystem &&
      player.project(0.7).coordinateSystem === THREE.WebGLCoordinateSystem,
    'renderer switch restores clip coordinates',
  );
  for (const obj of [mesh, doomed, full, lean, island.mesh]) {
    obj.geometry.dispose();
    obj.material.map?.dispose();
    obj.material.dispose();
  }
}
