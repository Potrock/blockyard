import type { CosmeticModel } from '@platform';
import type { Client } from '@platform/client';
import { Euler, Vec3 } from '@platform/client/math';
import type { VoyageDisplay } from '@platform/art';
import { attachment } from '../firstperson/attachment';

/** Split cane, cork grips and a brass fly reel, in texels about the grip. */
function tackle(): CosmeticModel {
  const boxes: CosmeticModel['boxes'] = [];
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, round = .12) =>
    boxes.push({ from: [x - w / 2, y - h / 2, z - d / 2], to: [x + w / 2, y + h / 2, z + d / 2], color, round });
  const brass = '#e8a03b', edge = '#ffdb80', ink = '#202d42', cord = '#45a79b';
  part(0, 0, 0, 1.25, 4.5, 1.25, '#925036', .45);
  part(0, -2.25, 0, 1.5, .55, 1.5, ink, .41);
  part(0, -2.5, 0, 1.25, .25, 1.25, brass, .36);
  for (const y of [-1.75, 1.75]) part(0, y, 0, 1.25, .3, 1.25, brass, .39);
  part(0, 2.25, 0, 1, .5, 1, ink);
  part(0, 3.5, 0, .73, 2.55, .73, '#905238');
  part(0, 6.35, 0, .49, 3.5, .49, '#ed9441');
  part(0, 9.6, 0, .24, 3.1, .24, '#ffd178');
  for (const y of [4.75, 7.75, 10.75]) {
    const w = y < 5 ? .75 : .5;
    part(0, y, 0, w, .5, w, ink);
    part(0, y + .35, 0, w, .25, w, brass);
  }
  part(0, 11, .25, .5, .5, .55, edge);
  // A slightly offset reel lets the running line clear the handle.
  part(-.5, 3.5, .38, 1.3, .56, .62, brass);
  const disc = (z: number, diameter: number, width: number, color: string) =>
    part(-.75, 3.5, z, diameter, diameter, width, color, diameter * .5);
  disc(.75, 2.5, .4, ink);
  disc(1, 2, .5, cord);
  disc(1.4, 2.5, .4, brass);
  disc(1.58, 2, .3, ink);
  disc(1.75, 1.32, .3, '#147778');
  disc(2, .75, .26, edge);
  part(-1.5, 3.75, 1.89, .44, .44, .61, brass);
  part(-1.5, 3.75, 2.32, .54, .54, .39, '#673538');
  return { boxes };
}

export function angler(client: Client) {
  const rod = attachment(tackle(), { mount: 'handle' });
  rod.setup(client);
  const line = client.view.line('#ffeebc', .003);
  client.view.root.add(line.node);
  const tip = new Vec3(), float = new Vec3(), end = new Vec3(), eye = new Vec3(0, .31, 0);
  const turn = new Euler();
  let castAt = 0, cork: number | null = null, struck = false;

  return {
    frame(data: VoyageDisplay | null) {
      const next = data?.cork ?? null;
      if (next !== cork) castAt = client.time;
      cork = next;
      struck = !!data && data.bite !== null && data.bite >= 0;
      const age = client.time - castAt;
      const twitch = struck ? .075 * Math.sin(age * 21) : .018 * Math.sin(age * 3.5);
      const dip = .39 * Math.exp(-(((age - .33) / .14) ** 2));
      rod.visible = cork !== null;
      rod.angle.setFromEuler(turn.set(-.71 + twitch - dip, .18, .115, 'YXZ'));
      rod.frame(client);
    },
    late() {
      line.node.visible = false;
      if (cork === null || !rod.point(0, 11, .38, tip) || !client.scene.propPoint(cork, eye, float)) return;
      // Follow the actual interpolated cork through the camera zoom, wave bob and strike.
      if (!client.view.project(float, 3.75, end)) return;
      const age = client.time - castAt;
      if (age < .31 || Math.abs(end.y) > 2.55 || tip.z >= 0) return;
      const sag = struck ? .026 : .155 + .036 * Math.sin(age * 4) + Math.max(0, .74 - age) * .5;
      line.between(tip, end, sag);
    },
    dispose() {
      rod.dispose();
      client.view.free(line.node);
    },
  };
}
