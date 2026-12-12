import type { Vec3 } from '@platform';
import type { Client, ClientKit } from '@platform/client';
import { postName } from '../briefing';
import { CLASSES, FIELD_SKILLS } from '../classes';
import { HEROES, usesSaber } from '../heroes/defs';
import { mapById, type MapSpec, type PostSpec } from '../map';
import { CONTEST_BP, MODES, RELAY_BP } from '../modes';
import { other, TEAMS, type Team } from '../teams';
import type { BattleState, PostState, RadarState, SkillEvent, SoldierState } from '../telemetry';
import { boundaries } from './boundary';
import { glyph } from './glyphs';
import { drawRadar } from './radar';
import css from './field.css?raw';

const teamColor = (id: Team | null) => (id === null ? '#edf6ff' : TEAMS[id].color);
const contested = (p: PostState) => p.count[0] > 0 && p.count[1] > 0;
const text = (el: HTMLElement, value: string) => {
  if (el.textContent !== value) el.textContent = value;
};
const side = (t: Team) => `<div class="bf-side team-${t}" style="--side:${TEAMS[t].color}">
  ${glyph(TEAMS[t].id)}<span>${TEAMS[t].short}</span><b></b><i></i></div>`;

function goal(map: MapSpec, field: BattleState, self: SoldierState, pos: Vec3): PostSpec | undefined {
  if (field.relay) return map.posts.find((p) => p.id === field.relay!.id);
  let best = Infinity,
    pick: PostSpec | undefined;
  for (const state of field.posts) {
    const post = map.posts.find((p) => p.id === state.id)!;
    if (post.locked || (state.owner === self.team && !state.count[other(self.team)])) continue;
    const distance = Math.hypot(post.at.x - pos.x, post.at.z - pos.z);
    const score = distance - (state.owner === self.team ? 12 : state.owner === null ? 8 : 0);
    if (score < best) {
      pick = post;
      best = score;
    }
  }
  return pick;
}

/** Use the real shoulder-camera basis so ADS, zoom and a wall behind the player all line up. */
function project(client: Client, point: Vec3, width: number, height: number) {
  const camera = client.camera;
  const eye = camera.position;
  const dx = point.x - eye.x,
    dy = point.y + 3.2 - eye.y,
    dz = point.z - eye.z;
  const dot = (v: Vec3) => (v.x - eye.x) * dx + (v.y - eye.y) * dy + (v.z - eye.z) * dz;
  const right = dot(camera.toWorld({ x: 1, y: 0, z: 0 }));
  const up = dot(camera.toWorld({ x: 0, y: 1, z: 0 }));
  const depth = dot(camera.toWorld({ x: 0, y: 0, z: -1 }));
  const scale = height / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(depth, 0.01));
  const limit = width * 0.44;
  const x = depth < 0 ? Math.sign(right || 1) * limit : Math.max(-limit, Math.min(limit, right * scale));
  const edge = Math.abs(x) >= limit;
  const y = edge ? 0 : Math.min(Math.abs(x) < 75 ? -65 : height * 0.2, Math.max(-height * 0.25, -up * scale - 38));
  return { x, y, edge };
}

function overlay() {
  const root = document.createElement('div');
  root.className = 'bf-field';
  root.hidden = true;
  root.innerHTML = `
    <div class="bf-resume" hidden>Click to take control</div>
    <div class="bf-strip">
      <div class="bf-ticker">${side(0)}<div class="bf-time"><b></b><span></span></div>${side(1)}</div>
      <div class="bf-flags"></div>
      <div class="bf-relay">${glyph('overload')} <span></span></div>
      <div class="bf-zone"><div><b></b><span></span></div><i></i></div>
    </div>
    <div class="bf-details" data-touch-key="KeyH">
      <div class="bf-rank"></div>
      <div class="bf-points">${glyph('points')}<b></b><span></span></div>
      <div class="bf-hint"><kbd class="keys-only">H</kbd><kbd class="pad-only">↓</kbd><span></span></div>
    </div>
    <div class="bf-radar" data-touch-key="KeyX">
      <canvas width="400" height="400"></canvas>
      <div class="bf-backup"><kbd class="keys-only">X</kbd><kbd class="pad-only">R3</kbd><span>Backup</span></div>
      <div class="bf-scanned">Detected</div>
    </div>
    <div class="bf-target"><span></span><div><b></b><small></small></div></div>
    <div class="bf-skill" data-touch-key="KeyQ">
      <div class="bf-skill-symbol"></div>
      <div class="bf-skill-name"><b></b><small></small></div>
      <kbd class="keys-only">Q</kbd><kbd class="pad-only">←</kbd>
    </div>`;

  const q = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const resume = q('.bf-resume');
  const radar = root.querySelector('canvas')!;
  const target = q('.bf-target'),
    letter = q('.bf-target span'),
    task = q('.bf-target b'),
    distance = q('.bf-target small');
  const flags = q('.bf-flags'),
    relay = q('.bf-relay'),
    zone = q('.bf-zone'),
    skill = q('.bf-skill');
  const backup = q('.bf-backup'),
    call = q('.bf-backup span');
  return { root, q, resume, radar, target, letter, task, distance, flags, relay, zone, skill, backup, call };
}

export function field(): ClientKit {
  const rings = boundaries();
  let unstyle: () => void;
  let resize: ResizeObserver;
  let map: MapSpec | undefined;
  let self: SoldierState | undefined;
  let battle: BattleState | undefined;
  let contacts: RadarState = { friends: [], enemies: [], heroes: [] };
  let dirty = false;
  let unlocked = 0;
  let width = 0,
    height = 0,
    interval = 0;
  let ui: ReturnType<typeof overlay>;
  let focus: PostSpec | undefined;
  let inZone = false;
  let lastRole = '';
  let touchRole = '';

  function update(b: BattleState, s: SoldierState, map: MapSpec) {
    const { root, q, flags, relay, zone, skill } = ui;
    const mode = MODES[b.mode];
    root.style.setProperty('--own', TEAMS[s.team].color);
    text(q('.bf-time b'), b.time);
    text(q('.bf-time span'), mode.name);
    for (const team of [0, 1] as const) {
      const bar = q('.bf-side.team-' + team);
      const fraction = b.tickets[team] / mode.tickets;
      bar.style.setProperty('--left', String(Math.min(1, fraction)));
      bar.classList.toggle('low', fraction <= 0.2);
      bar.classList.toggle('mine', team === s.team);
      text(bar.querySelector('b')!, String(b.tickets[team]));
    }
    flags.hidden = b.mode !== 'conquest';
    if (!flags.hidden) {
      if (flags.childElementCount !== b.posts.length) {
        flags.replaceChildren(
          ...b.posts.map((state) => {
            const flag = document.createElement('span');
            flag.textContent = state.id;
            return flag;
          }),
        );
      }
      b.posts.forEach((p, i) => {
        const flag = flags.children[i] as HTMLElement;
        flag.style.setProperty('--side', teamColor(p.owner));
        flag.style.setProperty('--progress', Math.abs(p.control) + '%');
        flag.style.setProperty('--lean', teamColor(p.control > 0 ? 0 : p.control < 0 ? 1 : null));
        flag.classList.toggle('locked', !!map.posts[i].locked);
        flag.classList.toggle('busy', contested(p) || p.moving !== null);
      });
    }
    relay.hidden = !b.relay;
    if (b.relay) {
      relay.classList.toggle('soon', b.relay.left <= 10);
      text(q('.bf-relay span'), 'Relay ' + b.relay.id + '   ·   ' + b.relay.left + 's   →   ' + b.relay.next);
    }
    const post = b.posts.find((p) => p.id === s.zone);
    inZone = !!post && (!!b.relay || post.owner !== s.team || post.moving !== null || contested(post));
    zone.hidden = !inZone;
    if (post && inZone) {
      const mine = post.count[s.team],
        theirs = post.count[other(s.team)];
      const held = post.control * (s.team === 0 ? 1 : -1);
      const action = contested(post) ? 'Contested' : b.relay ? 'Draining signal' : held < 0 ? 'Neutralizing' : 'Capturing';
      text(q('.bf-zone b'), action + '  ·  ' + post.id);
      const reward = contested(post) ? mine + ' v ' + theirs + '  ·  +' + CONTEST_BP + ' BP/s' : b.relay ? '+' + RELAY_BP + ' BP/s' : null;
      text(q('.bf-zone span'), reward ?? Math.round(held < 0 ? 100 + held : held) + '%');
      zone.classList.toggle('contested', contested(post));
      zone.style.setProperty('--fill', (held < 0 ? 100 + held : held) + '%');
    }
    q('.bf-scanned').hidden = !s.scanned;
    text(q('.bf-rank'), s.hero ? HEROES[s.hero].name : CLASSES[s.role].name);
    q('.bf-points').hidden = mode.heroes;
    text(q('.bf-points b'), s.points + ' BP');
    text(q('.bf-points span'), s.hero || s.ready ? '' : '/ ' + s.cost);
    text(q('.bf-hint span'), s.ready ? 'Hero ready' : 'Loadout');
    q('.bf-hint').classList.toggle('ready', s.ready);
    skill.hidden = !!s.hero;
    if (!s.hero) {
      const info = FIELD_SKILLS[s.role];
      if (lastRole !== s.role) {
        lastRole = s.role;
        skill.style.setProperty('--skill', info.color);
        q('.bf-skill-symbol').innerHTML = glyph(s.role);
        text(q('.bf-skill-name b'), info.name);
      }
      skill.classList.toggle('active', s.duration > 0);
      skill.classList.toggle('cool', !s.duration && s.cooldown > 0);
      text(q('.bf-skill-name small'), s.duration ? 'Active  ' + s.duration + 's' : s.cooldown ? s.cooldown + 's' : 'Ready');
      skill.style.setProperty('--fill', (1 - s.cooldown / info.cooldown) * 100 + '%');
    }
  }

  return {
    name: 'blockfront.field',
    setup(client) {
      ui = overlay();
      const { root } = ui;
      unstyle = client.hud.style(css);
      client.hud.layer('bf.field', 'panels').append(root);
      resize = new ResizeObserver(([entry]) => {
        width = entry.contentRect.width;
        height = entry.contentRect.height;
      });
      resize.observe(root);
      client.on('bf.field', (data) => {
        battle = data as BattleState;
        map = mapById(battle.map);
        dirty = true;
      });
      client.on('bf.self', (data) => {
        self = data as SoldierState;
        dirty = true;
      });
      client.on('bf.radar', (data) => {
        contacts = data as RadarState;
      });
      client.on('bf.skill', (data) => {
        const event = data as SkillEvent;
        const info = FIELD_SKILLS[event.cls];
        client.fx.shockwave({ ...event.at, y: event.at.y + 0.3 }, event.cls === 'heavy' ? 1.7 : 6, info.color);
        if (event.id === client.me.id) {
          client.audio.play('bf_' + event.cls);
          client.fx.flash(info.color, 0.1, 0.22);
        }
      });
    },
    controls(client, controls, dt) {
      // A timed respawn can close the menu after the gesture needed to recapture the mouse.
      // The platform will resume on the next click. Allow an ordinary capture to finish first.
      const waiting = !controls.active && !controls.dead && client.input.device === 'mouse' && !client.hud.paused && !document.pointerLockElement;
      unlocked = waiting ? unlocked + dt : 0;
      ui.resume.hidden = unlocked < 0.4;
    },
    late(client, dt) {
      const { root, radar, target, letter, task, distance } = ui;
      root.hidden = !battle || !self || !map || !client.running || client.replay.playing || client.me.dead;
      if (!battle || !self || !map || root.hidden) return;
      rings.update(client, map, battle, dt);
      if (dirty) {
        update(battle, self, map);
        const role = self.hero ?? self.role;
        if (role !== touchRole) {
          touchRole = role;
          if (self.hero) {
            const powers = HEROES[self.hero].powers;
            const labels: Record<string, string | null> = { KeyG: null, KeyR: 'Vent' };
            if (usesSaber(self.hero)) Object.assign(labels, { KeyR: null, RMB: 'Guard', LMB: 'Strike' });
            for (const p of powers) {
              // A held power needs a thumb button, even when its usual key is in the drawer.
              labels[p.key] = p.alternateHold ? null : p.short;
              if (p.alternateHold) labels[p.alternateHold] = p.short;
            }
            client.input.touchLabels(labels);
          } else {
            client.input.touchLabels({
              KeyQ: { trooper: 'Rally', heavy: 'Fortify', specialist: 'Scan' }[self.role],
              KeyR: 'Vent',
              KeyG: 'Throw',
              KeyE: null,
              KeyF: null,
            });
          }
        }
        dirty = false;
      }
      const me = client.me.position;
      interval -= dt;
      if (interval <= 0) {
        interval = 1 / 24;
        focus = goal(map, battle, self, me);
        drawRadar(client, radar, map, battle, contacts, focus?.id ?? '');
        const help = contacts.backup;
        ui.backup.classList.toggle('called', !!help);
        ui.backup.classList.toggle('cool', !help && self.backupCooldown > 0);
        if (!help) text(ui.call, self.backupCooldown ? 'Backup ' + self.backupCooldown + 's' : 'Backup');
        else if (help.caller === client.me.id) text(ui.call, help.responders.length ? help.responders.length + ' assisting' : 'Squad notified');
        else text(ui.call, 'Help · ' + Math.round(Math.hypot(help.at.x - me.x, help.at.z - me.z)) + ' m');
      }
      target.hidden = !focus || inZone || !width || !height;
      if (!focus || target.hidden) return;
      const post = battle.posts.find((p) => p.id === focus!.id);
      if (!post) return;
      const point = project(client, focus.at, width, height);
      target.style.transform = 'translate(' + Math.round(point.x) + 'px,' + Math.round(point.y) + 'px) translate(-50%,-50%)';
      target.classList.toggle('edge', point.edge);
      target.classList.toggle('left', point.x < 0);
      target.classList.toggle('flip', point.x > width / 2 - 225);
      target.classList.toggle('aim', client.input.button(2));
      target.style.setProperty('--side', battle.relay ? '#ffd267' : teamColor(post.owner));
      text(letter, focus.id);
      text(task, battle.relay ? 'Hold' : post.owner === self.team ? 'Defend' : 'Take');
      const metres = Math.round(Math.hypot(focus.at.x - me.x, focus.at.y - me.y, focus.at.z - me.z));
      text(distance, (point.edge ? '' : postName(focus.name) + ' · ') + metres + ' m');
    },
    dispose() {
      rings.dispose();
      resize.disconnect();
      unstyle();
      ui.root.remove();
    },
  };
}
