import type { Client, ClientKit } from '@platform/client';
import { Vec3 } from '@platform/client/math';
import { COURSE, deckHeight, liftHeight, type Course, type Flight } from '../flight';
import { ISLES, MOORING } from '../world';

const face =
  '<svg aria-hidden="true" viewBox="0 0 56 56"><circle cx="28" cy="28" r="24" fill="#092135" stroke="#e7ac51" stroke-width="2"/><circle cx="28" cy="28" r="19" fill="none" stroke="#edc47a" stroke-width="3" stroke-dasharray="1 6.46"/><path d="M28 1v9m0 36v9M1 28h9m36 0h9" stroke="#ffe29b" stroke-width="3"/><g class="sk-bearing"><path fill="#fbb44a" d="M28 11 19 36l9-4 9 4Z"/><path fill="#ffe9a6" d="M28 11 19 36l9-4Z"/><path fill="#42cfc9" d="M21 39l7-3 7 3-7 6Z"/></g></svg>';
const set = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

function seaChart(client: Client, state: () => Flight | undefined) {
  client.hud.radarBackground((ctx, center, heading, k, radius) => {
    ctx.fillStyle = '#102d43';
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    ctx.rotate(heading);
    const current = state();
    for (let i = 0; i < ISLES.length; i++) {
      const { at, radius } = ISLES[i];
      const x = (at.x - center.x) * k,
        z = (at.z - center.z) * k;
      ctx.beginPath();
      ctx.arc(x, z, radius * k + 3, 0, Math.PI * 2);
      ctx.fillStyle = current?.beacons[i] ? '#169082' : '#b56b32';
      ctx.fill();
      ctx.strokeStyle = '#ffdb95';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });
}

/** One destination at a time. Keep the full set of islands on the chart. */
export function chart(state: () => Flight | undefined): ClientKit {
  let course: Course | undefined, root: HTMLElement, hint: HTMLElement;
  let title: Element, clock: Element, detail: Element, count: Element, pins: Element[], compass: SVGElement;
  let elapsed = 0,
    controls = '',
    marker = '',
    buttons = '';
  const ship = new Vec3(),
    bow = new Vec3(),
    forward = { x: 0, y: 0, z: -1 };
  return {
    name: COURSE,
    setup(client) {
      course = undefined;
      buttons = controls = marker = '';
      elapsed = 0;
      client.on(COURSE, (data) => {
        course = data as Course;
        elapsed = 0;
      });
      const layer = client.hud.layer(COURSE);
      root = document.createElement('div');
      root.className = 'sk-chart';
      root.innerHTML = `${face}<div><div class="sk-row"><span>Beacons</span><b></b><div class="sk-pins">${ISLES.map(() => '<i></i>').join('')}</div><time></time></div><strong></strong><div class="sk-detail"></div></div>`;
      title = root.querySelector('strong')!;
      clock = root.querySelector('time')!;
      compass = root.querySelector('.sk-bearing')!;
      pins = Array.from(root.querySelectorAll('i'));
      count = root.querySelector('b')!;
      detail = root.querySelector('.sk-detail')!;
      hint = document.createElement('div');
      hint.className = 'sk-commands';
      hint.setAttribute('aria-live', 'polite');
      root.hidden = hint.hidden = true;
      layer.append(root, hint);
      seaChart(client, state);
    },
    controls(client, controls) {
      if (controls.pressed('KeyV') && client.me.id && state()?.pilot === client.me.id) {
        client.camera.toggleOrbit();
        controls.consume('KeyV');
      }
    },
    frame(client) {
      // Keep the wheel, both rims and their hands together on a narrow phone.
      // A wider vertical field also keeps the balloon in view from outside.
      const atHelm = client.me.id && state()?.pilot === client.me.id;
      client.camera.zoom = atHelm ? Math.max(0.74, Math.min(1, client.view.camera.aspect / 0.64)) : 1;
    },
    late(client, dt) {
      elapsed -= dt;
      if (elapsed > 0) return;
      elapsed = 0.075;
      const flight = state();
      if (!flight || !course || !client.running || client.replay.playing) {
        root.hidden = hint.hidden = true;
        if (marker) client.hud.marker('sk-course', null);
        marker = '';
        return;
      }
      const { where, lift, island, speed, seconds } = course;
      const { device } = client.input;
      const touch = device === 'touch',
        pad = device === 'pad';
      const steering = flight.pilot !== null && flight.pilot === client.me.id;
      const complete = flight.beacons.every(Boolean);
      const deck = where === 'aboard' || steering;
      const pier = where === 'pier',
        home = pier && !lift;
      const canSteer = deck && !flight.pilot && !complete;
      const lit = flight.beacons[island];
      const ashore = where === 'ashore';
      const isle = ISLES[island];
      const call = lift === 'return' && (!ashore || lit);
      const target = home ? MOORING : call ? client.me.position : isle?.at;
      const me = client.me;
      const from = steering && client.scene.propPoint(flight.ship, undefined, ship) ? ship : me.position;
      const nose = steering && client.scene.propPoint(flight.ship, forward, bow);
      const dx = target ? target.x - from.x : 0,
        dz = target ? target.z - from.z : 0;
      const distance = Math.round(Math.hypot(dx, dz));
      const fx = nose ? bow.x - from.x : -Math.sin(me.look.yaw),
        fz = nose ? bow.z - from.z : -Math.cos(me.look.yaw);
      const angle = distance ? Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz) : 0;
      const delta = isle ? deckHeight(island) - from.y : 0;
      const height =
        delta > liftHeight ? 'Climb ' + Math.ceil(delta) + ' m' : delta < -liftHeight ? 'Descend ' + Math.ceil(-delta) + ' m' : 'Level';
      root.hidden = false;
      compass.style.transform = 'rotate(' + Math.round((angle * 180) / Math.PI) + 'deg)';
      pins.forEach((pin, i) => pin.classList.toggle('lit', flight.beacons[i]));
      set(count, flight.beacons.filter(Boolean).length + '/' + ISLES.length);
      set(clock, Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
      let name = isle?.name ?? 'Skyship',
        guidance = 'Light the five beacons';
      const keys: [string, string][] = [];
      const helmKey = pad ? 'X' : 'E',
        liftKey = pad ? 'Y' : 'F';
      if (complete) {
        name = 'Voyage complete';
        guidance = 'All five beacons are lit';
      } else if (home) {
        name = 'Board the airship';
        guidance = 'Follow the pier to the deck';
        if (!touch) keys.push([pad ? 'L' : 'W', 'Walk aboard']);
      } else if (call) {
        name = ashore ? isle.name + ' lit' : 'Ship departed';
        guidance = 'Call the wind lift';
        keys.push([liftKey, 'Return aboard']);
      } else if (ashore) {
        guidance = 'Jump onto the compass tile';
        keys.push([pad ? 'A' : 'Space', 'Jump'], [liftKey, 'Return aboard']);
      } else if (deck) {
        name += ' · ' + distance + ' m';
        if (lift === 'land') {
          guidance = 'Wind lift in range';
          keys.push([liftKey, 'Go ashore']);
        } else if (steering) {
          guidance = height + '  ·  ' + Math.round(from.y) + ' m alt  ·  ' + speed + ' m/s';
          if (!touch) keys.push([pad ? 'L' : 'W S', 'Speed'], [pad ? 'L' : 'A D', 'Turn'], [pad ? 'A B' : 'Space Shift', 'Height']);
        } else guidance = flight.pilot ? 'Crew · Approach the island' : 'Take the helm to set sail';
        if (steering) keys.push([pad ? 'RB' : 'V', 'View'], [helmKey, 'Let go']);
        else if (canSteer) keys.push([helmKey, 'Take helm']);
      } else {
        name = 'Skyship';
        guidance = 'Safety line attached';
      }
      set(title, name);
      set(detail, guidance);
      const key = keys.join() + '/' + device;
      if (controls !== key) {
        controls = key;
        hint.replaceChildren();
        for (const [binding, text] of keys) {
          const action = document.createElement('span');
          for (const letter of binding.split(' ')) {
            const cap = document.createElement('kbd');
            cap.textContent = letter;
            action.append(cap);
          }
          action.append(text);
          hint.append(action);
        }
      }
      hint.hidden = touch || !keys.length;
      const mode = steering + '-' + canSteer + '-' + lift + '-' + complete;
      if (mode !== buttons) {
        buttons = mode;
        client.input.touchLabels({
          KeyE: steering ? 'Let go' : canSteer ? 'Helm' : null,
          KeyF: !lift || complete ? null : lift === 'land' ? 'Land' : 'Return',
          KeyV: steering ? 'View' : null,
          jump: steering ? 'Climb' : 'Jump',
          crouch: steering ? 'Sink' : null,
        });
      }
      const mark = !complete && deck && isle ? String(island) : '';
      if (marker !== mark) {
        marker = mark;
        client.hud.marker('sk-course', mark ? { x: isle.at.x + 0.5, y: isle.at.y + 13, z: isle.at.z + 0.5 } : null, {
          shape: 'diamond',
          color: '#ffe598',
          edge: true,
          size: 15,
          label: isle?.name,
          inset: { top: 55, bottom: 78, sides: 30 },
        });
      }
    },
    dispose() {
      root?.remove();
      hint?.remove();
    },
  };
}
