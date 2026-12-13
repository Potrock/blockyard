import * as THREE from 'three';
import { collectible } from '../art/collectibles';
import { cosmeticLook } from '../render/cosmetics';
import { pickupScale, pickupBob, pickupYaw } from '../render/pickup-pose';
import type { Point, Template } from './project';

/** Keep a clear start marker on the ground. The token shape and paint are the ones
 * worn, collected and held in the actual hunt. One draw for all objective markers. */
export function stageMarkers(
  root: THREE.Group,
  template: Template,
  points: Point[],
  spawn?: { x: number; y: number; z: number; yaw: number },
) {
  const islands = template === 'isles',
    hunt = template === 'hunt';
  const cyan = new THREE.MeshBasicMaterial({ color: 0x76fff0, side: THREE.DoubleSide });
  const start = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.66, 20), cyan);
  start.rotation.x = -Math.PI / 2;
  start.position.set(0, islands ? -5.35 : -0.445, islands ? 9 : 0);
  if (islands) start.scale.setScalar(2.8);
  if (spawn) {
    start.position.set(spawn.x, spawn.y - 70.42, spawn.z);
    start.rotateZ((spawn.yaw * Math.PI) / 180);
    start.scale.setScalar(1.35);
  }
  root.add(start);
  const arrow = new THREE.Shape();
  arrow.moveTo(0, 0.42);
  for (const [x, z] of [
    [0.36, -0.25],
    [0, -0.08],
    [-0.36, -0.25],
    [0, 0.42],
  ])
    arrow.lineTo(x, z);
  start.add(new THREE.Mesh(new THREE.ShapeGeometry(arrow), cyan));

  if (!points.length)
    return (_time: number, player?: boolean) => {
      start.visible = !player;
    };
  let geometry: THREE.BufferGeometry;
  let material: THREE.Material;
  let scale = 1;
  if (hunt) {
    const { geometry: heart, albedo, emissive } = cosmeticLook(collectible('heart'));
    emissive.dispose();
    heart.computeBoundingSphere();
    const { center, radius } = heart.boundingSphere!;
    scale = pickupScale(radius);
    geometry = heart.translate(-center.x, -center.y, -center.z);
    material = new THREE.MeshStandardMaterial({ map: albedo, roughness: 0.68, emissive: 0x370e1b, emissiveIntensity: 0.45 });
  } else {
    geometry = new THREE.OctahedronGeometry(islands ? 1.7 : 0.55);
    material = new THREE.MeshStandardMaterial({ color: 0xffcd49, emissive: 0xff920a, emissiveIntensity: 0.5 });
  }
  const markers = new THREE.InstancedMesh(geometry, material, points.length);
  markers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(markers);
  const rays = hunt ? beams(points) : undefined;
  if (rays) root.add(rays);
  const transform = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const update = (time: number, player?: boolean) => {
    start.visible = !player;
    markers.visible = !player || hunt;
    if (rays) rays.visible = !!player;
    if (!markers.visible) return;
    const pickups = hunt && player;
    size.setScalar(hunt ? (pickups ? scale : 1.95) : 1);
    for (const [i, [x, z]] of points.entries()) {
      const height = pickups ? -0.2 + pickupBob(time, i) : (islands ? -1.5 : 0.7) + 0.12 * Math.sin(i * 0.85 + time * 2);
      const yaw = pickups ? pickupYaw(time, i) : hunt ? 0.44 * Math.sin(i + time) : time * 1.5;
      transform.makeRotationY(yaw).scale(size).setPosition(x, height, z);
      markers.setMatrixAt(i, transform);
    }
    markers.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return update;
}

/** Two crossing ribbons for each pickup, batched into a single translucent draw. */
function beams(points: Point[]) {
  const width = 32,
    height = 64;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = Math.abs((2 * (x + 0.5)) / width - 1),
        v = (y + 0.5) / height;
      const glow = (1 - u) ** 2 * (1 - v) ** 2;
      pixels.set([255, 134, 180, Math.round(glow * 137)], (y * width + x) * 4);
    }
  const map = new THREE.DataTexture(pixels, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mat.forceSinglePass = true;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 7).translate(0, 3.5, 0), mat, points.length * 2);
  const pose = new THREE.Matrix4();
  points.forEach(([x, z], i) => {
    for (let j = 0; j < 2; j++) mesh.setMatrixAt(i * 2 + j, pose.makeRotationY((j * Math.PI) / 2).setPosition(x, -0.48, z));
  });
  return mesh;
}
