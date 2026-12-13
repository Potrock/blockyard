import type { ClientKit } from '@platform/client';
import { matchCamera } from '@platform/client/kits';
import type { SkateState } from '../moves';
import { CAMERA, goal, HALF_LENGTH, HALF_WIDTH, ICE, type Side } from '../rink';
import type { IceView } from './state';

/**
 * The broadcast camera: up in the stands on the near side, panning with the puck along the rink
 * (easing, a little behind it), drifting a touch toward the far boards when the play's there,
 * punching in on a goal. It's this screen's own (the server knows
 * nothing of it), and it watches from the home page too.
 *
 * And which way our own skater faces: where they're skating, squared to the net while they wind
 * up a shot (the view's turn is their figure's facing; the camera above is the screen's).
 */
export function cameraKit(view: IceView): ClientKit {
  const follow = matchCamera(
    { camera: CAMERA, floor: ICE, halfLength: HALF_LENGTH, halfWidth: HALF_WIDTH },
    { Space: null, ShiftLeft: null, KeyE: null, KeyV: 'View' },
  );
  return {
    name: 'ice.camera',
    frame(client, dt) {
      // In development, a camera of one's own for shooting art (`__iceCam = { position, target, fov }`).
      const art = import.meta.env.DEV ? (globalThis as unknown as { __iceCam?: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; fov?: number } }).__iceCam : undefined;
      if (art) return client.camera.take(art);
      const me = client.me;
      const local = me.id && !me.flying && !me.dead && view.skaters.has(me.id) ? me.position : null;
      const scored = view.moments.some((m) => m.k === 'goal');
      follow.frame(client, dt, view.focus ?? view.flight ?? centre, local, scored, view.holder);
      view.reverse = follow.reverse;
    },
    controls(client, c, dt) {
      follow.controls(client, c, !!client.me.id && view.skaters.has(client.me.id));
      const s = client.me.abilities?.skate as unknown as SkateState | undefined;
      if (!s || !c.active) return;
      const p = client.me.position;
      const v = client.me.velocity;
      let want: number | null = null;
      // Winding up, or a shot just let go: squared to the net.
      if (s.puck && (s.wind > 0 || c.isDown('Space') || c.button(0))) {
        const g = goal((s.side >= 0 ? 1 : -1) as Side);
        want = Math.atan2(-(g.x - p.x), -(g.z - p.z));
      } else if (Math.hypot(v.x, v.z) > 0.8 && s.stun <= 0) want = Math.atan2(-v.x, -v.z);
      let dy = 0;
      if (want !== null) {
        let d = want - c.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        dy = d * Math.min(1, dt * 14);
      }
      c.turn(-c.pitch, dy);
    },
  };
}

const centre = { x: 0, y: ICE, z: 0 };
