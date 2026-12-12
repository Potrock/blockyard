import type { ClientKit } from '@platform/client';
import touch from './touch.css?raw';

const css = `
.cob-confirm, .cob-reload {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  font: 700 11px/1.3 var(--sans);
  letter-spacing: .06em;
  color: white;
  text-transform: uppercase;
  text-align: center;
  text-shadow: 0 1px 3px #031123;
}
.cob-confirm {
  bottom: max(103px, 19vh);
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 7px 12px;
  border-left: 3px solid var(--accent);
  border-radius: 3px;
  background: linear-gradient(90deg, #061428f0, #061428bf);
  animation: cob-confirm 1.8s ease-out both;
}
.cob-confirm b { color: var(--accent); font: 400 18px/1.2 var(--pixel); }
.cob-confirm span { font: 600 14px var(--sans); text-transform: none; letter-spacing: 0; }
@keyframes cob-confirm {
  0% { transform: translateY(7px); opacity: 0; }
  8%, 75% { transform: translateY(0); opacity: 1; }
  100% { transform: translateY(-4px); opacity: 0; }
}
.cob-reload {
  top: calc(50% + 36px);
  width: 84px;
  height: 5px;
  border-radius: 2px;
  padding: 1px;
  background: #041627c9;
}
.cob-reload i { display: block; width: 100%; height: 100%; background: white; transform-origin: left; }
.cob-confirm[hidden], .cob-reload[hidden] { display: none; }
@media (max-height: 540px) {
  .cob-confirm { bottom: 18vh; padding: 4px 8px; font-size: 9px; }
  .cob-confirm b, .cob-confirm span { font-size: 12px; }
}`;

/** Tactile feedback for a confirmed elimination and the local, predicted reload. */
export function combat(): ClientKit {
  let meter: HTMLElement;
  let fill: HTMLElement;
  let confirmation: HTMLElement;
  return {
    name: 'cob-combat',
    setup(client) {
      client.hud.style(css);
      client.hud.style(touch);
      const layer = client.hud.layer('cob-combat');
      meter = document.createElement('div');
      meter.className = 'cob-reload';
      meter.hidden = true;
      fill = document.createElement('i');
      meter.append(fill);
      confirmation = document.createElement('div');
      confirmation.className = 'cob-confirm';
      confirmation.hidden = true;
      layer.append(meter, confirmation);
      client.on('cob.elimination', (message) => {
        if (client.replay.playing) return;
        const { name, streak } = message as { name: string; streak: number };
        const victim = document.createElement('span');
        victim.textContent = name;
        const counter = document.createElement('b');
        confirmation.replaceChildren('Eliminated', victim);
        if (streak > 1) {
          counter.textContent = streak + ' streak';
          confirmation.append(counter);
        }
        confirmation.hidden = false;
        for (const animation of confirmation.getAnimations()) animation.currentTime = 0;
        if (client.input.device === 'pad') client.input.rumble(.28, .4, 90);
      });
      confirmation.onanimationend = () => { confirmation.hidden = true; };
    },
    frame(client) {
      const live = !client.me.dead && !client.replay.playing && !client.camera.taken;
      const part = client.me.held?.state.reload;
      if (live && typeof part === 'number' && part >= 0) {
        meter.hidden = false;
        fill.style.transform = 'scaleX(' + part + ')';
      } else if (!meter.hidden) meter.hidden = true;
      if (!confirmation.hidden && (!live || client.events.some((e) => e.t === 'reset'))) confirmation.hidden = true;
    },
  };
}
