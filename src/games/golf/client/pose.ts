import type { figures } from '@platform/client/kits';
import { Euler, Quat, Vec3 } from '@platform/client/math';
import { dirOf, yawOf } from '../scale';
import type { GolfState } from './state';

/** The right hand is below the left. The hands follow a smaller arc than
 * the head of the club, with a shoulder turn into the follow-through. */
export function swingPose(st: GolfState): NonNullable<figures.HumanoidOptions['action']> {
  const q = new Quat(), e = new Euler();
  const left = new Vec3(), right = new Vec3();
  return (client, fig) => {
    const id = fig.player;
    if (!id || !fig.held || fig.state.rider) return;
    const own = id === client.me.id;
    const ball = st.balls.get(id);
    const shot = st.flights.get(id);
    const origin = own && st.address ? st.address.ball : ball?.addressing ? ball.at : null;
    const track = shot && shot.t < 0.78 ? shot.msg.path : null;
    if (!origin && !track) return;
    const at = origin ?? { x: track![0], y: track![1], z: track![2] };
    const yaw = own ? client.me.look.yaw : track ?
      yawOf(track[3] - track[0], track[5] - track[2]) : yawOf(fig.root.position.z - at.z, at.x - fig.root.position.x);
    const d = dirOf(yaw);
    const putt = fig.held.item === 'putter';
    const motion = own ? st.stroke : shot ? Math.min(1, shot.t * 4) : 0;
    const a = Math.min(1, Math.abs(motion));
    const swing = motion * (putt ? 0.36 : 2.18);
    const radius = putt ? 0.78 : 0.92;
    fig.root.position.set(at.x + d.z * radius, at.y, at.z - d.x * radius);
    fig.root.rotation.set(0, yaw + Math.PI * 0.5, 0);
    q.setFromEuler(e.set(putt ? 1.15 : 1.05, swing * 0.4, swing, 'ZXY'));
    right.set(-0.087 + Math.sin(swing * 0.85) * 0.39,
      0.815 + (1 - Math.cos(swing)) * 0.366, 0.386 - 0.13 * a);
    left.set(0, 0, -0.14).applyQuaternion(q).add(right);
    return { left, right, crouch: 0.25, bend: 0.23 - a * 0.12, twist: swing * 0.44,
      item: { rotation: q, scale: putt ? 0.88 : 0.95 }, headPitch: 0.56 - (motion > 0 ? 0.39 * a : 0),
      headYaw: Math.max(0, motion) * 0.68, stance: 0.196 };
  };
}
