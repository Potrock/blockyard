import type { GameContext as Game } from '@platform';
import { matchHud } from '@platform/kits';
import { allBallers, type Match } from './match';

export function defineHud(game: Game) {
  const display = matchHud(game, 'jam', { boost: 'jam.turbo', accent: '#ffbd38' });
  return {
    reset: display.reset,
    clear: display.clear,
    show(m: Match) {
      const [a, b] = m.teams;
      const holder = m.ball.mode === 'held' ? m.ball.holder : null;
      const poss = holder ? holder.team.index : -1;
      display.score({
        a,
        b,
        possession: poss,
        period: m.quarter <= 4 ? 'Q' + m.quarter : 'OT',
        clock: m.clock,
        detail: 'SHOT ' + Math.max(0, Math.ceil(m.shotClock)),
        warning: m.shotClock <= 5 && m.phase === 'live',
      });
      const roster = allBallers(m);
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
          name: `#${x.jerseyNumber}  ${x.player.name}`,
          color: x.team.def.color,
          values: [x.team.def.abbr, x.pts, x.reb, x.ast, x.stl, x.blk, x.dunks],
        }));
        game.hud.scoreboard({
          title: `${a.def.city} ${a.def.name} ${a.score} · ${b.score} ${b.def.city} ${b.def.name}`,
          columns: ['Team', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'DNK'],
          rows,
          show: m.phase === 'over',
        });
      }
    },
  };
}
