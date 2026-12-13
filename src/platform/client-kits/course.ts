import type { Client, ClientKit } from '@platform/client';
import type { ClientLoop } from '@platform';
import { sculptures } from './sculptures';
import { landscapeAir } from './landscape';
import { courseScenery, landscapeScenery, type CoursePlan, type CourseProp, type LandscapePlan } from '@platform/art';

export function landscapeView(plan: LandscapePlan): ClientKit {
  const art = sceneryView('world', landscapeScenery(plan));
  const air = landscapeAir(plan);
  return {
    name: 'world.view',
    setup(client) {
      art.setup?.(client);
      air.setup?.(client);
    },
    frame(client, dt) {
      air.frame?.(client, dt);
    },
    late: art.late,
    dispose() {
      air.dispose?.();
      art.dispose?.();
    },
  };
}

/** Render a list of reusable, non-colliding models. Keep the box compiler off the input
 * thread and the number of live meshes proportional to the visible section of the route. */
export function courseView(plan: CoursePlan, props = courseScenery(plan)): ClientKit {
  return sceneryView('course', props, plan.kind);
}
function sceneryView(name: string, props: CourseProp[], kind?: CoursePlan['kind']): ClientKit {
  const art = sculptures(
    name,
    props.map((prop) => ({ ...prop, range: 90 })),
  );
  let drift = 0,
    phase = 0;
  return {
    ...art,
    frame(client) {
      const eye = client.camera.position,
        t = client.time;
      if (t < drift || (kind !== 'hunt' && kind !== 'jumps')) return;
      const garden = kind === 'hunt';
      drift = t + 0.19;
      phase += 2.4;
      const at = { x: eye.x + Math.sin(phase) * 6, y: garden ? 74 : 68, z: eye.z + Math.cos(phase) * 6 };
      client.fx.particles(at, garden ? [1, 0.26, 0.27] : [0.3, 0.86, 1], {
        count: 4,
        spread: 5,
        speed: 0.32,
        size: garden ? 0.075 : 0.045,
        gravity: 0,
        life: 4.2,
        velocity: { x: 0.32, y: garden ? -1.04 : 1.13, z: 0.14 },
        up: 0,
        glow: garden ? 0.14 : 1,
        collide: false,
      });
    },
  };
}

/** Follow the interpolated chassis rather than the server tick. Send a prop id to
 * the pilot on this channel and null on release. Any remote-controlled prop works. */
export function roverView(channel = 'course.remote', driveKey: 'KeyE' | 'KeyF' = 'KeyE'): ClientKit {
  let id: number | null = null,
    yaw = 0,
    speed = 0,
    lastX = 0,
    lastZ = 0,
    active = false;
  let hum: ClientLoop | undefined;
  const rear = { x: 0, y: 0, z: 1 },
    position = { x: 0, y: 0, z: 0 },
    target = { ...position };
  function release(client: Client) {
    if (!active) return;
    active = false;
    client.camera.release(0.32);
    client.input.touchLabels({ KeyR: null });
    hum?.stop();
    hum = undefined;
  }
  return {
    name: 'rover.view',
    setup(client) {
      client.input.touchLabels({ KeyR: null });
      client.on(channel, (data) => {
        const next = typeof data === 'number' ? data : null;
        if (id !== next) release(client);
        id = next;
      });
    },
    frame(client, dt) {
      if (id === null || !client.running || client.replay.playing) return release(client);
      const center = client.scene.propPoint(id),
        tail = client.scene.propPoint(id, rear);
      if (!center || !tail) return release(client);
      const desired = Math.atan2(tail.x - center.x, tail.z - center.z);
      const jump = Math.hypot(center.x - lastX, center.z - lastZ);
      if (!active) {
        active = true;
        client.input.touchLabels({ [driveKey]: 'Exit', KeyR: 'Reset', jump: null, crouch: null });
        hum = client.audio.loop('engine', { volume: 0 });
        yaw = desired;
        speed = 0;
      } else if (jump > 2 || dt > 0.3) {
        yaw = desired;
        speed = 0;
      } else {
        const turn = desired - yaw;
        yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-13 * dt));
        speed += (Math.min(1, jump / Math.max(0.003, dt) / 4.5) - speed) * (1 - Math.exp(-6 * dt));
      }
      hum?.set({ pitch: 0.62 + speed * 0.67, volume: 0.052 + speed * 0.083 });
      lastX = center.x;
      lastZ = center.z;
      const x = Math.sin(yaw),
        z = Math.cos(yaw);
      position.x = center.x + x * 5.5;
      position.y = center.y + 3.6;
      position.z = center.z + z * 5.5;
      target.x = center.x - x * 2;
      target.y = center.y + 0.32;
      target.z = center.z - z * 2;
      client.camera.take({ position, target, fov: 60 + speed * 4 });
    },
    dispose() {
      hum?.stop();
    },
  };
}
