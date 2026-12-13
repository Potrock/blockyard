import { deepStrictEqual, equal, match, throws } from 'node:assert/strict';
import type { GameContext, Player } from '@platform';
import { matchHud } from '@platform/kits';
export default function scoreboard() {
  const calls: { id: string; data: Record<string, unknown> }[] = [];
  const defs = new Map<string, string>();
  const clock = { now: 4.22 };
  const hud = {
    define(id: string, view: { html: string }) {
      defs.set(id, view.html);
    },
    widget(id: string, data: Record<string, unknown>) {
      calls.push({ id, data });
    },
    widgetHandle(id: string) {
      return {
        remove() {
          calls.push({ id, data: { removed: true } });
        },
      };
    },
  };
  const game = { hud, clock } as unknown as GameContext;
  const player = { hud } as unknown as Player;
  throws(() => matchHud(game, 'bad', { boost: '_bad' }));
  equal(defs.size, 0);
  const board = matchHud(game, 'cup', { boost: 'race.turbo', charge: 'race.leap' });
  match(defs.get('cup-turbo')!, /\$ability\.race\.leap/);
  match(defs.get('cup-turbo')!, /\$ability\.race\.turbo/);
  const a = { def: { abbr: 'HO', color: '#4927ac', trim: '#ffa342' }, score: 2 };
  const b = { def: { abbr: 'AW', color: '#12345c', trim: '#bcd012' }, score: 1 };
  const score = { a, b, clock: 59.4, period: 'P2' };
  board.score(score);
  board.score({ ...score, clock: 59.04 });
  equal(calls.length, 1);
  equal(calls[0].data.clock, '1:00');
  a.score++;
  b.def.abbr = 'BY';
  board.score(score);
  equal(calls.length, 2);
  deepStrictEqual(calls[0].data.a, { ...a.def, score: 2 });
  deepStrictEqual(calls[1].data.b, { ...b.def, score: 1 });
  board.score({ ...score, clock: -0.01, warning: true, possession: 0 });
  equal(calls.at(-1)!.data.clock, '0:00');
  equal(calls.at(-1)!.data.poss, 0);
  equal(calls.at(-1)!.data.warning, 'warn');
  board.score({ ...score, clock: 'OT' });
  equal(calls.at(-1)!.data.clock, 'OT');
  equal(board.boxDue(false), true);
  equal(board.boxDue(false), false);
  clock.now += 1;
  equal(board.boxDue(false), true);
  equal(board.boxDue(true), true);
  board.reset();
  equal(board.boxDue(true), true);
  board.score({ ...score, clock: 'OT' });
  equal(calls.length, 5);
  board.boost(player, true);
  board.clear(player);
  deepStrictEqual(calls.slice(-2), [
    { id: 'cup-turbo', data: { fire: 'on' } },
    { id: 'cup-turbo', data: { removed: true } },
  ]);
}
