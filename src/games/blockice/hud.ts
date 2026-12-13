import type { GameContext as Game } from '@platform';
import { matchHud } from '@platform/kits';
import { everyone, type Match } from './match';

export function defineHud(game: Game) {
  const display = matchHud(game, 'ice', { boost: 'skate.turbo', charge: 'skate.wind', accent: '#7fd0ff' });
  return {
    reset: display.reset,
    clear: display.clear,
    show(m: Match) {
      const [a, b] = m.teams;
      const holder = m.puck.mode === 'held' ? m.puck.holder : null;
      const poss = holder && !holder.goalie ? holder.team.index : -1;
      display.score({
        a,
        b,
        possession: poss,
        period: m.period <= 3 ? 'P' + m.period : 'OT',
        clock: m.period <= 3 ? m.clock : 'OT',
        detail: m.period <= 3 ? `SOG ${a.shots}–${b.shots}` : 'Next goal',
      });
      const roster = everyone(m);
      for (const x of roster) {
        if (x.player.bot) continue;
        const fire = x.fireMakes > 0 || x.streak >= 3;
        if (x.turboShown !== fire) {
          display.boost(x.player, fire);
          x.turboShown = fire;
        }
      }
      if (display.boxDue(m.phase === 'over')) {
        const rows = roster.map((x) => ({
          player: x.player,
          name: `#${x.jerseyNumber}  ${x.player.name}${x.goalie ? ' (G)' : ''}`,
          color: x.team.def.color,
          values: [x.team.def.abbr, x.g, x.a, x.g + x.a, x.sog, x.hits, x.stl, x.goalie ? x.saves : '–'],
        }));
        game.hud.scoreboard({
          title: `${a.def.city} ${a.def.name} ${a.score} · ${b.score} ${b.def.city} ${b.def.name}`,
          columns: ['Team', 'G', 'A', 'PTS', 'SOG', 'HITS', 'STL', 'SV'],
          rows,
          show: m.phase === 'over',
        });
      }
    },
  };
}
