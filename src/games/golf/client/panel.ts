import links from './links.css?raw';
import type { ClientKit } from '@platform/client';
import { course, SURF_NAMES } from '../course';
import { mph } from '../course/wind';
import { CLUBS } from '../clubs';
import { interaction } from '../protocol';
import { Yardage } from './yardage';
import { yards, yawOf } from '../scale';
import type { GolfState } from './state';

/**
 * The golfer's own panel, top left: the hole (its number, name, par and length), the stroke and
 * how the round stands against par, the wind (an arrow turned to where you look), and how far the
 * pin is from you. Along the bottom, what E would do here. Holding Tab, the card for the round.
 */
export function panelKit(st: GolfState): ClientKit {
  let el: HTMLElement;
  let hint: HTMLElement;
  let card: HTMLElement;
  let unstyle: (() => void) | null = null;
  let cardKey = '';
  let yardage: Yardage;
  let lastHint = '';
  let lastLook = NaN;
  let lastStatus = '';
  let controls = '';
  const nodes = new Map<string, HTMLElement>();
  const q = (s: string) => {
    if (!nodes.has(s)) nodes.set(s, el.querySelector(s) as HTMLElement);
    return nodes.get(s)!;
  };
  const label = (s: string, text: string) => {
    const node = q(s);
    if (node.textContent !== text) node.textContent = text;
  };

  return {
    name: 'golf.panel',
    setup(client) {
      nodes.clear();
      cardKey = lastHint = lastStatus = controls = '';
      lastLook = NaN;
      unstyle = client.hud.style(CSS);
      const layer = client.hud.layer('golf.panel', 'panels');
      el = document.createElement('div');
      el.className = 'gp';
      el.innerHTML = `
        <div class="gp-hole"><span class="gp-num"></span>
          <div><div class="gp-name"></div><div class="gp-par"></div></div></div>
        <div class="gp-row"><span class="gp-stroke"></span><span class="gp-score"></span></div>
        <div class="gp-row"><span class="gp-wind"><i class="gp-arrow">↑</i><b class="gp-mph"></b></span><span class="gp-pin"></span></div>
        <canvas class="gp-plan" hidden aria-label="Hole map with ball and landing point"></canvas>`;
      yardage = new Yardage(q('.gp-plan') as HTMLCanvasElement);
      hint = document.createElement('div');
      hint.className = 'gp-hint';
      card = document.createElement('div');
      card.className = 'gp-card';
      layer.append(el, hint, card);
    },
    frame(client) {
      const r = st.round;
      el.classList.toggle('on', !!r);
      if (!r) {
        hint.classList.remove('on');
        card.classList.remove('on');
        return;
      }
      el.classList.toggle('driving', r.mode === 'drive');
      el.classList.toggle('intro', st.flyover);
      el.classList.toggle('flying', st.flyover || r.mode === 'flight');
      yardage.frame(st, client.me.position);
      const hi = Math.min(r.hole, 17);
      const h = course.holes[hi];
      const pin = h.green.pin;
      const status = `${hi}/${r.mode}/${r.strokes}/${r.total}/${r.toPar}`;
      if (status !== lastStatus) {
        lastStatus = status;
        label('.gp-num', r.mode === 'done' ? 'F' : String(hi + 1).padStart(2, '0'));
        label('.gp-name', r.mode === 'done' ? 'Round complete' : h.name);
        label('.gp-par', `Par ${h.par}   ·   ${h.yards} yds`);
        label('.gp-stroke', r.mode === 'done' ? `${r.total} strokes` : r.mode === 'holed' ? `Holed in ${r.card[hi] ?? r.strokes}` : `Stroke ${r.strokes + 1}`);
        label('.gp-score', r.toPar === 0 ? 'Even' : r.toPar > 0 ? `+${r.toPar}` : `${r.toPar}`);
        q('.gp-score').className = `gp-score ${r.toPar < 0 ? 'under' : r.toPar > 0 ? 'over' : ''}`;
      }
      // The wind, turned to where you're looking (up: at your back).
      const look = client.me.look.yaw;
      const wy = yawOf(r.wind.x, r.wind.z);
      const bearing = Math.round((look - wy) * 180 / Math.PI);
      if (bearing !== lastLook) {
        q('.gp-arrow').style.transform = `rotate(${bearing}deg)`;
        lastLook = bearing;
      }
      label('.gp-mph', `${mph(r.wind)} mph`);
      const me = client.me.position;
      label('.gp-pin', r.mode === 'done' ? '' : `Pin  ${Math.round(yards(Math.hypot(pin.x - me.x, pin.z - me.z)))} yds`);

      // What E does here.
      let text = '';
      const b = r.ball;
      const c = r.cart;
      const touch = client.input.device === 'touch';
      const action = interaction(r.mode, me, b, c);
      const activity = `${r.mode}/${st.flyover}/${action}`;
      if (activity !== controls) {
        controls = activity;
        const walk = r.mode === 'walk';
        const drive = r.mode === 'drive';
        const aim = r.mode === 'address';
        client.input.touchLabels({
          LMB: aim ? 'Swing' : null,
          Space: st.flyover ? 'Skip' : aim ? 'Meter' : drive ? 'Brake' : walk ? '' : null,
          KeyE: st.flyover ? null : action, KeyF: !st.flyover && (drive || walk) ? 'Caddie' : null,
          KeyC: walk && !st.flyover && !action ? 'Call cart' : null,
        });
      }
      if (st.flyover) {
        text = touch ? 'Tap Skip to start' : '<b>Space</b> Skip flyover';
      } else if (r.mode === 'walk' && b) {
        const d = Math.hypot(me.x - b.x, me.z - b.z);
        if (action === 'Play') text = touch ? 'Tap Play to take a shot' : '<b>E</b> Take a shot';
        else if (action === 'Drive') text = touch ? 'Drive the cart or tap Caddie to go to your ball' : '<b>E</b> Drive cart <b>F</b> Go to ball';
        else text = `${Math.round(yards(d))} yds · ${SURF_NAMES[r.lie ?? 1]} ${touch ? '<b>Caddie</b> Go to ball' : '<b>C</b> Call cart <b>F</b> Go to ball'}`;
      } else if (r.mode === 'drive' && b) {
        const d = Math.hypot(me.x - b.x, me.z - b.z);
        text = action === 'Play' ? (touch ? 'Tap Play to step up to the ball' : '<b>E</b> Step up to ball') :
          `Ball ${Math.round(yards(d))} yds ${touch ? '· Steer with the stick' : '<b>WASD</b> Drive <b>Space</b> Brake <b>E</b> Get out'}`;
      }
      // Where your cart's parked, while you're on foot.
      const cartFar = c && r.mode === 'walk' ? Math.hypot(me.x - c.x, me.z - c.z) : 0;
      if (!st.flyover && c && r.mode === 'walk' && cartFar > 2.5 && cartFar < 90) client.hud.marker('golf:cart', { x: c.x, y: c.y + 2.6, z: c.z }, { shape: 'box', color: '#9be26b', size: 10, label: action === 'Drive' && !touch ? 'Cart · E' : 'Cart' });
      else client.hud.marker('golf:cart', null);
      if (lastHint !== text) {
        lastHint = text;
        hint.innerHTML = text;
        hint.classList.toggle('on', !!text);
      }

      // The card, while Tab is held.
      const show = client.input.isDown('Tab');
      card.classList.toggle('on', show);
      if (show) {
        const key = r.card.join(',') + r.hole;
        if (key !== cardKey) {
          cardKey = key;
          card.innerHTML = cardHtml(r.card, r.hole);
        }
      }
    },
    dispose() {
      unstyle?.();
    },
  };
}

function cardHtml(scores: (number | null)[], current: number): string {
  const nine = (from: number) => {
    const holes = course.holes.slice(from, from + 9);
    const par = holes.reduce((a, h) => a + h.par, 0);
    const done = scores.slice(from, from + 9);
    const sum = done.reduce<number>((a, s) => a + (s ?? 0), 0);
    const cell = (s: number | null, p: number, i: number) => {
      const cls = s === null ? (i === current ? 'now' : '') : s <= p - 2 ? 'eagle' : s === p - 1 ? 'birdie' : s === p ? 'par' : s === p + 1 ? 'bogey' : 'double';
      return `<td class="${cls}"><span>${s ?? ''}</span></td>`;
    };
    return `
      <tr class="n"><th>Hole</th>${holes.map((h) => `<td>${h.index + 1}</td>`).join('')}<th>${from ? 'In' : 'Out'}</th></tr>
      <tr class="p"><th>Par</th>${holes.map((h) => `<td>${h.par}</td>`).join('')}<th>${par}</th></tr>
      <tr class="s"><th>Score</th>${holes.map((h, i) => cell(done[i], h.par, from + i)).join('')}<th>${done.some((s) => s !== null) ? sum : ''}</th></tr>`;
  };
  return `<table>${nine(0)}${nine(9)}</table>`;
}

const CSS = links + CLUBS.map((c, i) =>
  `.hud .hotbar .slot:nth-child(${i + 1})::after { content: '${c.short}'; }`,
).join('\n') + `
.gp-card table { border-collapse: collapse; font: 600 13px/1 var(--sans); }
.gp-card th, .gp-card td { padding: 5px 6px; text-align: center; min-width: 24px; border-bottom: 1px solid #1d2a1f22; }
body.touch-mode :is(.gp, .gp-hint, .gp-card) { zoom: var(--hud-zoom, 1); }
body.touch-playing .gp { left: calc((env(safe-area-inset-left, 0px) + 62px * var(--touch-zoom, 1)) / var(--hud-zoom, 1)); }
body.touch-playing .gp-hint { bottom: calc(66px / var(--hud-zoom, 1)); }
.gp-card th { text-align: left; font-family: var(--pixel); letter-spacing: 0.06em; }
.gp-card tr.n td { color: #2f6b2a; font-weight: 700; }
.gp-card tr.p td { opacity: 0.7; }
.gp-card td span { display: inline-block; width: 20px; height: 20px; line-height: 20px; }
.gp-card td.birdie span { border: 2px solid #d8322c; border-radius: 50%; line-height: 16px; }
.gp-card td.eagle span { border: 2px solid #d8322c; border-radius: 50%; box-shadow: 0 0 0 2px #f6f1e2, 0 0 0 4px #d8322c; line-height: 16px; }
.gp-card td.bogey span { border: 2px solid #2d4f9e; line-height: 16px; }
.gp-card td.double span { border: 2px solid #2d4f9e; box-shadow: 0 0 0 2px #f6f1e2, 0 0 0 4px #2d4f9e; line-height: 16px; }
.gp-card td.now { background: #9be26b44; }
`;
