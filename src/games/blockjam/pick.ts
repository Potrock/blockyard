import { defineTeamPicker, type TeamPickerActions } from '@platform/kits';
import type { GameContext as Game, Player } from '@platform';
import { LEVEL_ORDER, LEVELS, type LevelId } from './levels';
import { hasPeople, type Match, type Team } from './match';
import { TEAMS, type TeamDef } from './teams';

/**
 * The team screen (M, and as a person comes in): the four teams as jerseys, who's on the two
 * playing now (people, bots, you), and the bots' level. Picking a team in the game joins it (a bot
 * gives way); picking one that isn't takes over a side nobody else plays on, in its colours. The
 * first person in starts a new game for their team. "Just watch" leaves the floor to the bots.
 */

export const PICK = 'jam-pick';

export function definePick(game: Game, on: TeamPickerActions) {
  defineTeamPicker(game, PICK, on);
}

/** What the screen shows a player: the teams as they stand, the level, where they are. */
export function pickData(m: Match, me: Player, opts: { watching: boolean; perTeam: number }) {
  const mine = m.teams.find((t) => t.ballers.some((b) => b.player === me));
  const people = (t: Team) => t.ballers.filter((b) => !b.player.bot && b.player !== me).length;
  /** A side someone else's not playing on (a team not in the game can take it over). */
  const free = m.teams.some((t) => !hasPeople(t) || (t === mine && people(t) === 0));
  // Nobody else playing: any pick starts a new game, each team with its own bench.
  const playing = m.teams.some((t) => t.ballers.some((b) => !b.player.bot && b.player !== me));
  const card = (def: TeamDef) => {
    if (!playing && !mine) {
      const roster = def.bench.slice(0, 2).map((x) => ({ name: x.name, kind: 'bot' }));
      return { id: def.id, city: def.city, name: def.name, abbr: def.abbr, color: def.color, trim: def.trim, shorts: def.shorts, tag: '', roster, state: 'in', go: 'PLAY' };
    }
    const t = m.teams.find((x) => x.def === def);
    const roster = t
      ? t.ballers.map((b) => ({ name: b.player === me ? 'You' : b.player.name, kind: b.player === me ? 'me' : b.player.bot ? 'bot' : 'person' }))
      : [{ name: 'On the bench', kind: 'none' }];
    let state: string;
    let go: string;
    if (t && t === mine) [state, go] = ['mine', 'YOUR TEAM'];
    else if (t && people(t) >= opts.perTeam) [state, go] = ['full', 'FULL'];
    else if (t) [state, go] = ['in', 'JOIN'];
    else if (free) [state, go] = ['bench', 'PLAY AS'];
    else [state, go] = ['locked', 'TAKEN'];
    return { id: def.id, city: def.city, name: def.name, abbr: def.abbr, color: def.color, trim: def.trim, shorts: def.shorts, tag: t ? (t.index === 0 ? 'HOME' : 'AWAY') : '', roster, state, go, disabled: state === 'full' || state === 'locked' };
  };
  const [a, b] = m.teams;
  const q = m.quarter <= 4 ? `Q${m.quarter}` : 'OT';
  return {
    live: playing || mine ? `${a.def.abbr} ${a.score} – ${b.score} ${b.def.abbr} · ${q}` : '2 v 2 · Basketball',
    teams: TEAMS.map(card),
    levels: LEVEL_ORDER.map((id: LevelId) => ({ id, name: LEVELS[id].name, blurb: LEVELS[id].blurb, selected: id === m.level, on: id === m.level ? 'on' : '' })),
    hint: mine ? 'M brings this back · Esc to play' : opts.watching ? 'Watching · pick a team to play' : 'Press Esc to join the next open team',
    watching: opts.watching ? 'on' : '',
  };
}
