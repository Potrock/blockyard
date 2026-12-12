import { INTRO_HOLD } from '../../src/games/blockfront/cinema';
import { HERO_ABILITY, type HeroMove } from '../../src/games/blockfront/heroes/abilities';
import type { DeployData } from '../../src/games/blockfront/briefing';
import { match } from '../../src/games/blockfront/match';
import { CONTEST_BP, MODES, RELAY_BP, RELAY_SECONDS, ROTATION } from '../../src/games/blockfront/modes';
import { MAPS } from '../../src/games/blockfront/map';
import { HEROES, HERO_IDS, usesSaber } from '../../src/games/blockfront/heroes/defs';
import type { RadarState } from '../../src/games/blockfront/telemetry';
import { check, launch } from './_harness';

type Menu = { sections: { title: string; entries: { disabled?: boolean; onSelect: { $cb: number } }[] }[] };

function callback(menu: Menu | undefined, section: string, index: number) {
  const entry = menu?.sections.find((s) => s.title === section)?.entries[index];
  check(entry && !entry.disabled, 'Expected an enabled ' + section + ' entry ' + index);
  return entry.onSelect.$cb;
}

/** Select actual menu callbacks across the wire, just like a human joining a public game. */
export default function blockfrontDeployment() {
  const h = launch('blockfront', { seed: 17, radius: 5 });
  const g = h.ctx;
  const me = g.player;
  const current = () => match.fighters.get(me.id)!;
  const f = current();
  const step = () => h.step(1 / 30);
  const run = (s: number) => h.run(s, { dt: 1 / 30 });
  const press = (code: string) => {
    h.step(1 / 30, { pressed: [code], down: [code] });
    h.step(1 / 30, { pressed: [], down: [] });
  };
  const choose = (section: string, index: number) => {
    const recent = h.calls.filter((c) => c.target === 'hud' && (c.method === 'menu' || c.method === 'menuUpdate')).at(-1);
    const menu = recent?.args[1] as Menu | undefined;
    h.send({ t: 'callback', player: me.id, id: callback(menu, section, index) });
    step();
  };
  const radar = () => h.find('message', 'bf.radar').at(-1)!.args[0] as RadarState;
  const die = () => {
    me.protect(0);
    me.damage(1000, { source: 'world', knockback: 0 });
    run(5.2);
    check(me.alive && !f.menu?.open && !me.frozen, 'Automatic deployment should release control');
  };
  g.commands.run('/bots 0');
  run(INTRO_HOLD + 6);
  check(me.frozen && f.staging, 'The first menu should still be safe after the opening');
  choose('Class', 1);
  choose('Deploy at', 1);
  choose('Go', 0);
  check(!me.frozen && !f.staging && me.maxHealth === 140 && me.inventory.held?.item === 'rebel_heavy', 'Late Heavy selection should apply on first deployment');
  check(me.position.x < -70, 'The chosen home base should override the forward spawn');
  const opponent = g.bots.add('Opponent');
  opponent.freeze(true, { weapons: true });
  const enemy = match.fighters.get(opponent.id)!;
  enemy.team = 1;
  me.protect(0);
  press('KeyQ');
  me.damage(40, { source: opponent, knockback: 0 });
  check(me.health === 120, 'Fortify should halve incoming damage');
  const cooldown = f.powerReady;
  press('KeyQ');
  check(f.powerReady === cooldown, 'A cooldown cannot be refreshed early');
  press('KeyH');
  choose('Class', 2);
  choose('Go', 0);
  check(me.health === 120 && f.cls === 'heavy' && f.nextClass === 'specialist', 'Queueing must not heal or change equipment');
  die();
  check(me.inventory.held?.item.toString() === 'rebel_sniper' && Number(me.maxHealth) === 100, 'Should respawn as the queued class');
  opponent.teleport({ ...me.position, x: me.position.x + 3 });
  run(0.25);
  check(!radar().enemies.includes(opponent.id), 'A silent enemy stays off radar');
  press('KeyQ');
  run(0.3);
  check(radar().enemies.includes(opponent.id), 'Recon should add nearby enemies to radar');
  run(6.1);
  check(!radar().enemies.includes(opponent.id), 'Radar must forget an expired contact');

  press('KeyH');
  choose('Class', 0);
  choose('Go', 0);
  die();
  const ally = g.bots.add('Ally');
  match.fighters.get(ally.id)!.team = 0;
  ally.freeze(true, { weapons: true });
  ally.teleport({ ...me.position });
  ally.protect(0);
  ally.damage(ally.maxHealth - 30, { source: 'world', knockback: 0 });
  me.protect(0);
  me.damage(45, { source: 'world', knockback: 0 });
  const before = f.bp;
  press('KeyQ');
  check(
    Number(me.health) === 90 && ally.health === 65 && f.bp === before + 35,
    `Rally should only reward actual healing to allies (self ${me.health}, ally ${ally.health}, BP ${f.bp - before})`,
  );
  opponent.health = 100;
  opponent.protect(0);
  opponent.damage(30, { source: me, knockback: 0 });
  opponent.damage(120, { source: ally, knockback: 0 });
  check(f.assists === 1 && f.bp === before + 85, 'One assist for the player who softened the target');
  console.log('  Delayed first choice, spawn point, queued class, three field skills, assist and radar expiry');

  // The queue is a request, not a reservation. Another teammate can deploy first.
  const heroes = HERO_IDS.filter((id) => HEROES[id].team === f.team);
  const price = HEROES[heroes[0]].cost;
  f.bp = price;
  press('KeyH');
  choose('Heroes', 0);
  choose('Go', 0);
  check(f.wantHero === heroes[0] && !current().hero && f.bp === price, 'Selecting a hero should not spend points until deployment');
  const teammate = match.fighters.get(ally.id)!;
  teammate.bp = price;
  teammate.wantHero = heroes[0];
  ally.damage(1000, { source: 'world', knockback: 0 });
  run(5.2);
  ally.freeze(true, { weapons: true });
  check(teammate.hero === heroes[0], 'The teammate should have deployed first');
  die();
  const fallback = current();
  check(
    !fallback.hero && !fallback.wantHero && fallback.bp === price && fallback.cls === 'trooper',
    'An unavailable hero must fall back to the queued class without charging',
  );
  press('KeyH');
  choose('Heroes', 1);
  choose('Go', 0);
  die();
  check(current().hero === heroes[1] && f.bp === price - HEROES[heroes[1]].cost, 'An available hero should deploy at the listed price');
  console.log('  A queued hero taken by a teammate costs nothing. A successful deployment charges once.');

  g.commands.run('/mode overload verdant');
  run(INTRO_HOLD + 0.3);
  choose('Go', 0);
  const relay = match.relay!;
  check(g.players.length === 1 && relay.live.spec.id === 'C', 'Overload starts in the centre');
  const start = MODES.overload.tickets;
  me.teleport(relay.live.spec.at);
  run(3.1);
  check(match.tickets[1] === start - 3 && f.captures === 3, 'Each second on the relay costs the enemy one signal');
  const rival = g.bots.add('Rival');
  match.fighters.get(rival.id)!.team = 1;
  rival.freeze(true, { weapons: true });
  rival.teleport(relay.live.spec.at);
  run(0.5);
  check(Number(f.bp) === 3 * RELAY_BP, 'Half a second of contesting should not grant a whole second of credit');
  run(1);
  check(match.tickets[1] === start - 3 && relay.live.contested, 'A contested relay stops scoring');
  check(
    Number(f.bp) === 3 * RELAY_BP + CONTEST_BP && match.fighters.get(rival.id)?.bp === CONTEST_BP,
    'Both sides earn credit for contesting without draining signal',
  );
  me.teleport(match.map.posts[0].spawns[0]);
  const prior = match.tickets[0];
  run(2.1);
  check(match.tickets[0] === prior - 2, 'Either side can drain the other');
  g.bots.remove(rival);
  const signal = match.tickets[0];
  die();
  check(match.tickets[0] === signal, 'Deaths do not drain signal');
  run(relay.left + 0.2);
  check(match.relay?.live === relay.next && match.relay.left > RELAY_SECONDS - 1, 'The announced relay should become active');
  me.teleport(relay.live.spec.at);
  const previous = match.tickets[1];
  run(1.5);
  check(match.tickets[1] === previous, 'Inactive relays should stop scoring');
  me.teleport(match.relay.live.spec.at);
  match.tickets[1] = 1;
  run(1.3);
  check(match.phase === 'over' && match.tickets[1] === 0, 'Signal depletion should end the match');
  check(new Set(ROTATION.map((m) => m.mode + '/' + m.map)).size === MAPS.length * Object.keys(MODES).length, 'The rotation should cover every pairing');
  console.log('  Overload scoring, contest, shift, death, victory and rotation');

  g.commands.run('/mode hvv frostline');
  run(INTRO_HOLD + 0.2);
  const pick = heroes.findIndex((id) => id !== f.hero);
  choose('Heroes', pick);
  choose('Go', 0);
  check(f.hero === heroes[pick] && me.maxHealth === HEROES[f.hero].health && f.bp === 0, 'A selected hero replaces the default for free in Heroes vs Villains');
  check(f.heroesPlayed.length === 1 && f.heroesPlayed[0] === f.hero, 'Only deployed heroes should appear in match history');
  g.commands.run('/bots 3');
  const enemies = [...match.fighters.values()].filter((o) => o.team !== f.team);
  check(
    new Set(enemies.map((o) => o.hero)).size === 3 && enemies.some((o) => o.hero && !usesSaber(o.hero)),
    'Hero bots should fill unique roles including a ranged role',
  );
  g.commands.run('/hero boba');
  const powers = () => me.abilities[HERO_ABILITY] as HeroMove;
  h.run(0.4, { pilot: () => ({ down: ['KeyG'] }) });
  check(powers().a1 > 2 && powers().c1 === 0, 'The spare touch button should sustain the second power');
  run(0.1);
  check(powers().a1 === 0 && powers().c1 > 7, 'Lifting the finger should start its cooldown');
  match.tickets = [0, 0];
  step();
  const result = h
    .find('hud', 'widget')
    .filter((c) => c.args[0] === 'end')
    .at(-1)?.args[1] as { result: string };
  check(result.result === 'draw', 'Eliminating both teams at once should not favour either team');
  h.host.dispose();
  privateMatch();
  defaultPrivateMatch();
}

/** Closing the very first setup accepts the room defaults. Nobody should get stranded alone. */
function defaultPrivateMatch() {
  const h = launch('blockfront', { room: 'default', seed: 18 });
  h.step(1 / 30);
  const me = h.ctx.player;
  const settings = h.find('hud', 'menu').at(-1)!;
  h.send({ t: 'menuClosed', player: me.id, menu: settings.args[0] as number });
  h.run(0.3);
  const f = match.fighters.get(me.id)!;
  check(h.ctx.players.length === 2 * MODES.conquest.side, 'Accepting the private match defaults should fill both teams');
  check(f.staging && me.frozen && f.menu?.open, 'The host still chooses a loadout after skipping setup');
  const scouts = (team: number) => [...match.fighters.values()].filter((o) => o.team === team && o.cls === 'specialist');
  check(scouts(0).length === 2 && scouts(1).length === 2, 'Both Conquest sides should have two covering Specialists');
  h.ctx.bots.remove(scouts(1)[0].player);
  h.ctx.commands.run('/bots 10');
  check(scouts(1).length === 2, 'A replacement bot should fill the vacant role');
  // A sweep should not let the leader deploy at the opposing base's doorstep.
  for (const post of match.posts) if (!post.spec.locked) post.owner = f.team;
  const last = f.team ? 'B' : 'D';
  f.spawnAt = last;
  h.run(1.1);
  const update = h.find('hud', 'menuUpdate').at(-1)!.args[1] as { view: { data: DeployData } };
  const briefing = update.view.data;
  check(briefing.front === 'C' && !f.spawnAt, 'A sweep should move the default deployment back to the centre');
  check(briefing.posts.find((p) => p.id === last)?.unsafe, 'The last enemy approach should stay off the spawn list');
  h.host.dispose();
}

function privateMatch() {
  const h = launch('blockfront', { room: 'squad', seed: 5 });
  const g = h.ctx;
  const me = g.player;
  const f = match.fighters.get(me.id)!;
  const latest = () => h.find('hud', 'menu').at(-1)!;
  h.step(1 / 30);
  const settings = latest().args[1] as Menu;
  check(!g.bots.all.length, 'The private invite should show only people until a match is chosen');
  // All three taps are made against the same snapshot before a server reply.
  for (const [section, index] of [
    ['Mode', 1],
    ['Map', 2],
    ['Go', 0],
  ] as const)
    h.send({ t: 'callback', player: me.id, id: callback(settings, section, index) });
  h.run(0.3);
  check(match.mode.id === 'overload' && match.map.id === 'verdant', 'Quick selections should start the correct match');
  check(g.players.length === 14 && f.staging, 'Private Overload should let the seventh player pick their class');
  const loadout = latest().args[1] as Menu;
  h.send({ t: 'callback', player: me.id, id: callback(loadout, 'Room', 0) });
  h.step(1 / 30);
  h.send({ t: 'menuClosed', player: me.id, menu: latest().args[0] as number });
  h.run(INTRO_HOLD + 0.3);
  check(f.staging && me.frozen && f.menu?.open, 'Canceling room settings should return to deployment without spawning');
  const armor = f.classArmor;
  const camera = f.thirdPerson;
  const loadoutAgain = latest().args[1] as Menu;
  for (const [section, index] of [
    ['Class', 1],
    ['Go', 2],
    ['Go', 3],
    ['Deploy at', 1],
    ['Class', 2],
  ] as const)
    h.send({ t: 'callback', player: me.id, id: callback(loadoutAgain, section, index) });
  h.send({ t: 'menuClosed', player: me.id, menu: latest().args[0] as number });
  h.step(1 / 30);
  check(!f.staging && !me.frozen, 'Confirming the loadout should deploy immediately');
  check(f.cls === 'specialist' && f.spawnAt === 'A', 'The final class and post must survive a sequence of quick taps');
  check(f.classArmor === !armor && f.thirdPerson === !camera && me.store.get('classArmor') === !armor, 'Camera and appearance must update independently');
  h.host.dispose();
  console.log('  Hero rosters, draws, rapid private match selection, settings and return to deployment');
}
