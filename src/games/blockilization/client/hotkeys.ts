import { MAP_SIZES, mapTypeWord, SPEED_NAMES } from '../rules/state';
import { openCongress } from './congress';
import { emblemEl, icon, svg } from './icons';
import { openPedia } from './pedia';
import { openOverview } from './overview';
import { togglePins } from './pins';
import { prefs, setPrefs, TOPIC_NAMES, type Pace, type UiSize } from './prefs';
import { isMuted, toggleMute } from './sound';
import { ask, store } from './store';
import { canOpenPlatformMenu, copyGameLink, h, openPlatformMenu, rooms, setLook, setTips, tell, tile, tipsOn, togglePanel, type El } from './ui';

/**
 * Every keyboard shortcut, listed (? shows them: `input.ts` does what they say), and the game's menu
 * (Escape with nothing open, or the top bar's ☰): the Civilopedia, the overviews, the shortcuts, sound
 * and the advisor's tips, this game's settings, and leaving.
 */

/** The shortcuts, by what they're for: the keys (as shown) and what they do. */
export const HOTKEYS: [group: string, keys: [string[], string][]][] = [
  [
    'The turn',
    [
      [['Enter'], 'End or undo your turn, or confirm a prompt'],
      [['Space', '.'], 'Next unit that needs orders'],
      [[','], 'The one before'],
    ],
  ],
  [
    'The selected unit',
    [
      [['F'], 'Fortify (sleep, for those that can’t)'],
      [['Z'], 'Sleep until woken'],
      [['X'], 'Skip this turn'],
      [['E'], 'Start or stop automatic work or exploration'],
      [['B'], 'Found a city (a Settler)'],
      [['U'], 'Upgrade'],
      [['Delete'], 'Disband (or Backspace)'],
      [['C'], 'Centre on it (or on your capital)'],
      [['Right-click'], 'Move or attack'],
      [['Shift', 'Click'], 'Add another unit (its flag) to a group, sent together'],
      [['Shift', 'Drag'], 'Gather the soldiers in a box into a group'],
      [['Esc'], 'Deselect'],
    ],
  ],
  [
    'The map',
    [
      [['W', 'A', 'S', 'D'], 'Move the view (or the arrows, or drag)'],
      [['+', '−'], 'Zoom (or the wheel)'],
      [['G'], 'World map and city shortcuts'],
      [['Y'], 'See what each tile yields'],
      [['L'], 'The next lens (yields, city sites, resources, religion, borders)'],
      [['Right-click'], 'Pin a tile when no unit is selected. On touch screens, hold the tile and tap Pin.'],
      [['H'], 'Hide or show the interface'],
      [['Alt', 'Click'], 'Ping a tile for the players in your chat'],
    ],
  ],
  [
    'Panels',
    [
      [['T', 'F6'], 'Technology tree'],
      [['P'], 'Social policies'],
      [['R'], 'Religion'],
      [['F4'], 'Diplomacy'],
      [['O'], 'Empire report'],
      [['F2'], 'City overview'],
      [['F3'], 'Unit overview'],
      [['F9'], 'Demographics'],
      [['N', 'F7'], 'Notifications'],
      [['V', 'F8'], 'Victory progress'],
      [['F1'], 'Open the Civilopedia for the item under your pointer'],
      [['M'], 'Chat with everyone, your team or one leader. Enter sends and Esc closes.'],
      [['?'], 'These shortcuts'],
      [['Esc'], 'Close a panel or open the menu'],
    ],
  ],
];

export function renderHotkeys(): El {
  return h(
    'div.cv-diplo.cv-panel.hk-panel',
    {},
    h('button.cv-x', { onclick: () => togglePanel('keys'), html: svg('close', 15), title: 'Close (Esc)' }),
    h('div.cv-row', {}, tile('keyboard', '#3a5a7a', 40), h('div', {}, h('div.cv-h.big', {}, 'Keyboard shortcuts'), h('small.cv-muted', {}, 'Right-click anything with a picture to read about it in the Civilopedia.'))),
    h(
      'div.hk-groups.cv-scroll',
      {},
      ...HOTKEYS.map(([group, keys]) =>
        h('div.hk-group', {}, h('div.cv-label', {}, group), ...keys.map(([k, what]) => h('div.hk-row', {}, h('span.hk-keys', {}, ...k.map((x) => h('kbd', {}, x))), h('span', {}, what)))),
      ),
    ),
  );
}

/** Quick movement and combat's choices. */
const PACE_CHOICES: [Pace, string][] = [
  ['normal', 'Normal'],
  ['fast', 'Fast'],
  ['skip', 'Off'],
];

/** The interface's sizes against what suits the screen. */
const SIZE_CHOICES: [UiSize, string][] = [
  ['small', 'Small'],
  ['normal', 'Normal'],
  ['large', 'Large'],
  ['larger', 'Larger'],
];

/** A setting's row: its name and a chip for each choice, the one in force lit. */
function choice<T extends string>(label: string, values: [T, string][], now: T, set: (v: T) => void, title?: string): El {
  return h(
    'div.mn-choice',
    { title },
    h('span.cv-grow', {}, label),
    ...values.map(([value, name]) =>
      h(
        `button.cv-chip${value === now ? '.on' : ''}`,
        {
          'aria-pressed': String(value === now),
          'aria-label': `${label}, ${name}`,
          'data-focus': `setting-${label}-${value}`,
          onclick: () => {
            if (value === now) return;
            set(value);
            store.changed++;
          },
        },
        name,
      ),
    ),
  );
}

/** The platform's menu, from the game's: the game's closes behind it, so Resume goes back to the map. */
function platformMenu(pane: 'help' | 'settings') {
  store.panel = null;
  store.changed++;
  openPlatformMenu(pane);
}

type MenuPage = 'Play' | 'Settings' | 'Saves & rules';
let menuPage: MenuPage = 'Play';

/** The game's menu. */
export function renderMenu(): El {
  const L = store.lobby;
  const v = store.view;
  const s = L?.settings;
  if (!document.querySelector('.mn-panel')) menuPage = 'Play';
  const close = () => togglePanel('menu');
  const section = (name: MenuPage) => h(`button${menuPage === name ? '.on' : ''}`, {
    'aria-pressed': String(menuPage === name),
    'data-focus': `menu-${name}`,
    onclick: () => { menuPage = name; store.changed++; },
  }, name);
  const item = (glyph: string, label: string, act: () => void, keys?: string, cls = '') =>
    h(`button.mn-item${cls}`, { onclick: act }, icon(glyph, 17), h('span.cv-grow', {}, label), keys && h('kbd', {}, keys));
  const on = Object.entries(s?.victories ?? {})
    .filter(([, x]) => x)
    .map(([k]) => k === 'diplomatic' ? 'diplomacy' : k);
  return h(
    'div.cv-diplo.cv-panel.mn-panel',
    {},
    h('button.cv-x', { onclick: close, html: svg('close', 15), title: 'Close (Esc)' }),
    h('div.cv-row', {}, v ? emblemEl(v.self.civ, 40) : tile('menu', '#3a5a7a', 40), h('div', {}, h('div.cv-h.big', {}, 'Blockilization'), h('small.cv-muted', {}, v ? `Turn ${v.turn}` : ''))),
    h('nav.mn-tabs', { 'aria-label': 'Game menu' }, section('Play'), section('Settings'), section('Saves & rules')),
    menuPage === 'Play' && h('div.mn-items.cv-scroll', {},
      item('play', 'Resume', close, 'Esc', '.gold'),
      item('chart', 'Empire report', () => openOverview('empire'), 'O'),
      item('globe', 'World map', () => togglePanel('atlas'), 'G'),
      item('bell', 'Notifications', () => togglePanel('notes'), 'N'),
      item('pin', 'Map pins', () => (close(), togglePins(true))),
      // Small screens move the less frequent actions here from the top bar.
      item('faith', 'Religion', () => togglePanel('religion'), 'R', '.fold'),
      item('trade', 'Trade routes & spies', () => togglePanel('espionage'), undefined, '.fold'),
      item('golden', 'Victory', () => togglePanel('victory'), 'V', '.fold'),
      v?.congress && item('vote', 'World Congress', () => openCongress(), undefined, '.fold'),
      item('book', 'Civilopedia', () => openPedia(), 'F1'),
      item('trophy', 'How to win', () => togglePanel('win')),
      item('keyboard', 'Keyboard shortcuts', () => togglePanel('keys'), '?'),
      canOpenPlatformMenu() && item('info', 'Platform help', () => platformMenu('help')),
      rooms() && rooms()!.current !== 'public' && item('people', 'Invite friends', () => (close(), copyGameLink())),
      rooms() && item('archive', 'Your games', () => ask('Return to the title screen? Your game will be saved.', 'Your games', () => rooms()!.go(null), false)),
      item('close', 'Leave game', () => ask('Leave Blockilization? Your civilization will be saved.', 'Leave', () => tell('exit', null)), undefined, '.danger'),
    ),
    menuPage === 'Settings' && h('div.mn-options.cv-scroll', {},
      h(
        'div.mn-settings',
        {},
        h('div.cv-label', {}, 'Gameplay'),
        choice('Sound', [['on', 'On'], ['off', 'Off']], isMuted() ? 'off' : 'on', () => toggleMute()),
        choice('Advisor’s tips', [['on', 'On'], ['off', 'Off']], tipsOn() ? 'on' : 'off', (x) => setTips(x === 'on'), 'Turning tips back on resets them'),
        choice('After a move', [['next', 'Next unit'], ['stay', 'Stay']], prefs.autoNext ? 'next' : 'stay', (x) => setPrefs({ autoNext: x === 'next' }), 'Select the next unit waiting for orders once one has moved'),
        choice('Unit movement', PACE_CHOICES, prefs.moves, (x) => setPrefs({ moves: x }), 'Choose how fast units move across the map'),
        choice('Combat', PACE_CHOICES, prefs.combat, (x) => setPrefs({ combat: x }), 'Choose how fast battles play out'),
        choice('Interface size', SIZE_CHOICES, prefs.uiSize, (x) => setLook({ uiSize: x }), 'Scale the interface and map labels to 90%, 100%, 115% or 130%'),
        choice('Colours', [['standard', 'Standard'], ['colourblind', 'Colour-blind']], prefs.palette, (x) => setLook({ palette: x }), 'Use blue and orange for positive and negative values'),
      ),
      h(
        'div.mn-settings',
        {},
        h('div.cv-label', {}, 'Notifications'),
        h('small.cv-muted', {}, 'Quiet updates stay in Notifications. Required decisions always appear.'),
        ...TOPIC_NAMES.map(([topic, name]) =>
          choice(name, [['on', 'Show'], ['off', 'Quiet']], prefs.quiet.includes(topic) ? 'off' : 'on', (x) => setPrefs({ quiet: x === 'off' ? [...prefs.quiet, topic] : prefs.quiet.filter((t) => t !== topic) })),
        ),
      ),
      canOpenPlatformMenu() && item('gear', 'Platform settings', () => platformMenu('settings')),
    ),
    menuPage === 'Saves & rules' && h('div.mn-history.cv-scroll', {},
      !v?.autosaves?.length && h('div.cv-muted', {}, 'Games save automatically. Restoring earlier turns is available in solo games.'),
      !!v?.autosaves?.length &&
        h(
          'div.mn-settings',
          {},
          h('div.cv-label', {}, 'Restore an earlier turn'),
          h(
            'div.mn-saves',
            {},
            ...v.autosaves.map((turn) =>
              h(
                'button.cv-btn.small',
                { onclick: () => ask(`Go back to the start of turn ${turn}? Everything since is lost.`, `Reload turn ${turn}`, () => tell('reload', { turn })), title: turn === v.turn ? 'This turn as it began' : `${v.turn - turn} turn${v.turn - turn === 1 ? '' : 's'} back` },
                icon('turn', 13),
                turn === v.turn ? `Turn ${turn} (this one)` : `Turn ${turn}`,
              ),
            ),
          ),
          h('small.cv-muted', {}, 'These saves capture the start of each turn in solo games.'),
        ),
      s &&
        h(
          'div.mn-settings',
          {},
          h('div.cv-label', {}, 'This game'),
          h(
            'div.mn-facts',
            {},
            h('span', {}, `${MAP_SIZES[s.size].name} ${mapTypeWord(s.type)} map`),
            // (The map's own word: a game saved before worlds wrapped is flat, whatever the lobby says now.)
            h('span', {}, (store.grid?.wrap ?? s.wrap !== false) ? 'The world wraps' : 'The world has edges'),
            h('span', {}, `${SPEED_NAMES[s.speed]} speed`),
            s.victories.score && h('span', {}, `${s.turnLimit} turns`),
            h('span', {}, s.dynamicTimer ? 'Dynamic turn timer' : s.timer ? `${s.timer / 60} min turns` : 'No turn timer'),
            h('span', {}, s.hybridTurns === false ? 'Wars played all at once' : 'People at war take turns'),
            h('span', {}, `${s.cityStates || 'No'} city-states`),
            h('span', {}, s.barbarians ? 'Barbarians' : 'No barbarians'),
            h('span', {}, s.disasters ? 'Disasters' : 'No disasters'),
            L?.seed !== null && L?.seed !== undefined && h('span', { title: 'The same seed (and settings) makes the same map' }, `Map seed ${L.seed}`),
          ),
          h('small.cv-muted', {}, on.length ? `Win by ${new Intl.ListFormat('en', { type: 'disjunction' }).format(on)}.` : 'All victory conditions are off. Play as long as you like.'),
        ),
    ),
  );
}

export const HOTKEYS_CSS = `
.hk-panel { width: min(760px, 96vw); }
.hk-groups { columns: 2 300px; column-gap: 26px; padding: 4px 2px; }
.hk-group { display: flex; flex-direction: column; gap: 4px; break-inside: avoid; margin-bottom: 16px; }
.hk-group .cv-label { margin-bottom: 2px; }
.hk-row { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
.hk-keys { display: inline-flex; gap: 3px; width: 112px; flex: none; justify-content: flex-end; }
.cv-root kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 22px; padding: 0 6px; border-radius: 6px; font: 700 11px/1 'Inter', system-ui, sans-serif; color: var(--text); background: linear-gradient(180deg, rgba(255,255,255,.14), rgba(255,255,255,.06)); border: 1px solid rgba(255,255,255,.16); box-shadow: 0 2px 0 rgba(0,0,0,.4); white-space: nowrap; }
.mn-panel { width: min(740px, 96vw); padding: 22px; gap: 16px; overflow: hidden; }
.mn-panel > .cv-row { margin-right: 42px; }
.mn-tabs { flex: none; display: flex; align-items: stretch; border-bottom: 1px solid var(--line); }
.mn-tabs button { flex: 1; min-height: 43px; font-size: 14px; font-weight: 650; color: var(--muted); border-radius: 7px 7px 0 0; }
.mn-tabs button.on { color: var(--gold); background: #fae7bb0a; box-shadow: inset 0 -2px var(--gold); }
.mn-tabs button:hover { background: #d3e6f10f; }
.mn-items, .mn-options, .mn-history { display: grid; gap: 8px; min-height: 0; padding: 3px; }
.mn-items { grid-template-columns: repeat(2, minmax(0,1fr)); }
.mn-item { display: flex; align-items: center; gap: 12px; padding: 13px 15px; border-radius: 9px; text-align: left; font-size: 14px; line-height: 1.35; font-weight: 600; background: #c2d8eb0b; border: 1px solid var(--line); }
.mn-item .cv-i { color: #a7c6d4; flex: none; }
.mn-item:hover { background: #c5e4f716; border-color: #aad6e144; }
.mn-item.gold { background: var(--gold-fill); color: #201b12; border-color: #ffe7b4; grid-column: 1 / -1; font-weight: 750; }
.mn-item.gold:hover { filter: brightness(1.06); }
.mn-item.gold .cv-i, .mn-item.danger .cv-i { color: inherit; }
.mn-item.gold kbd { color: #1b1407; background: #ffffff55; border-color: #0002; box-shadow: none; }
.mn-item.danger { color: #ffc2bb; }
.mn-options, .mn-history { gap: 17px; }
.mn-settings { display: flex; flex-direction: column; gap: 8px; }
.mn-settings + .mn-settings { padding-top: 16px; border-top: 1px solid var(--line); }
.mn-settings .cv-label { margin: 0; color: #f4d9a9; }
.mn-choice { display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 500; }
.mn-choice .cv-chip { cursor: pointer; font-size: 13px; font-weight: 600; padding: 6px 12px; border-radius: 7px; }
.mn-choice .cv-chip.on { background: #f5c8761a; border-color: #f5c87677; color: var(--gold); }
.mn-saves, .mn-facts { display: flex; flex-wrap: wrap; gap: 7px; }
.mn-facts span { padding: 6px 10px; border-radius: 7px; background: #d3e5ff0c; border: 1px solid var(--line); font-size: 12px; font-weight: 550; }
@media (max-width: 760px), (max-height: 520px) {
  .mn-panel { gap: 9px; width: min(650px, calc(100vw - 12px)); padding: 13px; }
  .mn-item { padding: 10px; font-size: 13px; gap: 8px; }
  .hk-keys { width: 90px; }
  .mn-item kbd { display: none; }
  .mn-tabs button { font-size: 13px; }
  .mn-choice .cv-chip { padding: 6px 9px; font-size: 12px; }
}
@media (max-width: 520px) {
  .mn-panel, .hk-panel { max-height: calc(100vh - var(--bar-bottom, 64px) - 16px); top: calc(50% + var(--bar-bottom, 64px) / 2); }
  .mn-panel .cv-h.big { font-size: 18px; }
  .mn-items { gap: 6px; }
  .mn-item { padding: 9px 8px; min-height: 44px; }
  .mn-tabs button { font-size: 12px; }
  .mn-choice { flex-wrap: wrap; }
  .mn-choice:has(.cv-chip:nth-of-type(4)) > span { flex-basis: 100%; }
}
@media (max-width: 355px) {
  .mn-panel { padding: 10px 8px; }
  .mn-item { font-size: 12px; }
  .mn-panel .cv-h.big { font-size: 16px; }
}
@media (pointer: coarse) {
  .mn-item kbd { display: none; }
  .mn-choice .cv-chip { min-height: 40px; }
}
`;
