import type { MenuEntry, MenuOptions } from '@platform';
import type { Client, ClientKit, MenuView } from '@platform/client';
import getaway from '../cover.webp?url';
import logo from '../art/wordmark.svg?url';
import jackrabbit from '../art/jackrabbit.webp?url';
import kahuna from '../art/kahuna.webp?url';
import hijacked from '../art/hijacked.webp?url';
import nukeblock from '../art/nukeblock.webp?url';
import rust from '../art/rust.webp?url';
import pier from '../art/pier.webp?url';
import { MAPS, mapById } from '../map';
import { BUILD_NAMES as builds, MODES, TEAMS, type ModeId, type Team } from '../modes';
import css from './menus.css?raw';

const previews: Record<string, string> = { jackrabbit, kahuna, hijacked, nukeblock, rust, pier };
const tabs = ['Gear', 'Perks', 'Streaks', 'Outfit'];
const paths = {
  case: 'M3 7h18v13H3zM8 7V4h8v3M3 12h18M12 11v3',
  ffa: 'M12 2v5m0 10v5M2 12h5m10 0h5M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M11 12h2',
  tdm: 'M3 5l9-3 9 3v7l-9 10-9-10zM4 13l8-5 8 5M7 16l5-3 5 3',
  zone: 'M3 17l9 5 9-5M3 12l9 5 9-5M3 7l9 5 9-5-9-5z',
  gear: 'M3 8h18v12H3zM9 8V5h6v3M3 12h18M7 12v3m10-3v3',
  custom: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z',
  back: 'M20 12H4m7-7-7 7 7 7',
  go: 'M5 4l8 8-8 8M12 4l8 8-8 8',
  check: 'M4 12l5 5L20 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  level: 'M4 10l8-5 8 5M4 16l8-5 8 5M9 19l3-2 3 2',
  invite: 'M13 20v-2c0-3-2-4-5-4s-6 1-6 4v2M4 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0m15 1v8m-4-4h8',
  globe: 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M2 12h20M12 2q-8 10 0 20q8-10 0-20',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  heart: 'M3 13V7h6l3-4 3 4h6v6l-9 8zM9 12h6m-3-3v6',
  star: 'M12 2l3 7h7l-6 5 2 7-6-4-6 4 2-7-6-5h7z',
};

function glyph(id: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[id]);
  svg.append(path);
  return svg;
}

type Child = Node | string;
const el = (cls: string, ...children: Child[]) => {
  const node = document.createElement('div');
  node.className = 'cob-' + cls;
  node.append(...children);
  return node;
};
const button = (key: string, cls: string, action: () => void, ...children: Child[]) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.padKey = key;
  b.className = 'cob-' + cls;
  b.append(...children);
  b.onclick = action;
  return b;
};
const picture = (src: string, alt = '') => {
  const image = new Image();
  image.alt = alt;
  image.src = src;
  image.draggable = false;
  return image;
};
const key = (text: string) => el('key keys-only', text);
const cta = (label: string, action: () => void) => button('primary', 'cta btn primary', action, glyph('go'), label, key('Enter'));
const choose = (b: HTMLButtonElement, picked?: boolean) => {
  b.setAttribute('aria-pressed', String(!!picked));
  if (picked) b.append(el('selected', glyph('check')));
  return b;
};
const stripes = () => el('stripes');
const title = (s: string) => el('title', stripes(), s);
const cap = (s: string) => el('cap', s);

interface Loadout {
  initial: boolean;
  name: string;
  level: number;
  into: number;
  need: number;
  waiting: boolean;
  mode: ModeId;
  map: string;
  team: Team | null;
  slot: number;
  starters: string[][];
  preparing: boolean;
  guest: boolean;
  privateRoom: boolean;
}

function profile(client: Client, data: Loadout, options: MenuOptions) {
  const outfit = options.sections[7].entries.find((e) => e.active)?.icon;
  const fill = el('profile-fill');
  fill.style.width = (data.need ? 100 * data.into / data.need : 100) + '%';
  const progress = el('profile-xp', data.need ? data.into + ' / ' + data.need + ' XP' : 'Max level', el('profile-track', fill));
  return el('profile', outfit ? client.hud.icon(outfit) : glyph('level'), el('name', data.name),
    el('level', glyph('level'), 'LV ' + data.level), progress);
}

function roomButton(client: Client) {
  const custom = client.rooms.current === 'public';
  return button('room', 'minor', () => client.rooms.go(custom ? Math.random().toString(36).slice(2, 11) : null),
    glyph(custom ? 'custom' : 'globe'), custom ? 'Custom match' : 'Public match');
}

function invite(client: Client) {
  const label = el('invite', 'Invite friends');
  return button('invite', 'minor', async () => {
    const { link, copied } = await client.rooms.copyLink();
    label.textContent = copied ? 'Link copied' : link;
    label.classList.toggle('copy', !copied);
  }, glyph('invite'), label);
}

function lobby(client: Client, data: Loadout, options: MenuOptions, close: () => void, edit: () => void) {
  const map = mapById(data.map)!;
  const mode = MODES[data.mode];
  const info = el('location', picture(previews[data.map]), el('where', cap(map.name), el('mode', mode.name), el('goal', mode.goal)));
  const loadout = button('loadout', 'secondary', edit, glyph('gear'), 'Loadout', el('slot-name', builds[data.slot]), key('L'));
  const status = el('status', el('dot'), data.privateRoom ? 'Private match' : 'Public match');
  if (data.team !== null) status.append(el('team', TEAMS[data.team].name));
  return el('lobby',
    el('top', status, profile(client, data, options)),
    el('deploy', el('wordmark', picture(logo, 'Call of Blocky')), info, cta('Deploy', close), loadout),
    el('utility', roomButton(client), invite(client)),
  );
}

function equipment(client: Client, entry: MenuEntry, section: number, index: number, kind?: string) {
  const model = entry.icon ? client.hud.icon(entry.icon) : glyph((['bolt', 'tdm', 'heart', 'star'] as const)[section - 3]);
  const text = el('item-text', el('item-name', entry.label));
  if (kind) text.prepend(cap(kind));
  if (entry.note) text.append(el('blurb', entry.note));
  const b = button(section + '-' + index, 'item', () => entry.onSelect?.(), model, text);
  b.disabled = !!entry.disabled;
  if (entry.detail) {
    const detail = el('tag', entry.detail);
    if (entry.disabled) detail.prepend(glyph('lock'));
    b.append(detail);
  }
  return choose(b, entry.active);
}

/** Lead with choices the player can use right now. Locked gear follows in level order. */
function gear(client: Client, opts: MenuOptions, grid: HTMLElement) {
  const items = opts.sections.slice(0, 3).flatMap((s, i) => s.entries.map((entry, j) => ({
    entry, node: equipment(client, entry, i, j, ['Primary', 'Sidearm', 'Lethal'][i]),
  })));
  const available = items.filter(({ entry }) => !entry.disabled);
  const upcoming = items.filter(({ entry }) => entry.disabled)
    .sort((a, b) => (a.entry.detail ?? '').localeCompare(b.entry.detail ?? '', 'en', { numeric: true }));
  grid.append(cap('Available gear'), el('items cob-available', ...available.map((item) => item.node)));
  if (upcoming.length) grid.append(cap('Upcoming unlocks'), el('items cob-upcoming', ...upcoming.map((item) => item.node)));
}

function locker(client: Client, data: Loadout, opts: MenuOptions, tab: number, switchTab: (i: number) => void, back: () => void, close: () => void) {
  const nav = el('tabs', ...tabs.map((name, i) => {
    const b = button('tab' + i, 'tab', () => switchTab(i), name);
    b.setAttribute('aria-pressed', String(tab === i));
    return b;
  }));
  const slots = el('builds', ...builds.map((name, i) => {
    const b = button('slot' + i, 'build', () => client.send('loadout.slot', i),
      el('build-name', cap('0' + (i + 1)), name), el('build-details', data.starters[i].join('  ·  ')));
    return choose(b, data.slot === i);
  }));
  const groups = [[], [3, 4, 5], [6], [7]][tab];
  const grid = el('scroll cob-' + tabs[tab].toLowerCase());
  if (tab === 0) gear(client, opts, grid);
  for (const i of groups) {
    const section = opts.sections[i];
    const heading = i === 6 ? 'Killstreaks  ·  ' + section.entries.filter((e) => e.active).length + '/3 selected  ·  Deselect to swap' : section.title!;
    grid.append(cap(heading), el('items', ...section.entries.map((e, j) => equipment(client, e, i, j))));
  }
  const timing = data.waiting ? 'Eliminated. Finish choosing your kit to respawn.' : data.initial ? (data.guest ? 'Guest progress lasts for this visit.' : 'Loadouts saved to your account.')
    : data.preparing ? 'Changes apply during prep.' : 'Gear changes apply on your next spawn.';
  return el('panel',
    el('top', title('Loadout'), profile(client, data, opts)), slots, nav, grid,
    el('footer', data.initial ? button('back', 'minor', back, glyph('back'), 'Back') : roomButton(client),
      el('timing', timing), cta(data.waiting ? 'Respawn' : data.initial ? 'Deploy' : 'Resume', close)),
  );
}

function selection(entry: MenuEntry, id: number, maps: boolean) {
  const mode = Object.values(MODES)[id];
  const media = maps ? picture(previews[MAPS[id].id]) : glyph(mode.id);
  const b = button((maps ? 'map' : 'mode') + id, maps ? 'map' : 'rule', () => entry.onSelect?.(), media,
    el('caption', el('map-name', entry.label), el('blurb', entry.note ?? '')));
  if (entry.detail) b.append(el('votes', entry.detail));
  return choose(b, entry.active);
}

function matchOptions(client: Client, opts: MenuOptions, close: () => void) {
  const vote = opts.view?.name === 'vote';
  const [modes, maps, start, skill, kits] = opts.sections;
  const body = el('scroll',
    cap('Mode'), el('rules', ...modes.entries.map((e, i) => selection(e, i, false))),
    cap('Map'), el('maps', ...maps.entries.map((e, i) => selection(e, i, true))),
  );
  const picker = (section: typeof skill, key: string) => el('picker', cap(section.title!), ...section.entries.map((entry, i) => {
    const b = button(key + i, 'skill', () => entry.onSelect?.(), entry.label);
    b.setAttribute('aria-pressed', String(!!entry.active));
    if (entry.note) b.title = entry.note;
    return b;
  }));
  if (skill) body.append(el('difficulty', picker(skill, 'skill'), kits ? picker(kits, 'kit') : ''));
  return el('panel cob-match',
    el('top', title(vote ? 'Vote for the next match' : 'Custom match'), vote ? '' : invite(client)),
    body, el('footer', vote ? el('countdown', opts.subtitle ?? '') : roomButton(client),
      vote ? '' : el('timing', start.entries[0].note ?? ''),
      vote ? cta('Done', close) : cta('Start match', () => start.entries[0].onSelect?.())),
  );
}

/** Render from the server's menu choices. Only the open tab and scroll position belong to this screen. */
function view(client: Client): MenuView {
  return (root, close) => {
    let opts: Readonly<MenuOptions>;
    let editing = false;
    let tabbing = false;
    root.addEventListener('pointerdown', () => { tabbing = false; }, true);
    let tab = 0;
    root.classList.add('cob-menu');
    root.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('button:enabled:not(.cob-cta)')) client.audio.play('menu_choice');
    }, true);
    root.style.setProperty('--cob-art', 'url("' + getaway + '")');
    const render = (keepScroll = false) => {
      const focus = root.querySelector<HTMLElement>(':focus')?.dataset.padKey;
      const scroll = root.querySelector('.cob-scroll')?.scrollTop ?? 0;
      const data = opts.view!.data as unknown as Loadout;
      const edit = () => { editing = !editing; render(); };
      const switchTab = (i: number) => { tab = i; render(); };
      const screen = opts.view!.name !== 'loadout' ? matchOptions(client, opts, close)
        : data.initial && !editing ? lobby(client, data, opts, close, edit)
        : locker(client, data, opts, tab, switchTab, edit, close);
      root.replaceChildren(screen);
      if (keepScroll && scroll) screen.querySelector('.cob-scroll')!.scrollTop = scroll;
      if (focus) screen.querySelector<HTMLElement>('[data-pad-key="' + focus + '"]')?.focus({ preventScroll: true });
    };
    const keys = (e: KeyboardEvent) => {
      if (client.hud.paused || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') tabbing = true;
      if (e.code === 'KeyL' && opts.view?.name === 'loadout') {
        if (opts.view.data?.initial) {
          editing = !editing;
          render();
        } else close();
      } else if (e.key === 'Enter' && !(tabbing && e.target instanceof HTMLButtonElement && root.contains(e.target))) {
        root.querySelector<HTMLButtonElement>('.cob-cta')?.click();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', keys, true);
    return {
      update(current) {
        const count = root.querySelector('.cob-countdown');
        if (count && opts?.sections === current.sections) {
          count.textContent = current.subtitle ?? '';
          return;
        }
        const opening = !opts;
        opts = current;
        // Tell the host before generating any item portraits on a cold device.
        if (opening && (opts.view?.name === 'loadout' || opts.view?.data?.initial)) client.send('loadout.ready', null);
        render(!opening);
      },
      dispose() { window.removeEventListener('keydown', keys, true); },
    };
  };
}

export function menus(): ClientKit {
  return {
    name: 'cob-menus',
    setup(client) {
      client.hud.style(css);
      for (const name of ['loadout', 'match', 'vote']) client.hud.menuView(name, view(client));
    },
  };
}
