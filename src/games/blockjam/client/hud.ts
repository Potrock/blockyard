import type { Client, ClientKit, ClientLoop } from '@platform/client';
import { SHOT_APEX, type JamState } from '../moves';
import type { JamView } from './state';
import { hud as displays } from '@platform/client/kits';

/** Match commentary, crowd response and the local player's shot timing. */
export function hudKit(view: JamView): ClientKit {
  let calls: ReturnType<typeof displays.announcer> | undefined;
  let crowd: ClientLoop | null = null;
  let roar = 0;
  let hud: Client['hud'] | null = null;
  return {
    name: 'jam.hud',
    setup(client) {
      calls = displays.announcer(client.hud, 'jam.calls');
      hud = client.hud;
    },
    frame(client, dt) {
      calls?.update(dt);
      if (!crowd) crowd = client.audio.loop('jam_crowd', { volume: 0.25 });
      for (const c of view.calls) {
        calls?.show(c.text, c.sub, c.color ?? '#ff6b1a');
        if (c.roar) {
          roar = Math.max(roar, c.roar);
          client.audio.play('jam_cheer', { volume: 0.35 + c.roar * 0.6 });
        }
      }
      for (const m of view.moments) {
        if (m.k === 'buzzer') client.audio.play('jam_buzzer', { volume: m.what === 'shotclock' ? 0.6 : 1 });
        else if (m.k === 'score') {
          roar = Math.max(roar, m.pts === 3 ? 0.8 : 0.5);
          client.audio.play('jam_cheer', { volume: 0.4 + (m.pts === 3 ? 0.3 : 0) });
        } else if (m.k === 'steal') client.audio.play('jam_steal');
        else if (m.k === 'shove') client.audio.play('jam_shove');
        else if (m.k === 'fire' && m.on) client.audio.play('jam_flame', { volume: 1 });
        else if (m.k === 'tip') client.audio.play('jam_whistle');
      }
      roar = Math.max(0, roar - dt * 0.35);
      crowd.set({ volume: 0.22 + roar * 0.5, pitch: 1 + roar * 0.12 });
      markers(client);
    },
    dispose() {
      crowd?.stop();
      calls?.dispose();
      hud?.marker('jam.me', null);
    },
  };
}

/** Over our own head: who we are, and the jump shot's timing. */
function markers(client: Client) {
  const s = client.me.abilities?.jam as unknown as JamState | undefined;
  const p = client.me.position;
  if (!s || !client.me.id || client.me.dead || client.me.flying) {
    client.hud.marker('jam.me', null);
    return;
  }
  const bar = s.air === 1 && !s.released ? Math.min(1, s.t / SHOT_APEX) : undefined;
  const release = bar !== undefined && bar > 0.85;
  const label = bar === undefined ? 'YOU' : release ? 'RELEASE!' : 'SHOOT';
  const color = release ? '#54f08c' : s.fire ? '#ff924a' : '#ffda45';
  client.hud.marker(
    'jam.me',
    { x: p.x, y: p.y + 2.37, z: p.z },
    {
      badge: 'focus',
      shape: 'dot',
      color,
      label,
      bar,
      edge: true,
      inset: { sides: 48, top: 46, bottom: 32 },
    },
  );
}
