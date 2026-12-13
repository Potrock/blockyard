import type { ClientKit } from '@platform/client';
import { matchCamera } from '@platform/client/kits';
import { CAMERA, FLOOR, HALF_LENGTH, HALF_WIDTH, rim, type Side } from '../court';
import type { JamState } from '../moves';
import type { JamView } from './state';

/**
 * The broadcast camera: up in the stands on the near sideline, panning with the ball along the
 * court (easing, a little behind it), punching in a touch on a slam. It's this screen's own (the
 * server knows nothing of it), and it watches from the home page too, so the game on show is the
 * game as it's played.
 *
 * And which way our own baller faces: where they run, squared up to the rim to shoot or dunk (the
 * view's turn is their figure's facing; the camera above is the screen's).
 */
export function cameraKit(view: JamView): ClientKit {
  const follow = matchCamera(
    { camera: CAMERA, floor: FLOOR, halfLength: HALF_LENGTH, halfWidth: HALF_WIDTH },
    { Space: null, ShiftLeft: null, KeyE: null, KeyV: 'View' },
  );
  return {
    name: 'jam.camera',
    frame(client, dt) {
      // In development, a camera of one's own for shooting art (`__jamCam = { position, target, fov }`).
      const art = import.meta.env.DEV ? (globalThis as unknown as { __jamCam?: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; fov?: number } }).__jamCam : undefined;
      if (art) return client.camera.take(art);
      const me = client.me;
      const local = me.id && !me.flying && !me.dead && view.ballers.has(me.id) ? me.position : null;
      const scored = view.moments.some((m) => m.k === 'slam');
      follow.frame(client, dt, view.focus ?? view.flight ?? centre, local, scored, view.holder);
    },
    controls(client, c, dt) {
      follow.controls(client, c, !!client.me.id && view.ballers.has(client.me.id));
      const s = client.me.abilities?.jam as unknown as JamState | undefined;
      if (!s || !c.active) return;
      const p = client.me.position;
      const v = client.me.velocity;
      let want: number | null = null;
      // Shooting, dunking, hanging on the rim: facing the basket.
      if (s.air === 1 || s.air === 3 || s.air === 4 || (s.ball && (c.isDown('Space') || c.button(0)))) {
        const r = rim((s.side >= 0 ? 1 : -1) as Side);
        want = Math.atan2(-(r.x - p.x), -(r.z - p.z));
      } else if (Math.hypot(v.x, v.z) > 0.8 && s.stun <= 0) want = Math.atan2(-v.x, -v.z);
      let dy = 0;
      if (want !== null) {
        let d = want - c.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        dy = d * Math.min(1, dt * 16);
      }
      c.turn(-c.pitch, dy);
    },
  };
}

const centre = { x: 0, y: FLOOR, z: 0 };
