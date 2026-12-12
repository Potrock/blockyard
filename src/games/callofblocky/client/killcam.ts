import CSS from './killcam.css?raw';
import type { Client, ClientKit, IconRef } from '@platform/client';

/** What the server sends with the kill cam (`killcam.ts`, `KillcamData`). */
interface Data {
  killer: string;
  color: string;
  weapon: string | null;
  icon: IconRef | null;
  headshot: boolean;
  through: boolean;
}

/** Seconds into the kill cam before a click or Space skips it (the trigger still held from the fight doesn't). */
const ARM = 0.35;

const el = (cls: string, text?: string) => {
  const e = document.createElement('div');
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * The kill cam on screen (the server plays it: `killcam.ts`, `game.replay`): letterbox bars, a
 * KILLCAM stamp, who did it with what, the time left, and a way to skip it (click or Space; a
 * controller's trigger or A). The live HUD steps aside by itself while a replay plays, and the
 * first-person view shows the killer's hands and gun (the platform's kits, fed their state).
 */
export function killcam(): ClientKit {
  let unstyle: (() => void) | null = null;
  let root: HTMLElement;
  let card: HTMLElement;
  let fill: HTMLElement;
  let skip: HTMLElement;
  let on = false;
  /** The skip keys as they were last frame (a press, not a hold, skips). */
  let held = true;

  const show = (client: Client, d: Data | null) => {
    on = true;
    held = true;
    const who = el('cob-kc-who');
    if (d?.icon) {
      const img = client.hud.icon(d.icon);
      img.className = 'cob-kc-icon';
      who.append(img);
    }
    const name = el('cob-kc-name', d?.killer ?? 'Somebody');
    name.style.color = d?.color ?? '#ffcc00';
    who.append(name);
    const how = el('cob-kc-how', d?.weapon ?? '');
    if (d?.headshot) how.append(el('cob-kc-tag', 'HEADSHOT'));
    if (d?.through) how.append(el('cob-kc-tag', 'THROUGH THE WALL'));
    fill = el('cob-kc-fill');
    const time = el('cob-kc-time');
    time.append(fill);
    card.replaceChildren(el('cob-kc-by', 'KILLED BY'), who, how, time);
    skip.innerHTML = client.input.device === 'touch' ? 'TAP TO SKIP' : client.input.device === 'pad' ? 'SKIP <b>A</b>' : 'SKIP <b>CLICK</b> / <b>SPACE</b>';
    root.classList.add('on');
  };

  const hide = () => {
    on = false;
    root.classList.remove('on');
  };

  return {
    name: 'callofblocky.killcam',
    setup(client) {
      unstyle = client.hud.style(CSS);
      root = el('cob-kc');
      root.onpointerdown = (e) => {
        const r = client.replay;
        if (on && e.pointerType === 'touch' && r.time > ARM && r.skippable) r.skip();
      };
      const stamp = el('cob-kc-stamp');
      stamp.append(el('cob-kc-rec'), document.createTextNode('KILLCAM'));
      card = el('cob-kc-card');
      skip = el('cob-kc-skip');
      root.append(el('cob-kc-vignette'), el('cob-kc-bar top'), el('cob-kc-bar bottom'), stamp, card, skip);
      client.hud.layer('callofblocky.killcam').append(root);
    },
    frame(client) {
      for (const e of client.events) {
        if (e.t === 'replay.start' && e.label === 'killcam') show(client, e.data as Data | null);
        else if ((e.t === 'replay.end' && e.label === 'killcam') || e.t === 'reset') hide();
      }
      const r = client.replay;
      // (Whatever ended it: gone with it.)
      if (on && !r.playing) hide();
      if (!on) return;
      fill.style.width = `${Math.min(100, (r.time / Math.max(0.01, r.duration)) * 100).toFixed(1)}%`;
      // A fresh click or Space (a controller's trigger or A) skips it.
      const down = client.input.button(0) || client.input.isDown('Space');
      if (down && !held && r.time > ARM && r.skippable) r.skip();
      held = down;
    },
    dispose() {
      unstyle?.();
    },
  };
}
