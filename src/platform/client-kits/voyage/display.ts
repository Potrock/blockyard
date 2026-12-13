import type { Client, ClientInput } from '@platform/client';
import type { SeaChart, VoyageDisplay } from '@platform/art';
import { el } from '../hud/dom';
import { compass } from './chart';

const css = `
.sw-ui{--sw-ink:#11293b;--sw-gold:#ffce67;--sw-glass:linear-gradient(120deg,#102e42f2,#0c2338e8);
  --sw-soft:#cee7e7;--sw-edge:1px solid #fff1b93d;--sw-shadow:0 3px 12px #07182730;
  position:absolute;inset:0;isolation:isolate;color:#fff7e0;font:600 14px/1.3 var(--sans);text-shadow:none}
.gamehud:has(.sw-ui) .feed{top:132px}
.gamehud:has(~ .widget-screen) .sw-ui{visibility:hidden}
.sw-reel{width:110px;height:6px;overflow:hidden;background:#092739bd;border-radius:20px}
.sw-reel i{display:block;transform-origin:0 50%;width:100%;height:100%;background:#ffe896;transition:transform .1s linear}
.gamehud:has(.sw-ui) .achievement{left:auto;right:24px;top:82px;gap:10px;padding:10px 14px;max-width:286px;
  transform:translateX(20px);background:#0d273be8;border-color:#ffdd8d77;box-shadow:0 4px 16px #0c233848}
.gamehud:has(.sw-ui) .achievement.show{transform:translateX(0)}
.gamehud:has(.sw-ui) .achievement-icon{width:34px;height:34px;border-radius:9px}
.gamehud:has(.sw-ui) .achievement-icon svg{width:21px;height:21px}
.gamehud:has(.sw-ui) .achievement-kicker{font-size:9px;letter-spacing:.9px}
.gamehud:has(.sw-ui) .achievement-desc{font-size:12px}
.gamehud:has(.sw-ui) .marker-label{background:#0a2038cf;border-radius:12px;font:680 12px/1.3 var(--sans);padding:3px 8px;color:#ffecad;max-width:min(170px,34vw);overflow:hidden;text-overflow:ellipsis}
.sw-ui [hidden]{display:none!important}
.sw-state,.sw-pack,.sw-vitals,.sw-icons,.sw-help,.sw-action,.sw-task,.sw-ui .sw-stat{display:flex;align-items:center}
.sw-state{position:absolute;top:19px;left:20px}
.sw-map{display:block;height:95px;width:95px;position:relative;z-index:1;filter:drop-shadow(0 3px 6px #08182740)}
.sw-card{position:relative;min-width:164px;background:var(--sw-glass);border:var(--sw-edge);box-shadow:var(--sw-shadow);
  border-radius:0 14px 14px 0;margin-left:-36px;padding:9px 15px 9px 44px}
.sw-title{font:700 21px/1.09 var(--pixel);color:#fff3ca;letter-spacing:.25px;max-width:255px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-pack{gap:12px;margin:5px 0 1px;font-weight:750;font-size:13px;color:#fdf7e8;font-variant-numeric:tabular-nums}
.sw-ui .sw-stat{gap:5px}.sw-icon{width:17px;height:17px;display:block;flex:none}
.sw-vitals{margin-top:5px;gap:7px}
.sw-energy{height:6px;background:#061c2b;box-shadow:inset 0 2px #07172680;border-radius:5px;overflow:hidden;flex:1}
.sw-energy i{height:100%;display:block;border-radius:5px;background:linear-gradient(90deg,#66cda3,#bde475);transition:width .4s}
.sw-energy.low i{background:#ff7653}.sw-vitals b{font-size:10px;color:var(--sw-soft);font-variant-numeric:tabular-nums}
.sw-task{position:absolute;bottom:8%;left:50%;transform:translateX(-50%);gap:7px;flex-direction:column;
  width:max-content;max-width:78%;text-align:center;pointer-events:none}
.sw-action{padding:8px 19px 8px 9px;border-radius:32px;background:var(--sw-glass);box-shadow:0 3px 20px #06142352;
  border:1px solid #ffde927a;font:700 16px/1.2 var(--sans);gap:10px;color:#fff4d3}
.sw-ui kbd{display:grid;place-items:center;box-sizing:border-box;flex:none;min-width:32px;height:32px;padding:0 7px;
  background:#ffcd64;border-radius:50px;border-bottom:3px solid #d68c41;color:#102f3f;font:800 16px/1 var(--sans)}
.sw-task.sw-bite .sw-action{background:#ffe38f;color:#093049}.sw-task.sw-bite kbd{background:#f46637;color:#fff}
.sw-hint,.sw-velocity{color:#fff8e5;background:#0b263bd6;font-size:13px;line-height:1.3;font-weight:600;padding:6px 13px;border-radius:25px;
  box-shadow:0 3px 15px #06142329}
.sw-help{position:absolute;top:26px;right:24px;padding:7px 11px 7px 7px;border-radius:12px;gap:12px;
  border:var(--sw-edge);background:#0b263bd9;box-shadow:var(--sw-shadow);font-size:12px;font-weight:600}
.sw-help kbd{min-width:23px;height:22px;padding:0 5px;background:#ebfcff24;color:#f9f9f2;border-bottom:1px solid #e3ffff40;font-size:12px;border-radius:6px}
.sw-help span{display:inline-flex;align-items:center;gap:5px}
.sw-velocity{position:absolute;bottom:24px;left:26px;display:flex;gap:8px;align-items:center;font-variant-numeric:tabular-nums;color:var(--sw-gold)}
.sw-velocity b{color:#fff4d6}
.sw-ui.sw-touch .sw-state{top:calc(12px + env(safe-area-inset-top));left:calc(66px + env(safe-area-inset-left))}
.sw-touch .sw-task{bottom:32%;max-width:60%}.sw-touch .sw-velocity{display:none}
@media (max-width:800px),(max-height:490px) {
  .sw-map{height:74px;width:74px}.sw-card{margin-left:-34px;padding:6px 10px 6px 40px;min-width:120px}.sw-pack{font-size:12px;gap:7px;margin-top:3px}
  .sw-title{font-size:18px;max-width:165px}.sw-icon{width:15px;height:15px}.sw-state{top:12px;left:12px}
  .sw-help{font-size:11px;gap:7px;right:18px;top:18px}.sw-action{font-size:14px}.sw-hint{font-size:12px}
  .sw-touch .sw-task{bottom:8%;max-width:43%}.sw-ui.sw-touch .sw-help{display:none}
}
@media (max-width:880px),(max-height:510px) {
  .gamehud:has(.sw-ui) .achievement{top:74px;right:18px;max-width:251px}
  .gamehud:has(.sw-ui) .achievement-note{display:none}
  .gamehud:has(.sw-ui) .banner-title{font-size:42px}
  .gamehud:has(.sw-ui) .banner-sub{font-size:14px}
  .gamehud:has(.sw-ui) .banner{top:31%}
  .gamehud:has(.sw-ui) .feed{top:104px}
}
@media (max-width:600px) {
  .gamehud:has(.sw-ui) .achievement{top:12px;right:62px;max-width:calc(100vw - 133px);padding:5px 12px}
  .gamehud:has(.sw-ui) .achievement-icon{width:25px;height:25px}
  .gamehud:has(.sw-ui) .achievement-desc{display:none}
  .gamehud:has(.sw-ui) .feed{top:164px}
  .gamehud:has(.sw-ui) .banner{top:23%}
  .sw-help{display:none}.sw-state .sw-map{height:66px;width:66px}.sw-title{font-size:16px}
  .sw-ui.sw-touch .sw-state{top:calc(58px + env(safe-area-inset-top));left:16px}
  .sw-touch .sw-task{bottom:34%;max-width:80%}
}
`;

const icons = {
  star: '<path fill="#ffb74f" d="M10 0 14 6 20 10 14 14 10 20 6 14 0 10 6 6Z"/><path fill="#fff1a8" d="M10 0V10H0L6 6ZM20 10H10V20L14 14Z"/><path fill="#cc5738" d="M10 6 14 10 10 14 6 10Z"/>',
  coin: '<circle cx="10" cy="11" r="9" fill="#ea822f"/><circle cx="10" cy="9" r="8.5" fill="#ffdc77"/><circle cx="10" cy="9" r="6.1" fill="#f2a634"/><path fill="#fff2a5" d="M10 4 13 9 10 14 7 9Z"/>',
  fruit: '<path fill="#f9764d" d="M2 8 5 5 11 6 15 5 18 8V13L14 19H7L2 14Z"/><path fill="#9de686" d="M9 6V3L16 0V4L12 6Z"/><path fill="#ffd884" d="M5 8H8V11H5Z"/>',
  fish: '<path fill="#6fdaef" d="M0 10 5 5H11L15 9 20 5 19 10 20 15 15 11 11 15H5Z"/><path fill="#cef4ec" d="M1 11H13L11 15H5Z"/><circle cx="5.5" cy="9" r="1.5" fill="#172e3d"/>',
  ship: '<path fill="#ffd276" d="M10 0V13H1ZM12 4 19 13H12ZM0 15H20L16 19H4Z"/>',
};

function icon(kind: keyof typeof icons) {
  const e = el('span.sw-icon');
  // Fixed inline drawings only. Game names, players and dialogue use textContent.
  e.innerHTML = '<svg viewBox="0 0 20 20" width="100%" height="100%" aria-hidden="true">' + icons[kind] + '</svg>';
  return e;
}
function control(device: ClientInput['device'], key: string) {
  const keys: Record<string, string[]> = {
    use: ['E', 'X', 'Use'], chart: ['M', 'Y', 'Chart'], fish: ['F', 'LB', 'Fish'], eat: ['R', 'RB', 'Eat'],
    outfit: ['O', '↓', 'Style'], brake: ['Space', 'A', 'Jump'],
  };
  return keys[key]?.[device === 'pad' ? 1 : device === 'touch' ? 2 : 0] ?? '';
}

export function display(client: Client, plan: SeaChart) {
  const map = compass(plan);
  const removeStyle = client.hud.style(css);
  const text = (node: HTMLElement, str: string) => { if (node.textContent !== str) node.textContent = str; };
  const stats = [el('b'), el('b'), el('b'), el('b')];
  const icons = (['star', 'coin', 'fruit', 'fish'] as const).map((kind, i) => el('span.sw-stat', icon(kind), stats[i]));
  const title = el('.sw-title'), level = el('i'), number = el('b');
  const energy = el('.sw-energy', level);
  const bind = el('kbd'), label = el('span'), hint = el('.sw-hint');
  const tick = el('i'), reel = el('.sw-reel', tick);
  const action = el('.sw-action', bind, label), task = el('.sw-task', action, hint, reel);
  const help = el('.sw-help'), speed = el('b'), velocity = el('.sw-velocity', icon('ship'), speed);
  const card = el('.sw-card', title, el('.sw-pack', ...icons), el('.sw-vitals', energy, number));
  const root = el('.sw-ui', el('.sw-state', map.canvas, card), task, help, velocity);
  root.hidden = true;
  client.hud.layer('island-voyage').append(root);
  let last: VoyageDisplay | undefined, device = '', mode = '', marked = '';
  let chartAt = 0;

  function frame(data: VoyageDisplay | null) {
    if (root.hidden !== !data) root.hidden = !data;
    if (!data) {
      if (marked) client.hud.marker('swNext', null);
      marked = '';
      last = undefined;
      return;
    }
    const me = client.me, input = client.input.device;
    const pos = me.position;
    if (client.time >= chartAt) {
      map.draw(pos, data.sailing?.bearing ?? me.look.yaw, data);
      chartAt = client.time + 1 / 24;
    }
    if (last !== data || input !== device) {
      const ship = data.sailing;
      const where = plan.islands[ship ? data.goal : data.stop] ?? plan.islands[0];
      text(title, (ship ? 'To ' : '') + where.name);
      text(stats[0], data.lit + '/' + (plan.islands.length - 1));
      text(stats[1], String(data.coins));
      text(stats[2], String(data.provisions));
      text(stats[3], String(data.fish));
      text(number, data.energy + '%');
      if (last?.energy !== data.energy) {
        level.style.width = data.energy + '%';
        energy.classList.toggle('low', data.energy <= 24);
      }
      action.hidden = !data.action;
      const strike = data.bite !== null && data.bite >= 0;
      task.classList.toggle('sw-bite', strike);
      reel.hidden = !strike;
      if (strike) tick.style.transform = 'scaleX(' + Math.max(0, 1 - data.bite! / 1.75) + ')';
      text(bind, control(input, data.key));
      text(label, data.action);
      let advice = data.hint;
      if (!data.action && ship) advice = (input === 'mouse' ? 'WASD' : 'Left stick') + ' to steer   ·   ' + control(input, 'brake') + ' to brake';
      if (!data.action && data.current) advice = 'Whirlpool! Steer clear of the foam';
      hint.hidden = !advice;
      text(hint, advice);
      if (mode !== (ship ? 'sea' : 'land') || input !== device) {
        mode = ship ? 'sea' : 'land';
        device = input;
        root.classList.toggle('sw-touch', input === 'touch');
        help.replaceChildren(...[['chart', 'Chart'], ['fish', 'Fish'], ['eat', 'Eat'], ...(!ship ? [['outfit', 'Outfit']] : [])]
          .map(([key, name]) => el('span', el('kbd', control(input, key)), name)));
        velocity.hidden = !ship;
      }
      if (ship) text(speed, Math.abs(ship.speed).toFixed(1) + ' m/s');
      last = data;
    }
    const destination = data.target;
    if (destination && !data.action) {
      const d = Math.round(Math.hypot(pos.x - destination.x, pos.z - destination.z));
      const key = device + '/' + data.label + destination.x + '/' + destination.z + '/' + d;
      if (marked !== key) {
        marked = key;
        client.hud.marker('swNext', destination, {
          edge: true, shape: 'diamond', color: '#ffd272', size: 10,
          inset: { sides: 96, top: device === 'touch' ? 142 : 115, bottom: 96 },
          label: data.label + '   ' + d + ' m',
          offset: { x: 0, y: data.sailing ? 8 : 2.45, z: 0 },
        });
      }
    } else if (marked) {
      client.hud.marker('swNext', null);
      marked = '';
    }
  }
  return { frame, dispose() { removeStyle(); root.remove(); } };
}
