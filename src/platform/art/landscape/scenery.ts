import { tree, lantern, windmill, sails, axleHeight } from '../micro';
import { border } from '../courses/garden';
import { courseColors } from '../courses/paint';
import type { CourseProp } from '../courses/scenery';
import { localToCell } from './sites';
import { bridgeRail, lighthouse, porch } from './trim';
import type { LandscapePlan } from './index';

/** Model recipes are lazy. The server only needs the corresponding block structures. */
export function landscapeScenery({ buildings, settings, theme }: LandscapePlan): CourseProp[] {
  const props: CourseProp[] = [];
  const garden = () => border(courseColors({ theme }));
  for (const s of buildings.sites) {
    const yaw = ((s.yaw ?? 0) * Math.PI) / 180;
    function place(
      name: string,
      make: CourseProp['make'],
      x: number,
      z: number,
      scale = 1,
      direction = 0,
      dy = 0,
      motion?: CourseProp['motion'],
    ) {
      const p = localToCell(s, x, z);
      props.push({
        name,
        make,
        x: p.x + 0.5,
        y: s.y + dy,
        z: p.z + 0.5,
        yaw: yaw + direction,
        scale,
        motion,
        shadow: true,
        backdrop: false,
      });
    }
    const turn = Math.PI / 2;
    switch (s.kind) {
      case 'mill':
        place('mill', windmill, 0, 0, 1.32);
        place('vanes', sails, 0, 0, 1.32, 0, axleHeight * 1.32, 'turn');
        for (const i of [-1, 1]) {
          place('bed', garden, 2.18 * i, 3.43, 0.76);
          place('light', lantern, 3.14 * i, 2.7, 0.81);
        }
        break;
      case 'bridge':
        for (const i of [-1, 1]) {
          for (const j of [-6, -2, 2, 6]) place('rail', bridgeRail, j, 1.76 * i, 1, i < 0 ? Math.PI : 0);
          for (const j of [-8, 8]) place('light', lantern, j, 1.78 * i, 0.8);
        }
        break;
      case 'orchard': {
        const leaf = settings.preset === 'peaks' ? 'pine' : theme === 'canyon' ? 'maple' : s.x > 0 ? 'blossom' : 'spring';
        place(leaf, () => tree(leaf, false), 0, 0, leaf === 'pine' ? 1.88 : 1.65, 0.44);
        place('bed', garden, 0, 1.26, 1);
        place('bed', garden, 1.21, -0.34, 0.83, turn);
        break;
      }
      case 'pier':
        for (const i of [-1, 1]) {
          for (const j of [-1.5, 2.5]) place('rail', bridgeRail, 1.76 * i, j, 1, i * turn);
          place('light', lantern, 2 * i, -6, 0.85, 0, 1);
        }
        break;
      case 'beacon':
        place('beacon', lighthouse, 0, 0);
        break;
      case 'cabin':
        place('porch', porch, 0, 3);
        for (const i of [-1, 1]) {
          place('bed', garden, 3.85 * i, 0, 1.3, i * turn);
          place('light', lantern, 3.36 * i, 4, 0.75);
        }
        break;
    }
  }
  return props;
}
