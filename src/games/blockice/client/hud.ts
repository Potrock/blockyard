import type { Client, ClientKit, ClientLoop } from '@platform/client';
import type { SkateState } from '../moves';
import type { IceView } from './state';
import { hud as displays } from '@platform/client/kits';

/** Match commentary, crowd response and the local player's shot timing. */
export function hudKit(view: IceView): ClientKit {
  let calls: ReturnType<typeof displays.announcer> | undefined;
  let crowd: ClientLoop | null = null;
  let roar = 0;
  let hud: Client['hud'] | null = null;
  return {
    name: 'ice.hud',
    setup(client) {
      calls = displays.announcer(client.hud, 'ice.calls');
      hud = client.hud;
    },
    frame(client, dt) {
      calls?.update(dt);
      if (!crowd) crowd = client.audio.loop('ice_crowd', { volume: 0.25 });
      for (const c of view.calls) {
        calls?.show(c.text, c.sub, c.color ?? '#3fa9f5');
        if (c.roar) {
          roar = Math.max(roar, c.roar);
          client.audio.play('ice_cheer', { volume: 0.3 + c.roar * 0.6 });
        }
      }
      for (const m of view.moments) {
        if (m.k === 'goal') {
          roar = 1;
          client.audio.play('ice_horn', { volume: 1 });
          client.audio.play('ice_organ_goal', { volume: 0.55 });
        } else if (m.k === 'horn') client.audio.play('ice_buzzer', { volume: m.what === 'game' ? 1 : 0.8 });
        else if (m.k === 'shot') client.audio.play(m.slap ? 'ice_slap' : 'ice_wrist');
        else if (m.k === 'save') client.audio.play(m.kind === 2 ? 'ice_glove' : 'ice_pad', { at: { x: m.at[0], y: m.at[1], z: m.at[2] } });
        else if (m.k === 'hit') {
          client.audio.play(m.boards ? 'ice_crunch' : 'ice_hit', { at: { x: m.at[0], y: m.at[1], z: m.at[2] } });
          if (m.boards) {
            client.audio.play('ice_glass', { at: { x: m.at[0], y: m.at[1], z: m.at[2] }, volume: 1 });
            roar = Math.max(roar, 0.7);
          }
        } else if (m.k === 'poke' || m.k === 'block') client.audio.play('ice_poke');
        else if (m.k === 'fire' && m.on) client.audio.play('ice_flame', { volume: 1 });
        else if (m.k === 'drop') client.audio.play('ice_whistle');
      }
      roar = Math.max(0, roar - dt * 0.3);
      crowd.set({ volume: 0.22 + roar * 0.5, pitch: 1 + roar * 0.12 });
      markers(client);
    },
    dispose() {
      crowd?.stop();
      calls?.dispose();
      hud?.marker('ice.me', null);
    },
  };
}

/** Over our own head: who we are, and a shot winding up. */
function markers(client: Client) {
  const s = client.me.abilities?.skate as unknown as SkateState | undefined;
  const p = client.me.position;
  if (!s || !client.me.id || client.me.dead || client.me.flying) {
    client.hud.marker('ice.me', null);
    return;
  }
  const bar = s.wind > 0 ? s.wind : undefined;
  const label = bar === undefined ? 'YOU' : bar >= 0.98 ? 'CANNON!' : bar >= 0.55 ? 'SLAP SHOT' : 'WRIST SHOT';
  const color = s.wind >= 0.55 || s.fire ? '#ff924a' : '#ffda45';
  client.hud.marker(
    'ice.me',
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
