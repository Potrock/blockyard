import { lobbySides, type LobbyAction, type LobbySeat, type LobbyView } from '../protocol';
import { gameId } from '../saves';
import harbour from '../pictures/harbour.webp?url';
import atlases from '../pictures/atlases.png?url';
import { BUILDINGS } from '../rules/buildings';
import { CIV_LIST, CIVS, type Civ } from '../rules/civs';
import { DIFFICULTIES, DIFFICULTY_LIST, difficultyOf } from '../rules/difficulty';
import { scenarioOf, startEraOf } from '../rules/starts';
import { MAP_SIZES, MAP_TYPES, MAP_TYPE_NAMES, SPEED_LIST, SPEED_NAMES, TURN_CHOICES, type MapSize } from '../rules/state';
import { ERA_NAMES, ERAS } from '../rules/techs';
import { UNITS } from '../rules/units';
import { chatSaid, lobbyChat, unreadMessages } from './chat';
import { VICTORIES } from './concepts';
import { renderFame } from './fame';
import { emblemEl, icon } from './icons';
import { discardedBox, eraRow, mapTypeText, savedGamesBox, scenarioCards, seatTeam, seedRow, speedText, teamsRow, victoryCards, type GameLinks } from './lobby';
import { openPedia } from './pedia';
import { isMuted, toggleMute } from './sound';
import { store } from './store';
import { canOpenPlatformMenu, copyGameLink, h, itemArt, openPlatformMenu, portrait, rooms, tell, tile, touchScreen, type El } from './ui';

type Send = (action: LobbyAction) => void;
type Page = 'home' | 'saves' | 'fame' | 'guide';
type Tab = 'Civilization' | 'World' | 'Rules' | 'Players';
const sorted = [...CIV_LIST].sort((a, b) => a.name.localeCompare(b.name));
let page: Page = 'home';
let tab: Tab = 'Civilization';
let search = '';

export function resetLobby() {
  page = 'home';
  tab = 'Civilization';
  search = '';
}

function showPage(next: Page) {
  page = next;
  store.changed++;
}

function switchTab(next: Tab) {
  tab = next;
  store.changed++;
}

export function backInLobby() {
  if (page !== 'home') showPage('home');
  else if (tab !== 'Civilization') switchTab('Civilization');
  else if (rooms()?.current !== 'public') rooms()?.go(null);
}

function backdrop(kind: string, ...content: (El | null | false)[]) {
  return h(`div.cv-lobby.${kind}`, { style: `--harbour:url("${harbour}")` }, ...content);
}

// The three stepped blocks and laurel are the game's seal. Mirror the same branch on each side.
function seal() {
  const laurel = `<path d="M59 64Q17 57 20 21M38 59Q23 60 15 51Q28 50 38 59M25 48Q12 45 8 34Q20 38 25 48M20 33Q9 24 13 14Q20 20 20 33M20 23Q19 11 30 6Q30 16 20 23M29 51Q24 42 29 35Q35 44 29 51M22 37Q21 28 30 22Q31 30 22 37M43 60Q35 54 36 48Q45 53 43 60Z"/>`;
  return h('div.lb-seal', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 100 70" fill="currentColor" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round">
    ${laurel}<g transform="translate(100) scale(-1 1)">${laurel}</g>
    <path stroke="none" d="M50 0l2.2 5.2L57 7l-4.8 1.8L50 14l-2.2-5.2L43 7l4.8-1.8zM50 17l11 6-11 6-11-6zM37 25l11 6v13l-11-6zM63 25v13l-11 6V31zM32 41l18 9 18-9v5l-18 9-18-9z"/>
  </svg>` });
}

function utilities() {
  const action = (name: string, glyph: string, onclick: () => void) =>
    h('button.lb-utility', { title: name, 'aria-label': name, onclick }, icon(glyph, 19));
  return h('div.lb-utilities', {},
    action(isMuted() ? 'Unmute game' : 'Mute game', isMuted() ? 'mute' : 'sound', () => { toggleMute(); store.changed++; }),
    canOpenPlatformMenu() && action('Settings', 'gear', () => openPlatformMenu('settings')),
  );
}

function menuItem(label: string, glyph: string, onclick: () => void, primary = false, detail?: string) {
  return h(`button.lb-menu-item${primary ? '.primary' : ''}`, { onclick },
    icon(glyph, 22),
    h('span.cv-grow', {}, label, detail && h('small', {}, detail)),
    icon('forward', 18),
  );
}

function home(L: LobbyView, links: GameLinks) {
  const active = L.saves.filter((game) => !game.discarded);
  const last = active[0];
  const leader = last?.civ && CIVS[last.civ];
  const guest = L.you.startsWith('name:');
  const name = L.seats.find((s) => s.key === L.you)?.name ?? (guest ? L.you.slice(5) : null);
  return backdrop('lb-home',
    h('div.lb-nav', {},
      h('button.lb-back', { onclick: () => tell('exit', null) }, icon('back', 17), 'Blockyard'),
      utilities(),
    ),
    h('main.lb-main', {},
      h('div.lb-wordmark', {}, seal(), h('h1', {}, 'Blockilization'), h('div.lb-rule', {}, h('i'))),
      h('div.lb-menu', {},
        last ? menuItem('Continue', 'play', () => links.open(last), true, `${leader ? leader.name + '  ·  ' : ''}Turn ${last.turn}`) : null,
        menuItem('New game', 'plus', () => rooms()?.go(gameId()), !last),
        menuItem('Saved games', 'archive', () => showPage('saves')),
        menuItem('Hall of Fame', 'trophy', () => showPage('fame')),
        menuItem('How to play', 'book', () => showPage('guide')),
      ),
    ),
    !!name && h('div.lb-account', {}, icon('people', 19), h('div', {}, h('b', {}, name), guest ? h('small', {}, 'Anyone using this guest name can open your saves.') : null)),
  );
}

function guide() {
  const publicRoom = rooms()?.current === 'public';
  const back = () => showPage('home');
  const step = (number: string, art: El, concept: string, title: string, body: string) =>
    h('button.lb-step', { onclick: () => openPedia(`concept:${concept}`) },
      h('div.lb-figure', {}, art, h('span', {}, number)),
      h('div', {}, h('b', {}, title, icon('forward', 14)), h('p', {}, body)),
    );
  return backdrop('lb-inner',
    h('div.lb-shell.lb-library.lb-guide', {},
      h('div.lb-head', {},
        h('button.lb-back', { onclick: back }, icon('back', 18), 'Back'),
        h('h2.cv-grow', {}, 'How to play'),
        h('button.cv-btn', { onclick: () => openPedia('concept:basics'), title: 'Open the Civilopedia (F1)' }, icon('book', 17), 'Civilopedia'),
      ),
      h('div.lb-list.cv-scroll', {},
        h('h3', {}, 'Your first turns'),
        h('div.lb-steps', {},
          step('1', itemArt('unit', 'settler', 80), 'cities', 'Found your capital', 'Look for food and fresh water. Choose Settle here to start your city, or move your Settler to a better spot.'),
          step('2', itemArt('building', 'great_library', 80), 'research', 'Pick a research goal', 'Choose Pottery to unlock the Granary and grow faster. Your scholars research any earlier technologies first.'),
          step('3', itemArt('unit', 'scout', 80), 'movement', 'Explore nearby land', 'Train a Scout in your capital. Select your Warrior and choose Explore to find ruins and meet your neighbours.'),
          step('4', itemArt('unit', 'worker', 80), 'improvements', 'Grow your city', 'End the turn to advance research and construction. Train a Worker next to improve the land around your city.'),
        ),
        h('h3', {}, 'Five ways to win'),
        h('div.lb-paths', {}, ...VICTORIES.map((v) =>
          h('button.lb-win', { onclick: () => openPedia(`victory:${v.id}`) },
            tile(v.glyph, v.color, 34), h('div', {}, h('b', {}, v.name), h('small', {}, v.id === 'science' ? 'Build a spaceship' : v.sub)),
          ),
        )),
        h('div.lb-controls', {}, icon('info', 18), touchScreen()
          ? 'Drag to pan and pinch to zoom. Hold a tile or an item to see its details. Tap a destination twice to move.'
          : 'Drag to pan and scroll to zoom. Space selects an idle unit. Press G for the world map and C to recenter.'),
      ),
      h('div.lb-foot', {}, h('span.cv-grow.cv-muted', {}, 'Games save automatically.'),
        h('button.cv-btn.gold.lb-begin', { onclick: publicRoom ? () => rooms()?.go(gameId()) : back }, publicRoom ? 'New game' : 'Game setup', icon('forward', 17))),
    ),
  );
}

function library(L: LobbyView, send: Send, links: GameLinks | null) {
  const saves = page === 'saves';
  return backdrop('lb-inner',
    h('div.lb-shell.lb-library', {},
      h('div.lb-head', {},
        h('button.lb-back', { onclick: () => showPage('home') }, icon('back', 18), 'Back'),
        h('h2.cv-grow', {}, saves ? 'Saved games' : 'Hall of Fame'),
      ),
      h('div.lb-list.cv-scroll', {},
        saves ? savedGamesBox(L, L.host === L.you, send, links) ?? h('div.lb-empty', {}, icon('archive', 44), h('b', {}, 'No active games'), 'Your games save automatically at the end of each turn.') : renderFame(),
        saves && discardedBox(L, send),
      ),
    ),
  );
}

function civProfile(civ: Civ | null, seated: boolean, send: Send) {
  if (!civ) return h('aside.lb-profile.cv-scroll.random', {},
    h('div.lb-gallery', {}, portrait('japan', 105), portrait('egypt', 150), portrait('rome', 105)),
    h('h2', {}, seated ? 'Random civilization' : 'Watching'),
    h('p', {}, seated ? 'Choose a leader to see their strengths, or begin with a random civilization.' : 'All seats are taken. The host can make room by choosing a larger world.'),
    h('button.cv-btn', { onclick: () => showPage('guide') }, icon('book', 17), 'How to play'),
  );
  const unique = (kind: 'unit' | 'building', id: string, name: string) => h('button.lb-unique', { onclick: () => openPedia(`${kind}:${id}`) },
    itemArt(kind, id, 40), h('div.cv-grow', {}, h('small', {}, `Unique ${kind}`), h('b', {}, name)), icon('forward', 15));
  return h('aside.lb-profile.cv-scroll', { style: `--civ:${civ.color}` },
    h('div.lb-bust', {}, portrait(civ.id, 150), emblemEl(civ.id, 42)),
    h('div.lb-identity', {}, h('h2', {}, civ.name), h('div', {}, civ.leader)),
    h('div.lb-ability', {}, h('b', {}, civ.ability.name), h('p', {}, civ.ability.text)),
    h('div.lb-specials', {}, unique('unit', civ.unit, UNITS[civ.unit].name), unique('building', civ.building, BUILDINGS[civ.building].name)),
    h('div.lb-profile-links', {},
      h('button.lb-link', { onclick: () => openPedia(`civ:${civ.id}`) }, icon('book', 15), 'Civilopedia'),
      h('button.lb-link', { onclick: () => send({ a: 'civ', civ: null }) }, icon('close', 15), 'Clear choice'),
    ),
  );
}

function leaders(L: LobbyView, send: Send) {
  const seat = L.seats.find((s) => s.key === L.you);
  const chosen = seat?.civ ? CIVS[seat.civ] : null;
  const taken = (civ: Civ) => L.seats.find((s) => !s.bot && s.key !== L.you && s.civ === civ.id);
  const cards = sorted.map((civ) => {
    const other = taken(civ);
    const picked = chosen === civ;
    return h(`button.cv-civ${picked ? '.on' : ''}`, {
      'aria-pressed': String(picked), 'data-civ': civ.id, 'data-focus': `civ-${civ.id}`, 'aria-label': `${civ.name}, ${civ.leader}${other ? ', taken by ' + other.name : ''}`,
      disabled: !!other || !seat, title: other ? `Chosen by ${other.name}` : civ.leader,
      style: `--civ:${civ.color}`, onclick: () => send({ a: 'civ', civ: civ.id }),
    }, portrait(civ.id, 70), h('b', {}, civ.name), other ? h('small', {}, other.name) : null, picked && h('span.lb-picked', {}, icon('check', 15)));
  });
  // The profile takes some space from the grid on phones. Keep the chosen leader in view when it opens.
  const selected = cards.find((c) => c.classList.contains('on'));
  const before = document.querySelector<HTMLElement>('.lb-cards .cv-civ.on');
  if (selected && selected.dataset.civ !== before?.dataset.civ) {
    requestAnimationFrame(() => {
      if (selected.isConnected) selected.scrollIntoView({ block: 'nearest' });
    });
  }
  const empty = h('div.lb-empty', {}, 'No leaders match your search.');
  const field = h('input.cv-input', { type: 'search', value: search, placeholder: 'Search leaders or abilities', 'aria-label': 'Search civilizations, leaders or abilities' }) as HTMLInputElement;
  // Keep the search field and caret mounted while filtering.
  const filter = () => {
    search = field.value;
    const keyword = search.trim().toLowerCase();
    sorted.forEach((civ, i) => {
      cards[i].hidden = ![civ.name, civ.leader, civ.ability.name, civ.ability.text, UNITS[civ.unit].name, BUILDINGS[civ.building].name].some((t) => t.toLowerCase().includes(keyword));
    });
    empty.hidden = cards.some((c) => !c.hidden);
  };
  field.addEventListener('input', filter);
  filter();
  const roll = () => {
    const free = sorted.filter((c) => c !== chosen && !taken(c));
    search = '';
    send({ a: 'civ', civ: free[Math.floor(Math.random() * free.length)].id });
  };
  return h('div.lb-leaders', {},
    h('div.lb-select', {},
      h('div.lb-search', {}, h('label.cv-grow', {}, icon('lens', 18), field), h('button.cv-btn', { disabled: !seat, onclick: roll, title: 'Choose a random available leader' }, icon('dice', 17), 'Shuffle')),
      h('div.cv-scroll.lb-cards', {}, h('div.cv-civs', {}, ...cards), empty),
    ),
    civProfile(chosen, !!seat, send),
  );
}

function options<T extends string | number>(label: string, values: readonly T[], now: T, name: (v: T) => string, set: (v: T) => void, host: boolean, blocked?: (v: T) => boolean) {
  return h('div.row', { role: 'group', 'aria-label': label }, h('label', {}, label),
    ...values.map((v) => h(`button.chip${v === now ? '.on' : ''}`, {
      onclick: () => set(v), disabled: !host || blocked?.(v), 'data-focus': `option-${label}-${v}`, 'aria-pressed': String(now === v),
    }, name(v))),
  );
}

function toggle(label: string, desc: string, on: boolean, host: boolean, click: () => void) {
  return h(`button.lb-switch${on ? '.on' : ''}`, { role: 'switch', 'data-focus': `toggle-${label}`, 'aria-checked': String(on), disabled: !host, onclick: click },
    h('span.cv-grow', {}, h('b', {}, label), h('small', {}, desc)), h('span.lb-track', {}, h('i')));
}

function world(L: LobbyView, host: boolean, send: Send) {
  const s = L.settings;
  const people = L.seats.filter((x) => !x.bot).length;
  const sizes = Object.keys(MAP_SIZES) as MapSize[];
  return h('div.lb-options.cv-scroll.world', {},
    h('h3', {}, 'Map type'),
    h('div.lb-maps', {}, ...MAP_TYPES.map((type, i) =>
      h(`button.lb-map${s.type === type ? '.on' : ''}`, {
        disabled: !host, 'data-focus': `world-${type}`, 'aria-pressed': String(type === s.type), onclick: () => send({ a: 'settings', type }),
      },
      h('span.lb-sample', { style: `background-image:url("${atlases}");background-position:0 ${(i * 100) / (MAP_TYPES.length - 1)}%` }),
      MAP_TYPE_NAMES[type]))),
    mapTypeText(s.type),
    options('Map size', sizes, s.size, (id) => `${MAP_SIZES[id].name} · ${MAP_SIZES[id].players}`, (size) => send({ a: 'settings', size }), host, (id) => MAP_SIZES[id].players < people),
    h('div.lb-desc', {}, `${MAP_SIZES[s.size].width} × ${MAP_SIZES[s.size].height} tiles  ·  Up to ${MAP_SIZES[s.size].players} civilizations  ·  ${MAP_SIZES[s.size].wonders} natural wonders`),
    options('City-states', [0, 2, 4, 6, 8, 10, 12], s.cityStates, String, (cityStates) => send({ a: 'settings', cityStates }), host),
    seedRow(L, host, send),
    h('div.lb-switches', {},
      s.type === 'earth' && toggle('Historic starts', 'Place each civilization in its homeland.', !!s.trueStarts, host, () => send({ a: 'settings', trueStarts: !s.trueStarts })),
      toggle('Wrap world', 'Cross the eastern edge to reach the west.', s.wrap !== false, host, () => send({ a: 'settings', wrap: s.wrap === false })),
      toggle('Barbarians', 'Roaming raiders and camps.', s.barbarians, host, () => send({ a: 'settings', barbarians: !s.barbarians })),
      toggle('Natural disasters', 'Floods, volcanoes, storms and rising seas.', !!s.disasters, host, () => send({ a: 'settings', disasters: !s.disasters })),
    ),
  );
}

function rules(L: LobbyView, host: boolean, send: Send) {
  const s = L.settings;
  const level = difficultyOf(s);
  const turns = [...new Set([...TURN_CHOICES, s.turnLimit])].sort((a, b) => a - b);
  return h('div.lb-options.cv-scroll.rules', {},
    h('h3', {}, 'Pace & difficulty'),
    options('Difficulty', DIFFICULTY_LIST, level, (id) => DIFFICULTIES[id].name, (difficulty) => send({ a: 'settings', difficulty }), host),
    h('div.lb-desc', {}, DIFFICULTIES[level].text),
    options('Game speed', SPEED_LIST, s.speed, (id) => SPEED_NAMES[id], (speed) => send({ a: 'settings', speed }), host),
    speedText(s.speed),
    eraRow(L, host, send),
    options('Turn limit', turns, s.turnLimit, String, (turnLimit) => send({ a: 'settings', turnLimit }), host, (v) => !TURN_CHOICES.includes(v)),
    options('Turn timer', [0, -1, 60, 90, 120, 180, 300], s.dynamicTimer ? -1 : s.timer, (v) => v === -1 ? 'Dynamic' : v === 0 ? 'Off' : `${v}s`,
      (v) => send({ a: 'settings', timer: Math.max(0, v), dynamicTimer: v === -1 }), host),
    s.dynamicTimer && h('div.lb-desc', {}, 'The clock adjusts to the era and the number of units in play.'),
    h('div.lb-switches', {}, toggle('Sequential turns in war', 'Human opponents take turns during wars.', s.hybridTurns !== false, host, () => send({ a: 'settings', hybridTurns: s.hybridTurns === false }))),
    h('h3', {}, 'Victory conditions'), victoryCards(L, host, send),
    h('h3', {}, 'Scenarios'), scenarioCards(L, host, send),
  );
}

function opponent(seat: LobbySeat, seats: LobbySeat[], send: Send) {
  const select = h('select.cv-input', { 'aria-label': `Civilization for ${seat.name}` },
    ...sorted.map((c) => h('option', { value: c.id, selected: c.id === seat.civ, disabled: seats.some((s) => s !== seat && s.civ === c.id) }, c.name)),
  ) as HTMLSelectElement;
  select.addEventListener('change', () => {
    send({ a: 'botCiv', seat: seat.key, civ: select.value });
    select.blur();
  });
  return select;
}

function players(L: LobbyView, host: boolean, send: Send) {
  const people = L.seats.filter((s) => !s.bot).length;
  const capacity = MAP_SIZES[L.settings.size].players;
  const bots = L.seats.length - people;
  return h('div.lb-options.cv-scroll.players', {},
    h('h3', {}, `Players  ·  ${L.seats.length} / ${capacity}`),
    options('Bot opponents', Array.from({ length: capacity - people + 1 }, (_, i) => i), bots, String, (count) => send({ a: 'bots', count }), host),
    teamsRow(L, host, send),
    h('div.lb-roster', {}, ...L.seats.map((seat) => {
      const me = seat.key === L.you;
      const civ = seat.civ && CIVS[seat.civ];
      return h('div.lb-seat', {},
        civ ? portrait(civ.id, 42) : h('span.lb-unknown', {}, icon('dice', 23)),
        h('div.cv-grow', {}, h('b', {}, seat.name), h('small', {}, [me && 'You', L.host === seat.key && 'Host', seat.bot && 'Bot', !seat.here && 'Away'].filter(Boolean).join(' · '))),
        seat.bot && host ? opponent(seat, L.seats, send) : me ? h('button.cv-btn', { onclick: () => switchTab('Civilization') }, civ ? civ.name : 'Choose leader', icon('forward', 14)) : h('span', {}, civ ? civ.name : 'Random'),
        L.teams && seatTeam(seat, host || me, send),
      );
    })),
    (people > 1 || chatSaid()) && lobbyChat(),
  );
}

function setup(L: LobbyView, send: Send, links: GameLinks | null) {
  const host = L.host === L.you;
  const leader = L.seats.find((seat) => seat.key === L.you)?.civ;
  const humans = L.seats.filter((seat) => !seat.bot && seat.here).length;
  const messages = tab === 'Players' ? 0 : unreadMessages();
  const spectator = !L.seats.some((seat) => seat.key === L.you);
  const s = L.settings;
  const scenario = scenarioOf(s);
  const stuck = L.teams && lobbySides(L.seats) < 2;
  const tabButton = (name: Tab, glyph: string, suffix?: string) =>
    h(`button.lb-tab${name === tab ? '.on' : ''}`, { 'data-focus': `tab-${name}`, 'aria-pressed': String(name === tab), onclick: () => switchTab(name) },
      icon(glyph, 19), name, suffix && h('small', {}, suffix),
      name === 'Players' && messages > 0 && h('span.lb-unread', { 'aria-label': `${messages} unread chat messages` }, String(Math.min(messages, 99))));
  return backdrop('lb-inner',
    h('div.lb-shell', {},
      h('div.lb-head', {},
        links && h('button.lb-back', { onclick: () => rooms()?.go(null), 'aria-label': 'Back to main menu' }, icon('back', 18), h('span', {}, 'Back')),
        h('h2.cv-grow', {}, 'Game setup'),
        links ? h('button.cv-btn.lb-copy', { onclick: () => copyGameLink(), title: 'Copy the invite link to this game' }, icon('people', 18), 'Invite friends')
          : h('button.cv-btn', { onclick: () => showPage('saves') }, icon('archive', 16), 'Saved games'),
      ),
      h('nav.lb-tabs', { 'aria-label': 'Game setup' },
        tabButton('Civilization', 'crown'), tabButton('World', 'globe'), tabButton('Rules', 'scroll'),
        tabButton('Players', 'people', humans > 1 ? `${humans} online` : String(L.seats.length)),
      ),
      tab === 'Civilization' ? leaders(L, send) : tab === 'World' ? world(L, host, send) : tab === 'Rules' ? rules(L, host, send) : players(L, host, send),
      h('div.lb-foot', {},
        leader ? emblemEl(leader, 38) : icon('dice', 28, 'var(--gold)'),
        h('div.cv-grow', {},
          h('b', {}, spectator ? 'Watching · All seats taken' : leader ? CIVS[leader].name : 'Random civilization', scenario && `  ·  ${scenario.name}`),
          h('small', {}, `${MAP_SIZES[s.size].name} ${MAP_TYPE_NAMES[s.type]}  ·  ${SPEED_NAMES[s.speed]}  ·  ${DIFFICULTIES[difficultyOf(s)].name}  ·  ${L.seats.length} players`),
        ),
        host ? stuck ? h('button.cv-btn', { onclick: () => switchTab('Players') }, 'Set up two teams', icon('forward', 16))
          : h('button.cv-btn.gold.lb-begin', { onclick: () => send({ a: 'start' }) }, 'Begin', icon('forward', 18))
          : h('span.cv-muted', {}, 'Waiting for host…'),
      ),
    ),
  );
}

function loading(L: LobbyView | null) {
  const s = L?.settings;
  const percent = Math.round((L?.progress ?? 0) * 100);
  return backdrop('lb-load',
    h('div.lb-loading', { role: 'status' }, seal(),
      h('h2', {}, !L ? 'Blockilization' : L.phase === 'building' ? 'Shaping your world' : 'Entering the world'),
      h('div.lb-progress', {}, h('i', { style: `width:${percent}%` })),
      s ? h('div', {}, `${MAP_SIZES[s.size].name} ${MAP_TYPE_NAMES[s.type]}  ·  ${ERA_NAMES[ERAS[startEraOf(s)]]}`) : h('div', {}, 'Connecting…'),
    ),
  );
}

export function renderLobby(L: LobbyView | null, send: Send, links: GameLinks | null) {
  if (!L || L.phase !== 'lobby') return loading(L);
  if (store.panel === 'pedia') return backdrop('lb-inner');
  if (page === 'guide') return guide();
  if (page !== 'home') return library(L, send, links);
  if (links && rooms()?.current === 'public') return home(L, links);
  return setup(L, send, links);
}
