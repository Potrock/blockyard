import { lobbySides, TEAMS, type LobbyAction, type LobbySeat, type LobbyView } from '../protocol';
import { KEEP_DISCARDED, roomCode, type GameMap, type SavedGame } from '../saves';
import { CIVS } from '../rules/civs';
import { BUILDINGS } from '../rules/buildings';
import { aName } from '../rules/core';
import { bestUnit, ERA_STARTS, SCENARIO_LIST, scenarioOf, startEraOf, startTechs, startWords } from '../rules/starts';
import { MAP_SIZES, mapTypeWord, SPEED_NAMES, SPEEDS, type MapSize, type MapType, type Settings, type Speed } from '../rules/state';
import { ERA_NAMES, ERAS } from '../rules/techs';
import { UNITS } from '../rules/units';
import { VICTORIES } from './concepts';
import { emblemEl, icon } from './icons';
import { openPedia } from './pedia';
import { ask, store, TEAM_COLORS } from './store';
import { h, tile, year, type El } from './ui';

/**
 * The lobby's setup beyond the map's size: what each map type and speed is like, the ways to win
 * (each on or off, and how it's won), the map's seed (the same seed and settings make the same
 * world; blank for a new one each game), and the teams.
 */

const MAP_TYPE_TEXT: Record<MapType, string> = {
  continents: 'Two or three great landmasses with sea between: room to grow before you meet your rivals across the water.',
  pangaea: 'One great landmass that everyone shares: neighbours from the start, and wars over land.',
  archipelago: 'Many islands, large and small: ships, the coast and the sea matter from the first turns.',
  fractal: 'Land of every shape and size, from islands to sprawling continents: no two worlds alike.',
  inland_sea: 'Land all round one great sea in the middle: armies march round it, fleets cross it.',
  highlands: 'Hills and mountains nearly everywhere, with lakes and valleys between: hard country to cross and to take, rich in production.',
  earth: 'The Earth as it is, its continents, ranges, deserts and great rivers. With true starting places, every civ begins where it really did.',
};

const SPEED_TEXT: Record<Speed, string> = {
  quick: 'Grow cities, build and research in two thirds of the standard time.',
  standard: 'The baseline for growth, production and research.',
  epic: 'Take 50% longer to build and research, giving units more time to explore.',
  marathon: 'Growth, construction and research take three times as long as on Standard.',
};

/**
 * The scenarios (`rules/starts.ts`): a card for each, lit when the game is it (the host picks one,
 * which sets the game up as it says, and picks it again for the settings without its twist); the
 * chosen one's story under them.
 */
export function scenarioCards(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void): El {
  const now = scenarioOf(L.settings);
  return h(
    'div',
    {},
    h(
      'div.lb-wins',
      {},
      ...SCENARIO_LIST.map((sc) => {
        const lit = now?.id === sc.id;
        return h(
          `button.lb-win${lit ? '.on' : ''}`,
          { onclick: isHost ? () => send({ a: 'scenario', id: lit ? null : sc.id }) : undefined, 'data-focus': `scenario-${sc.id}`, 'aria-pressed': String(lit), disabled: !isHost, title: isHost ? (lit ? 'Back to a game of your own settings' : `Set the game up as ${sc.name}`) : undefined },
          tile(sc.glyph, lit ? sc.color : '#3a4450', 34),
          h('div.cv-grow', {}, h('b', {}, sc.name), h('small', {}, sc.sub)),
          h('span.lb-check', {}, lit ? icon('check', 13) : null),
        );
      }),
    ),
    h('div.lb-how', {}, now ? `${now.text} ${L.settings.turnLimit} turns.` : 'Pick a scenario to set the world, era and victory conditions together. Select it again to remove its special rules.'),
  );
}

/** A start's army and the rest in words: "3 Settlers, 3 Workers, 4 Infantry, 2 Machine Guns..." (a civ's unique units aside). */
function startUnits(era: number, techs: string[]): string {
  const start = ERA_STARTS[era];
  const count = new Map<string, number>([['settler', start.settlers], ['worker', start.workers]]);
  for (const [role, n] of start.army) {
    const id = bestUnit('', techs, role);
    if (id) count.set(id, (count.get(id) ?? 0) + n);
  }
  const named = [...count].filter(([, n]) => n > 0).map(([id, n]) => (n === 1 ? aName(UNITS[id].name) : `${n} ${plural(UNITS[id].name)}`));
  return named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
}

/** A unit's name for more than one (Infantry stays Infantry, a Landsknecht's are Landsknechte aside). */
const plural = (name: string) => (/(Infantry|Armor|Artillery)$/.test(name) ? name : /man$/.test(name) ? name.replace(/man$/, 'men') : `${name}s`);

/** The era the game begins in (the host picks): a chip for each, and what a start in it brings. */
export function eraRow(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void): El {
  const s = L.settings;
  const now = startEraOf(s);
  const start = ERA_STARTS[now];
  const techs = startTechs({ startEra: now });
  const gold = Math.round(start.gold * SPEEDS[s.speed]);
  const buildings = start.buildings.map((b) => aName(BUILDINGS[b]?.name ?? b));
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  return h(
    'div',
    {},
    h(
      'div.row',
      {},
      h('label', {}, 'Starting era'),
      ...ERA_STARTS.map((_, era) => h(`button.chip${era === now ? '.on' : ''}`, { onclick: isHost ? () => send({ a: 'settings', startEra: era }) : undefined, disabled: !isHost && era !== now }, ERA_NAMES[ERAS[era]].replace(/ Era$/, ''))),
    ),
    h(
      'div.lb-desc',
      {},
      now === 0
        ? 'Start in 4000 BC with a Settler and a Warrior. Build your first city and explore the surrounding land.'
        : `Begin in ${ERA_NAMES[ERAS[now]].startsWith('Ren') ? 'the Renaissance' : `the ${ERA_NAMES[ERAS[now]]}`}, in ${year(1, start.calendar)}, knowing every tech before it (${techs.length}): ${startUnits(now, techs)}, with ${gold} gold${start.policies ? ` and culture for ${start.policies} ${start.policies === 1 ? 'policy' : 'policies'}` : ''}. Every city is founded with ${start.pop ? `${start.pop + 1} citizens and ` : ''}${list(buildings)} standing, free of upkeep.`,
    ),
  );
}

/** A line under the map type's choices, and under the speed's. */
export const mapTypeText = (t: MapType) => h('div.lb-desc', {}, MAP_TYPE_TEXT[t]);
export const speedText = (s: Speed) => h('div.lb-desc', {}, SPEED_TEXT[s]);

/** The ways to win: a card for each, lit when it's on (the host turns them on and off). */
export function victoryCards(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void): El {
  const on = L.settings.victories;
  const count = Object.values(on).filter(Boolean).length;
  return h(
    'div',
    {},
    h(
      'div.lb-wins',
      {},
      ...VICTORIES.map((v) => {
        const key = v.id as keyof Settings['victories'];
        const lit = on[key];
        return h(
          `button.lb-win${lit ? '.on' : ''}`,
          { onclick: isHost ? () => send({ a: 'victories', victories: { [key]: !lit } }) : undefined, 'data-focus': `win-${key}`, 'aria-pressed': String(lit), disabled: !isHost, title: isHost ? (lit ? 'Turn this way to win off' : 'Turn this way to win on') : undefined },
          tile(v.glyph, lit ? v.color : '#3a4450', 34),
          h('div.cv-grow', {}, h('b', {}, v.name), h('small', {}, key === 'score' ? `Highest score at turn ${L.settings.turnLimit}` : v.sub)),
          h('span.lb-check', {}, lit ? icon('check', 13) : null),
        );
      }),
    ),
    h(
      'div.lb-how',
      {},
      count ? `${count} way${count === 1 ? '' : 's'} to win.` : 'All victory conditions are off. Play as long as you like.',
      ' ',
      h('button.pd-inline', { onclick: () => openPedia('concept:basics') }, 'How to play'),
    ),
  );
}

/** The map's seed: the host can set one (blank: a new world each game); everyone sees it. */
export function seedRow(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void): El {
  const shown = L.seed === null ? '' : String(L.seed);
  const field = h('input.cv-input.lb-seed', { value: shown, 'aria-label': 'Map seed', placeholder: 'Random', inputmode: 'numeric', maxlength: '10', disabled: !isHost }) as HTMLInputElement;
  // Digits only (or nothing, for a new world each game); anything else puts back what it was.
  const commit = () => {
    const typed = field.value.trim();
    if (!typed) send({ a: 'seed', seed: null });
    else if (/^\d+$/.test(typed) && Number(typed) < 2 ** 31) {
      field.value = String(Number(typed));
      send({ a: 'seed', seed: Number(typed) });
    } else field.value = shown;
  };
  field.addEventListener('change', commit);
  field.addEventListener('keydown', (e) => e.key === 'Enter' && field.blur());
  return h(
    'div.row',
    {},
    h('label', {}, 'Map seed'),
    field,
    isHost && L.seed !== null && h('button.cv-btn.small', { onclick: () => send({ a: 'seed', seed: null }) }, 'New world each game'),
    h('small.cv-muted', {}, 'The same seed and settings make the same world.'),
  );
}

/** A team's small mark: its number on its colour. */
export const teamMark = (team: number) => h('span.lb-team', { style: `background:${TEAM_COLORS[team] ?? '#555'}`, title: `Team ${team + 1}` }, String(team + 1));

/** Teams, Civilization V's: on or off (the host), set up at once (the host), and what teams mean; and a word when there aren't two sides. */
export function teamsRow(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void): El {
  const preset = (label: string, preset: 'people' | 'pairs' | 'none', title: string) => h('button.cv-btn.small', { onclick: () => send({ a: 'teamPreset', preset }), title }, label);
  return h(
    'div',
    {},
    h(
      'div.row',
      {},
      h('label', {}, 'Teams'),
      h(`button.chip${L.teams ? '' : '.on'}`, { onclick: isHost ? () => send({ a: 'teams', on: false }) : undefined, disabled: !isHost && L.teams }, 'Every civ for itself'),
      h(`button.chip${L.teams ? '.on' : ''}`, { onclick: isHost ? () => send({ a: 'teams', on: true }) : undefined, disabled: !isHost && !L.teams }, 'Teams'),
      L.teams && isHost && preset('People vs bots', 'people', 'The people on one team, the bots on the other'),
      L.teams && isHost && preset('Each with a bot', 'pairs', 'Each person on a team with a bot (the other bots in twos)'),
    ),
    L.teams &&
      h(
        'div.lb-desc',
        {},
        lobbySides(L.seats) < 2
          ? h('b', { style: 'color:#ff8a7a' }, 'Everyone is on one team: put someone on another to begin. ')
          : null,
        'Teammates are at peace for good, see what each other sees, go to war and make peace together, and win together. Pick each seat’s team by its number (yours, or anyone’s as the host).',
      ),
  );
}

/** A seat's team, as numbers to pick from (none: –); only the marked one shown to someone who can't change it. */
export function seatTeam(seat: LobbySeat, canPick: boolean, send: (a: LobbyAction) => void): El {
  const now = typeof seat.team === 'number' ? seat.team : null;
  if (!canPick) return now === null ? h('span.lb-team.none', { title: 'On no team' }, '–') : teamMark(now);
  const pick = (team: number | null) =>
    h(`button.lb-team${team === now ? '.on' : ''}${team === null ? '.none' : ''}`, { onclick: () => send({ a: 'team', seat: seat.key, team }), style: team === null ? '' : `background:${TEAM_COLORS[team]}`, title: team === null ? 'No team' : `Team ${team + 1}` }, team === null ? '–' : String(team + 1));
  return h('span.lb-teams', {}, pick(null), ...Array.from({ length: TEAMS }, (_, t) => pick(t)));
}

/** When a game was last played, in a few words. */
function playedWhen(at: string): string {
  const mins = (Date.now() - Date.parse(at)) / 60000;
  if (!(mins >= 0)) return '';
  if (mins < 1) return 'played just now';
  if (mins < 60) return `played ${Math.floor(mins)} min ago`;
  if (mins < 60 * 24) return `played ${Math.round(mins / 60)} h ago`;
  return `played ${new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

/** A game's map in a few words, to tell one's games apart: "Small continents, quick" (Standard speed unsaid), after its scenario or later era ("Cold War, small continents"). */
function mapWords(m: GameMap | undefined): string {
  const size = MAP_SIZES[m?.size as MapSize]?.name;
  const type = m && m.type in MAP_TYPE_TEXT ? mapTypeWord(m.type as MapType) : null;
  if (!size || !type) return '';
  const speed = m!.speed !== 'standard' ? SPEED_NAMES[m!.speed as Speed]?.toLowerCase() : null;
  const start = startWords(m!);
  return `${start ? `${start}, ${size.toLowerCase()}` : size} ${type}${speed ? `, ${speed}` : ''}`;
}

/** Who else is in a game and whether they're playing it now: "Bob is playing now", "with Bob and Cat", "you and the bots". */
function whoWords(g: SavedGame): string {
  const and = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
  if (g.live && g.playing.length) return `${and(g.playing)} ${g.playing.length > 1 ? 'are' : 'is'} playing now`;
  return g.with.length ? `with ${and(g.with)}` : 'you and the bots';
}

/** Going to a game at its own address, and copying its link (none on a platform whose screens can't go to another room). */
export interface GameLinks {
  open(g: SavedGame): void;
  copy(g: SavedGame): void;
}

/**
 * The games a person has a seat in, to go back to: each with their civ in it, which turn it's at, who
 * else is in it and when it was last played (or that it's being played now). Each is played at an
 * address of its own: Play goes there (Join, while it's being played), and its link brings friends.
 * Anyone in one can take it back to the start of an earlier turn while nobody's playing it (its
 * backups), or discard it: off their list, the others' still, for a week to bring back. (On a
 * platform whose screens can't go to another room, the host carries a game on here instead.)
 */
export function savedGamesBox(L: LobbyView, isHost: boolean, send: (a: LobbyAction) => void, links: GameLinks | null): El | null {
  const games = (L.saves ?? []).filter((g) => !g.discarded);
  if (!games.length) return null;
  const discard = (g: SavedGame) =>
    ask(
      g.with.length
        ? `Take this game off your list (turn ${g.turn}, with ${g.with.join(', ')})? They can play on without you, and you can bring it back from Discarded for a week.`
        : `Discard this game (turn ${g.turn})? You can bring it back from Discarded for a week; then it’s gone.`,
      'Discard',
      () => send({ a: 'discard', id: g.id }),
    );
  const restore = (g: SavedGame, turn: number) =>
    ask(`Take this game back to the start of turn ${turn}? Everything played since is lost${g.with.length ? ', for everyone in it: they’re told who did' : ''}.`, `Back to turn ${turn}`, () => {
      turnsOf = null;
      send({ a: 'restore', id: g.id, turn });
    });
  const toggleTurns = (g: SavedGame) => {
    turnsOf = turnsOf === g.id ? null : g.id;
    store.changed++;
  };
  return h(
    'div.lb-saves',
    {},
    ...games.flatMap((g) => {
      const civ = g.civ ? CIVS[g.civ] : null;
      // (Taken back only while nobody's playing it.)
      const earlier = g.backups.length > 0 && !g.live;
      const row = h(
        `div.lb-save${g.live ? '.live' : ''}`,
        {},
        civ ? emblemEl(civ.id, 26) : h('span.lb-nociv.small', {}, '?'),
        h(
          'div.cv-grow',
          {},
          h('b', {}, `Turn ${g.turn}${civ ? ` · ${civ.name}` : ''}`),
          h('small.cv-muted', {}, [whoWords(g), mapWords(g.map), g.live ? (g.playing.length ? '' : 'being played now') : playedWhen(g.at)].filter(Boolean).join(' · ')),
        ),
        links && h('button.cv-btn.gold.small', { onclick: () => links.open(g), title: g.live ? 'Join the others playing it' : 'Go to this game' }, g.live ? 'Join' : 'Play'),
        // (A game from before games had addresses has none until it's opened.)
        links && roomCode(g.id) && h('button.cv-btn.small', { onclick: () => links.copy(g), title: 'Copy the link to this game, for friends to join you' }, 'Copy link'),
        !links && isHost && !g.live && h('button.cv-btn.gold.small', { onclick: () => send({ a: 'resume', id: g.id }) }, 'Carry on'),
        !links && !isHost && h('small.cv-muted', {}, 'The host can carry it on'),
        earlier && h('button.cv-btn.small', { onclick: () => toggleTurns(g), title: 'Take the game back to the start of an earlier turn' }, turnsOf === g.id ? 'Hide turns' : 'Earlier turns'),
        h('button.cv-btn.small', { onclick: () => discard(g), title: g.with.length ? 'Take this game off your list: the others play on' : 'Discard this game (for a week you can bring it back)' }, 'Discard'),
      );
      if (!earlier || turnsOf !== g.id) return [row];
      return [
        row,
        h(
          'div.lb-turns',
          {},
          h('small.cv-muted', {}, 'Back to the start of'),
          ...g.backups.map((t) => h('button.cv-btn.small', { onclick: () => restore(g, t), title: t === g.turn ? 'This turn, as it began' : `${g.turn - t} turn${g.turn - t === 1 ? '' : 's'} back` }, `Turn ${t}`)),
        ),
      ];
    }),
  );
}

/** The game whose earlier turns are shown, under its row (its id). */
let turnsOf: string | null = null;

/** The games a person has discarded this last week, to bring back to their list (then they're gone from it). */
export function discardedBox(L: LobbyView, send: (a: LobbyAction) => void): El | null {
  const gone = (L.saves ?? []).filter((g) => g.discarded);
  if (!gone.length) return null;
  const until = (at: string) => new Date(Date.parse(at) + KEEP_DISCARDED).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return h(
    'div.lb-saves',
    {},
    h('div.cv-label.sect', {}, 'Discarded'),
    ...gone.map((g) => {
      const civ = g.civ ? CIVS[g.civ] : null;
      return h(
        'div.lb-save.gone',
        {},
        civ ? emblemEl(civ.id, 26) : h('span.lb-nociv.small', {}, '?'),
        h('div.cv-grow', {}, h('b', {}, `Turn ${g.turn}${civ ? ` · ${civ.name}` : ''}`), h('small.cv-muted', {}, [g.with.length ? `with ${g.with.join(', ')}` : 'you and the bots', mapWords(g.map), `bring it back by ${until(g.discarded!)}`].filter(Boolean).join(' · '))),
        h('button.cv-btn.small', { onclick: () => send({ a: 'keep', id: g.id }), title: 'Back on your list of games' }, 'Bring back'),
      );
    }),
  );
}
