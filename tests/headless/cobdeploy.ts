import type { ShooterBots } from '../../src/platform/kits';
import type { Client } from '../../src/platform/api/client';
import { throwables, thrownOn } from '../../src/platform/client-kits/items/throwable';
import { TEAMS } from '../../src/games/callofblocky/modes';
import { OUTFITS } from '../../src/games/callofblocky/art';
import { LETHALS } from '../../src/games/callofblocky/weapons';
import { fighterOf, match } from '../../src/games/callofblocky/match';
import { check, launch } from './_harness';

type Screen = {
  view: { name: string; data: { initial: boolean; slot: number; waiting: boolean; into: number; need: number } };
  sections: { entries: { label: string; onSelect: { $cb: number } }[] }[];
};

export default function cobdeploy() {
  const h = launch('callofblocky', { seed: 16 });
  h.step(1 / 30);
  const p = h.ctx.player;
  const f = fighterOf(p)!;
  const menu = h.find('hud', 'menu').at(-1)!;
  const options = () => (h.find('hud', 'menuUpdate').at(-1) ?? menu).args[1] as Screen;
  const send = (name: string, data: unknown) => {
    h.send({ t: 'game', name, data, player: p.id });
    h.step(1 / 30);
  };
  check(options().view.name === 'loadout' && options().view.data.initial, 'first deploy screen');
  check(options().view.data.into === 0 && options().view.data.need === 800, 'entry progress uses the current level');
  send('loadout.ready', null);
  check(p.spectating && p.frozen, 'staged while choosing');
  h.run(12, { dt: 1 / 30 });
  check([...match.fighters.values()].every((v) => !v.kills && !v.deaths), 'bots wait while the only human chooses a kit');
  for (const value of [-1, 3, 1.1, '1', null]) send('loadout.slot', value);
  check(options().view.data.slot === 0, 'invalid slots ignored');
  const pickOutfit = (screen: Screen, index: number) => {
    const entry = screen.sections[7].entries.find((e) => e.label === OUTFITS[index].name)!;
    h.send({ t: 'callback', player: p.id, id: entry.onSelect.$cb });
    h.step(1 / 30);
    check(f.outfit === index, 'equipped an unlocked outfit');
  };
  pickOutfit(options(), 2);
  send('loadout.slot', 1);
  check(f.choice.perks.includes('ghost'), 'second slot selected');
  const pick = options().sections[3].entries.find((e) => e.label === 'Scavenger')!;
  h.send({ t: 'callback', player: p.id, id: pick.onSelect.$cb });
  h.step(1 / 30);
  send('loadout.slot', 2);
  check(f.choice.perks.includes('flak'), 'third slot is independent');
  send('loadout.slot', 1);
  check(f.choice.perks.includes('scavenger'), 'slot edit stored');
  h.send({ t: 'menuClosed', player: p.id, menu: menu.args[0] as number });
  h.step(1 / 30);
  check(!p.spectating && !p.frozen && f.chose && f.perks.includes('scavenger') && p.health === p.maxHealth, 'deployed with the chosen perks');
  h.step(1 / 30, { pressed: ['KeyL'] });
  send('loadout.slot', 0);
  send('loadout.ready', null);
  check(!p.spectating && f.perks.includes('scavenger') && f.choice.perks.includes('lightweight'), 'changes queued without free protection or refills');
  const live = h.find('hud', 'menu').at(-1)!;
  p.protect(0);
  p.damage(200, { source: 'world' });
  h.run(6, { dt: 1 / 30 });
  check(options().view.data.waiting && !p.alive && f.deaths === 1, 'a death in the editor waits for the next kit');
  h.send({ t: 'menuClosed', player: p.id, menu: live.args[0] as number });
  h.step(1 / 30);
  check(p.alive && !p.spectating && f.perks.includes('lightweight'), 'one respawn with the pending kit');
  h.ctx.commands.run('mode tdm kahuna');
  h.run(.3);
  check(f.perks.includes('lightweight') && !p.spectating && !f.menu?.open, 'restart equips the queued slot without reopening deploy');
  const bots = (globalThis as unknown as { __cob: { bots: ShooterBots } }).__cob.bots;
  const mean = (team: number) => {
    const skills = h.ctx.bots.all.filter((b) => fighterOf(b)?.team === team).map((b) => bots.mind(b)!.skill);
    return skills.reduce((a, b) => a + b, 0) / skills.length;
  };
  check(Math.abs(mean(0) - mean(1)) < 1e-7, 'even bot skill on teams with different bot counts');
  h.step(1 / 30, { pressed: ['KeyL'] });
  const teamMenu = h.find('hud', 'menu').at(-1)!;
  const teamScreen = teamMenu.args[1] as Screen;
  const allowed = TEAMS[f.team!].outfits;
  const outfits = teamScreen.sections[7].entries;
  check(outfits.length === allowed.length && outfits.every((e) => allowed.some((i) => OUTFITS[i].name === e.label)), 'only team uniforms are offered');
  const uniform = allowed[0];
  pickOutfit(teamScreen, uniform);
  h.send({ t: 'menuClosed', player: p.id, menu: teamMenu.args[0] as number });
  h.step(1 / 30);
  h.ctx.commands.run('mode ffa pier');
  h.run(.3);
  check(f.outfit === 2, 'free-for-all restores the personal outfit');
  h.ctx.commands.run('mode zone pier');
  h.run(.3);
  check(f.outfit === uniform, 'a team keeps its own outfit preference across modes');
  changeRoom();
  delayedMenu();
}

/** Slow devices can take a while to draw the first menu. Only an idle newcomer can still stage. */
function delayedMenu() {
  for (const moved of [false, true]) {
    const h = launch('callofblocky', { seed: 6 });
    const p = h.ctx.player;
    h.ctx.commands.run('bots 1');
    h.run(6, { dt: 1 / 30 });
    if (moved) h.step(1 / 30, { down: ['KeyW'] });
    h.send({ t: 'game', name: 'loadout.ready', data: null, player: p.id });
    h.step(1 / 30);
    check(p.spectating === !moved, moved ? 'no staging after movement' : 'a delayed first menu still stages');
  }
}

/** A kit definition is reused on a jump from public play to a private room. Its old world is freed. */
function changeRoom() {
  const kit = throwables();
  let hits = 0;
  for (const room of [0, 1]) {
    let thrown: (data: unknown) => void;
    const client = {
      running: true, replay: { playing: false }, events: [], emit() {},
      item: () => LETHALS.frag,
      on(name: string, fn: typeof thrown) { if (name === 'throwable.thrown') thrown = fn; },
      world: { raycast() { check(room === 1, 'no access to the disposed world'); hits++; return null; } },
    } as unknown as Client;
    kit.setup!(client);
    check(!thrownOn(client).length, 'the new room starts with no stale flights');
    thrown!(['same-key', 'frag', 'other', 0, 65, 0, 0, 1, -2, 100]);
    check(thrownOn(client).length === 1, 'each room owns its own flight');
    if (room) kit.frame!(client, 1 / 30);
    kit.dispose!();
  }
  check(hits > 0, 'the new room simulates the flight');
}
