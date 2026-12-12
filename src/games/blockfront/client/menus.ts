import type { MenuEntry, MenuOptions } from '@platform';
import type { Client, ClientKit, MenuView } from '@platform/client';
import { postName, type DeployData } from '../briefing';
import { CLASSES, CLASS_IDS, FIELD_SKILLS, type ClassId } from '../classes';
import { HEROES, HERO_IDS, type HeroId } from '../heroes/defs';
import { MAPS, mapById, type MapSpec } from '../map';
import { MODES, type MatchPlan } from '../modes';
import { TEAMS } from '../teams';
import { portrait, resultsArt, scenes } from './art';
import { glyph } from './glyphs';
import css from './menus.css?raw';
import { terrain } from './terrain';

const weapon: Record<ClassId, string> = { trooper: 'Blaster rifle', heavy: 'Rotary repeater', specialist: 'Cycler rifle' };
const keys = (label: string) => '<kbd class="keys-only">' + label + '</kbd>';
const pad = (label: string) => '<kbd class="pad-only">' + label + '</kbd>';
const abilityKey = (key: string) => keys(key.slice(-1)) + pad(key === 'KeyQ' ? '←' : key === 'KeyE' ? '↑' : '→');
const brand = `<div class="bf-brand"><svg aria-hidden="true" viewBox="0 0 48 32" fill="currentColor"><path fill-rule="evenodd" d="M6 2h15l4 4-2 7-4 3 3 3-2 7-4 4H0z M11 8l-1 5h7l1-5z M9 19l-1 5h7l1-5z M29 2h19l-2 6H27zm-3 11h17l-2 6H31l-4 11h-7z"/></svg><b>Blockfront <em>II</em></b></div>`;
const section = (opts: Readonly<MenuOptions>, name: string) => opts.sections.find((s) => s.title === name)?.entries ?? [];
const item = (root: HTMLElement, selector: string) => root.querySelector<HTMLElement>(selector)!;
const button = (root: HTMLElement, key: string) => root.querySelector<HTMLButtonElement>('[data-pad-key="' + key + '"]')!;
function bind(b: HTMLButtonElement, entry: MenuEntry) {
  b.disabled = !!entry.disabled;
  // The platform starts controller navigation on the active menu entry.
  if (b.classList.contains('menu-entry')) b.classList.toggle('active', !!entry.active);
  if (entry.active !== undefined) b.setAttribute('aria-pressed', String(entry.active));
  b.onclick = () => entry.onSelect?.();
}

function scene(root: HTMLElement, map: MapSpec) {
  root.style.setProperty('--scene', 'url("' + scenes[map.id] + '")');
}

/** Only known, static local strings go into the templates. User names and menu values use textContent. */
function mapPlan(map: MapSpec) {
  const plan = terrain(map);
  return `<div class="bf-plan" style="aspect-ratio:${plan.width} / ${plan.height}">
    <canvas width="${plan.image.width}" height="${plan.image.height}"></canvas>
    ${map.posts.map((p) => `<button class="bf-pin" data-pad-key="at-${p.id}" title="${postName(p.name)}" style="left:${(100 * (p.at.x - plan.x)) / plan.width}%;top:${(100 * (p.at.z - plan.z)) / plan.height}%">${p.id}</button>`).join('')}
  </div>`;
}

function deployment(root: HTMLElement, d: DeployData, close: () => void) {
  const map = mapById(d.map)!;
  const mode = MODES[d.mode];
  const team = TEAMS[d.team];
  const heroes = HERO_IDS.filter((id) => HEROES[id].team === d.team);
  const modeLabel = glyph(mode.id) + ' ' + mode.name + ' <span>' + mode.side + 'v' + mode.side + '</span>';
  scene(root, map);
  root.style.setProperty('--team', team.color);
  root.innerHTML = `<main class="bf-shell bf-deploy ${mode.heroes ? 'bf-hero-game' : ''}">
    <header>${brand}<i></i>
      ${d.privateRoom ? `<button class="bf-mode-name" data-pad-key="room" title="Match settings">${modeLabel} ${keys('M')} ${glyph('settings')}</button>` : `<div class="bf-mode-name">${modeLabel}</div>`}
      <div class="bf-balance">${glyph(mode.heroes ? 'health' : 'points')}<strong></strong><span>${mode.heroes ? 'Team lives' : 'Battle points'}</span></div>
    </header>
    <div class="bf-slot">
      <section class="bf-choice">
        <div class="bf-faction">${glyph(team.id)} ${team.name}</div>
        <h1>${mode.heroes ? 'Choose hero' : 'Choose class'}</h1>
        <div class="bf-classes">
          ${(mode.heroes ? heroes : CLASS_IDS)
            .map((id, i) => {
              const hero = HEROES[id as HeroId];
              return `<button data-pad-key="pick-${i}" class="bf-pick menu-entry">
              <span class="bf-face"><img src="${portrait(d.team, id)}" alt=""/></span>
              <span><b>${hero?.name ?? CLASSES[id as ClassId].name}</b><small>${hero?.title ?? weapon[id as ClassId]}</small></span>${keys(String(i + 1))}
            </button>`;
            })
            .join('')}
        </div>
        ${
          mode.heroes
            ? ''
            : `<div class="bf-tag">Heroes <i></i></div>
        <div class="bf-heroes">${heroes
          .map(
            (id, i) => `<button data-pad-key="hero-${i}" title="${HEROES[id].name}">
          <img src="${portrait(d.team, id)}" alt="${HEROES[id].name}"/>
          <span>${glyph('lock')}<b></b></span>
        </button>`,
          )
          .join('')}</div>`
        }
      </section>
      <section class="bf-showcase">
        <div class="bf-orbit"></div>
        <img class="bf-render" alt="" draggable="false"/>
        <div class="bf-loadout" aria-live="polite"></div>
      </section>
      <section class="bf-destination">
        <div class="bf-tag">Battlefield <i></i></div>
        <h2>${map.name}</h2>
        <p>${mode.goal}</p>
        ${mapPlan(map)}
        <div class="bf-tag">Deploy at <i></i></div>
        <div class="bf-spawns">
          <button data-pad-key="front">${glyph('front')}Front line</button>
          ${map.posts.map((p) => `<button data-pad-key="spawn-${p.id}" aria-label="${postName(p.name)}" title="${postName(p.name)}">${p.id}</button>`).join('')}
        </div>
        <div class="bf-location">${glyph('marker')}<span></span></div>
        <button class="bf-go" data-pad-key="go"><span></span>${keys('Enter')}${pad('B')}${glyph('next')}</button>
        <div class="bf-return"></div>
      </section>
    </div>
    <footer>
      <button data-pad-key="camera">${keys('V')}${glyph('camera')}<span></span></button>
      ${mode.heroes ? '' : `<button data-pad-key="armor" title="Switch between class armor and your Locker avatar">${glyph('heavy')}<span></span></button>`}
      <button data-pad-key="skip">${keys('N')}<span></span></button>
      <div class="bf-outcome"></div>
    </footer>
  </main>`;
  root.querySelector('canvas')!.getContext('2d')!.drawImage(terrain(map).image, 0, 0);
  let current = d.role;
  let shown: DeployData['role'] | null = null;
  let pinned: HeroId | null = null;
  let hovered: HeroId | null = null;
  let confirmText = '';
  const caption = item(root, '.bf-go span');
  // A locked card opens a preview. Only the server's confirmed selection can deploy.
  const unpin = () => {
    // A number key can choose a class while the pointer is still resting on a hero.
    hovered = null;
    pinned = null;
    preview(current);
  };
  function preview(id: DeployData['role']) {
    item(root, '.bf-showcase').classList.toggle('previewing', id !== current);
    const role = HEROES[current as HeroId]?.name.split(' ')[0] ?? CLASSES[current as ClassId]?.name;
    caption.textContent = id !== current && confirmText === 'Deploy' ? 'Deploy ' + role : confirmText;
    if (shown === id) return;
    shown = id;
    const hero = HEROES[id as HeroId];
    const cls = CLASSES[id as ClassId];
    const skill = FIELD_SKILLS[id as ClassId];
    const img = root.querySelector<HTMLImageElement>('.bf-render')!;
    img.src = portrait(d.team, id);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      img.animate(
        [
          { opacity: 0.4, translate: '-10px 0' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 210, easing: 'ease-out' },
      );
    }
    const loadout = item(root, '.bf-loadout');
    loadout.innerHTML = `<div class="bf-hp">${glyph('health')} ${(hero ?? cls).health} HP
      <i></i> ${hero ? hero.title : cls.detonators + (cls.detonators === 1 ? ' detonator' : ' detonators')}</div>
      <h2>${(hero ?? cls).name}</h2>
      ${
        hero
          ? `<div class="bf-trio">${hero.powers.map((power) => `<button data-pad-key="${power.key}">${abilityKey(power.key)}${glyph(power.id)}${power.name}</button>`).join('')}</div>
        <p class="bf-power-note"></p>`
          : `<div class="bf-action">${abilityKey('KeyQ')} ${glyph(cls.id)} ${skill.name}</div><p>${skill.description}</p>`
      }`;
    if (!hero) return;
    const tabs = Array.from(loadout.querySelectorAll('button'));
    const explain = (i: number) => {
      const power = hero.powers[i];
      tabs.forEach((tab, n) => tab.setAttribute('aria-pressed', String(n === i)));
      item(loadout, '.bf-power-note').textContent = power.blurb + (power.lasts ? '  ·  ' + power.lasts + 's' : '') + '  ·  ' + power.cooldown + 's cooldown';
    };
    tabs.forEach((tab, i) => {
      tab.onclick = tab.onfocus = tab.onpointerenter = () => explain(i);
    });
    explain(0);
  }
  if (!mode.heroes)
    heroes.forEach((id, i) => {
      const el = button(root, 'hero-' + i);
      el.onpointerenter = (event) => {
        if (event.pointerType === 'mouse') {
          hovered = id;
          preview(id);
        }
      };
      el.onpointerleave = () => {
        hovered = null;
        preview(pinned ?? current);
      };
      el.onfocus = () => preview(id);
      el.onblur = () => preview(pinned ?? current);
    });
  return (opts: Readonly<MenuOptions>) => {
    const data = opts.view!.data as DeployData;
    const selectionChanged = current !== data.role;
    current = data.role;
    if (selectionChanged) pinned = null;
    const go = section(opts, 'Go');
    if (d.privateRoom) bind(button(root, 'room'), section(opts, 'Room')[0]);
    const places = section(opts, 'Deploy at');
    const main = section(opts, mode.heroes ? 'Heroes' : 'Class');
    main.forEach((entry, i) =>
      bind(button(root, 'pick-' + i), {
        ...entry,
        onSelect: () => {
          unpin();
          entry.onSelect?.();
        },
      }),
    );
    if (!mode.heroes)
      section(opts, 'Heroes').forEach((entry, i) => {
        const el = button(root, 'hero-' + i);
        el.classList.toggle('locked', !!entry.disabled);
        el.title = (entry.disabled ? 'Preview ' : 'Choose ') + entry.label;
        bind(
          el,
          entry.disabled
            ? {
                ...entry,
                disabled: false,
                onSelect: () => {
                  if (pinned === heroes[i]) unpin();
                  else {
                    pinned = heroes[i];
                    preview(pinned);
                  }
                },
              }
            : entry,
        );
        item(el, 'b').textContent = entry.detail ?? '';
      });
    item(root, '.bf-balance strong').textContent = String(data.balance);
    bind(button(root, 'front'), places[0]);
    data.posts.forEach((post, i) => {
      const pin = button(root, 'at-' + post.id);
      const pick = button(root, 'spawn-' + post.id);
      bind(pin, places[i + 1]);
      bind(pick, places[i + 1]);
      pin.style.setProperty('--own', post.owner === null ? '#eff7ff' : TEAMS[post.owner].color);
      pin.classList.toggle('live', post.id === data.relay);
      pin.classList.toggle('chosen', post.id === data.front);
      pick.hidden = post.unsafe;
    });
    const where = map.posts.find((p) => p.id === data.front)!;
    item(root, '.bf-location span').textContent = where.id + '  ·  ' + postName(where.name);
    const action = button(root, 'go');
    action.toggleAttribute('data-queue', data.stage === 'queue');
    // Closing this menu confirms the server's current choice, even if it has just refreshed.
    action.onclick = close;
    confirmText = go[0].label;
    caption.textContent = confirmText;
    const skip = button(root, 'skip');
    bind(skip, go[1]);
    item(skip, 'span').textContent = go[1].label;
    const cam = button(root, 'camera');
    bind(cam, go[2]);
    item(cam, 'span').textContent = go[2].label;
    if (go[3]) {
      const armor = button(root, 'armor');
      bind(armor, go[3]);
      item(armor, 'span').textContent = go[3].label;
    }
    item(root, '.bf-outcome').textContent = data.defeat ? 'Defeated by ' + data.defeat : '';
    item(root, '.bf-return').textContent =
      data.stage === 'respawn' ? 'Automatic redeployment' : data.stage === 'queue' ? 'Current loadout stays until respawn' : '';
    preview(hovered ?? pinned ?? current);
  };
}

function operations(root: HTMLElement, close: () => void) {
  const modes = Object.values(MODES);
  root.innerHTML = `<main class="bf-shell bf-operations">
    <header>${brand}<i></i><div class="bf-mode-name">Private match</div>
      <button data-pad-key="close" aria-label="Cancel">${glyph('close')}</button>
    </header>
    <div class="bf-config">
      <div class="bf-tag">01 <i></i> Mode</div>
      <div class="bf-modes">${modes
        .map(
          (m) => `<button data-pad-key="${m.id}" class="menu-entry">
        <div>${glyph(m.id)}<b>${m.name}</b><small>${m.side}v${m.side}</small></div>
        <p>${m.goal}</p></button>`,
        )
        .join('')}</div>
      <div class="bf-tag">02 <i></i> Battlefield</div>
      <div class="bf-scenes">${MAPS.map(
        (m) => `<button data-pad-key="${m.id}" style="--image:url('${scenes[m.id]}')">
        <span>${glyph('check')}</span><b>${m.name}</b></button>`,
      ).join('')}</div>
    </div>
    <footer><span>${keys('M')} Match settings</span><button data-pad-key="go" class="bf-go"><span>Start match</span>${keys('Enter')}${glyph('next')}</button></footer>
  </main>`;
  button(root, 'close').onclick = close;
  return (opts: Readonly<MenuOptions>) => {
    const pick = opts.view!.data as MatchPlan;
    section(opts, 'Mode').forEach((entry, i) => bind(button(root, modes[i].id), { ...entry, active: modes[i].id === pick.mode }));
    section(opts, 'Map').forEach((entry, i) => {
      const active = MAPS[i].id === pick.map;
      bind(button(root, MAPS[i].id), { ...entry, active });
      if (active) scene(root, MAPS[i]);
    });
    bind(button(root, 'go'), section(opts, 'Go')[0]);
  };
}

function menu(client: Client, setup: boolean): MenuView {
  return (root, close) => {
    root.classList.add('bf-launch');
    let render: ReturnType<typeof deployment> | undefined;
    let tabbing = false;
    const keydown = (e: KeyboardEvent) => {
      if (client.hud.paused || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') tabbing = true;
      if (e.key === 'Enter' && tabbing && e.target instanceof HTMLButtonElement) return;
      let id = '';
      if (e.key === 'Enter') id = 'go';
      if (!setup) {
        if (/^Digit[123]$/.test(e.code)) id = 'pick-' + (Number(e.code.slice(-1)) - 1);
        if (e.code === 'KeyN') id = 'skip';
        if (e.code === 'KeyV') id = 'camera';
        if (e.code === 'KeyM') id = 'room';
        if (/^Key[QEF]$/.test(e.code) && button(root, e.code)) id = e.code;
      }
      if (!id || !button(root, id)) return;
      e.preventDefault();
      // The platform also listens on window for E to dismiss a menu. Keep the second
      // power inspectable while a hero is showing, including when the key repeats.
      e.stopImmediatePropagation();
      if (!e.repeat) button(root, id).click();
    };
    root.onpointerdown = () => {
      tabbing = false;
    };
    window.addEventListener('keydown', keydown, true);
    return {
      update(opts) {
        render ??= setup ? operations(root, close) : deployment(root, opts.view!.data as DeployData, close);
        render(opts);
      },
      dispose() {
        window.removeEventListener('keydown', keydown, true);
      },
    };
  };
}

export function menus(): ClientKit {
  let unstyle: () => void;
  return {
    name: 'blockfront.menus',
    setup(client) {
      unstyle = client.hud.style(css + resultsArt);
      client.hud.menuView('bf-deploy', menu(client, false));
      client.hud.menuView('bf-operations', menu(client, true));
    },
    dispose() {
      unstyle();
    },
  };
}
