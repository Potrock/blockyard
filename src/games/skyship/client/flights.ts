import { Micro } from '@platform/art';
import { Mat4, Quat, Vec3 } from '@platform/client/math';
import { firstPerson, figures } from '@platform/client/kits';
import type { Client, ClientKit } from '@platform/client';
import { chart } from './chart';
import { harbor } from './harbor';
import { FLIGHT, station, type Flight } from '../flight';

/** Use the actual rim for both the pilot's hands and the figure seen by crew. */
export function flights(): ClientKit[] {
  let flight: Flight | undefined;
  const origin = new Vec3(),
    up = new Vec3(),
    forward = new Vec3(),
    left = new Vec3(),
    basis = new Mat4(),
    inverse = new Quat();
  const l = new Vec3(),
    r = new Vec3();
  const rim = { left: { x: -0.47, y: 0.17, z: 0.06 }, right: { x: 0.47, y: 0.17, z: 0.06 } };
  const pivot = { ...station, z: station.z - 0.17 };
  const above = { ...pivot, y: pivot.y + 1 },
    ahead = { ...pivot, z: pivot.z - 1 };
  const hand = (client: Client, side: 'left' | 'right') =>
    flight && client.scene.propPoint(flight.wheel, rim[side], side === 'left' ? l : r);

  return [
    figures.humanoid({
      action(client, fig) {
        if (!flight?.pilot || fig.player !== flight.pilot) return;
        const id = flight.ship,
          scene = client.scene;
        if (!scene.propPoint(id, pivot, origin) || !scene.propPoint(id, ahead, forward) || !scene.propPoint(id, above, up)) return;
        if (!hand(client, 'left') || !hand(client, 'right')) return;
        forward.sub(origin).normalize();
        up.sub(origin).normalize();
        left.crossVectors(up, forward).normalize();
        fig.root.position.copy(origin);
        fig.root.quaternion.setFromRotationMatrix(basis.makeBasis(left, up, forward));
        inverse.copy(fig.root.quaternion).invert();
        return {
          left: l.sub(origin).applyQuaternion(inverse),
          right: r.sub(origin).applyQuaternion(inverse),
          bend: 0.2,
          crouch: 0.08,
          planted: true,
          stance: 0.16,
          twist: 0.06 * (l.y - r.y),
        };
      },
    }),
    {
      name: FLIGHT,
      setup(client) {
        flight = undefined;
        client.on(FLIGHT, (value) => {
          flight = value as Flight;
        });
        for (const [key, model] of [
          ['hull', Micro.airship()],
          ['wheel', Micro.airshipWheel()],
          ['rotor', Micro.airshipRotor()],
        ] as const) {
          void client.scene
            .sculpt(model)
            .then((mesh) => mesh?.asProp('skyship/' + key))
            .catch((error) => console.warn('Skyship ' + key, error));
        }
      },
    },
    harbor((i) => !!flight?.beacons[i]),
    chart(() => flight),
    firstPerson.contact((client, side) => {
      if (!flight?.pilot || client.me.id !== flight.pilot) return null;
      const at = hand(client, side);
      return at ? { at, open: 0.22 } : null;
    }),
  ];
}
