import { Micro } from '@platform/art';
import { sculptures, type Sculpture } from '@platform/client/kits';
import { HOME, ISLES, grove, mill } from '../world';
import { landing, garden } from './landing';
import { beacon, fire } from './beacon';

export function harborPlan(lit: (i: number) => boolean) {
  const scale = 1.3125,
    yaw = Math.PI / 2;
  const parts: Sculpture[] = [
    { name: 'pier', x: 0, y: 80.019, z: 0, make: landing },
    { name: 'mill', ...mill, yaw, center: 4, scale, make: Micro.windmill },
    { name: 'sails', ...mill, y: mill.y + Micro.axleHeight * scale, yaw, scale, make: Micro.sails, motion: 'turn' },
  ];
  for (const isle of [HOME, ...ISLES]) {
    const { x, y, z } = isle.at;
    const i = ISLES.indexOf(isle);
    parts.push({
      name: 'ridge/' + isle.name,
      x,
      y: y + 1.029,
      z,
      center: -1,
      detail: 35,
      make: () => garden(isle),
      distant: () => garden(isle, false),
    });
    for (const tree of grove(isle)) {
      const { season } = tree;
      parts.push({
        name: season,
        ...tree,
        center: 3,
        range: 121,
        yaw: Math.sin(tree.x + tree.z) * 2,
        detail: 12,
        make: () => Micro.tree(season),
        distant: () => Micro.tree(season, false),
      });
    }
    if (i < 0) continue;
    const anchor = { x: x + 0.5, y: y + 1, z: z + 0.5, center: 4 };
    parts.push(
      { name: 'tower/' + i, ...anchor, make: () => beacon(i) },
      {
        name: 'light',
        ...anchor,
        shadow: false,
        make: fire,
        motion: (_client, node) => {
          node.visible = lit(i);
        },
      },
    );
  }
  for (const [x, y, z, scale, fabric] of [
    [54, 85, -22, 1.7, 'lagoon'],
    [37, 93, 23, 1.4, 'ember'],
    [-28, 87, -38, 1.9, 'indigo'],
    [-17, 102, 48, 2.3, 'lagoon'],
    [-63, 83, -96, 1.7, 'ember'],
    [57, 108, -163, 1.8, 'indigo'],
    [200, 90, -134, 1.9, 'ember'],
    [150, 106, 51, 2, 'indigo'],
    [97, 80, 142, 2, 'lagoon'],
  ] as const)
    parts.push({
      name: 'balloon/' + fabric,
      x,
      y,
      z,
      scale,
      center: scale * 4,
      shadow: false,
      make: () => Micro.balloon(fabric, false),
      motion: 'bob',
    });
  // A few short arcs over each landing, sharing a single gliding bird.
  for (const isle of [HOME, ...ISLES]) {
    for (let i = 0; i < 3; i++) {
      const { x, y, z } = isle.at;
      const r = isle.radius + 6 + i * 1.35;
      parts.push({
        name: 'gull',
        x,
        y: y + 6 + i * 1.04,
        z,
        shadow: false,
        range: 84,
        scale: 1.05 + i * 0.17,
        make: Micro.gull,
        motion: (client, node, at) => {
          const t = client.time * 0.24 + i * 0.29 + x * 0.07;
          node.position.set(x + r * Math.cos(t), at.y + 1.14 * Math.sin(t * 1.54), z + r * Math.sin(t));
          node.rotation.set(0.1 * Math.cos(t * 1.54), -t, 0.23 + 0.1 * Math.cos(3 * t), 'YXZ');
        },
      });
    }
  }
  // Far below the flight lane, even if volumetric clouds are turned off.
  const { sample } = Micro.colors.gardenNoise(15);
  for (let x = -95; x <= 325; x += 40)
    for (let z = -298; z <= 245; z += 36) {
      parts.push({
        name: 'cloud',
        x: x + 23 * sample(),
        y: 23 + 19 * sample(),
        z: z + 21 * sample(),
        scale: 1.4 + sample() * 1.7,
        yaw: sample() * Math.PI,
        range: 142,
        shadow: false,
        make: Micro.cloud,
        motion: (client, node, at) => {
          node.position.x = at.x + 4 * Math.sin(0.035 * client.time + at.z);
        },
      });
    }
  return parts;
}

export function harbor(lit: (i: number) => boolean) {
  return sculptures('skyship', harborPlan(lit));
}
