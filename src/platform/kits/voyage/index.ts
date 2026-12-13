import type { GameContext, GameMeta, Player, ServerDefinition, Vec3 } from '@platform';
import { coastDistance, currentAt, embark, nearestIsland, sea, type Island, type SailingState, type SeaChart, type VoyageDisplay } from '@platform/art';
import { outfitPicker } from '../outfit-picker';
import { defineBook, lockBook, type Guide } from './book';
import { distance, pay, prepare, sailor, save, trade, type Sailor, type Site, type VoyageOptions } from './crew';
import { portResidents, stage } from './stage';
import { fishing } from './fishing';
export type { VoyageOptions } from './crew';

const hookWindow = 1.75;
const dock = (i: Island, pos: Vec3) => Math.abs(pos.x - i.landing.x) <= (i.index ? 2.7 : 3.2) &&
  pos.z >= i.landing.z - (i.index ? 0.8 : 1.6) && pos.z <= i.launch.z && pos.y > sea - 1.6;

type Task = 'salvage' | 'open' | 'timber' | 'fruit' | 'lit' | 'fish' | 'launch' | 'land' | 'talk' | 'rescue' | 'none';
interface Prompt {
  task: Task;
  at: Vec3 | null;
  label: string;
  action: string;
  hint: string;
  person?: string;
}
const prompt = (task: Task, at: Vec3 | null, label: string, action: string, hint = ''): Prompt =>
  ({ task, at, label, action, hint });

/** Per-room rules. Players own their fleet and food. The room owns the expedition,
 * so a departure never takes its sunstone, key or puzzle progress with it. */
class Crew {
  private people = new Map<string, Sailor>();
  private votes = new Set<string>();
  private residents!: ReturnType<typeof portResidents>;
  private scene!: ReturnType<typeof stage>;
  private fishing!: ReturnType<typeof fishing>;
  private outfit: ReturnType<typeof outfitPicker>;
  private book: ReturnType<typeof defineBook>;
  private sites: Site[] = [];
  private restored = 0;
  private guide: string;
  private endurance: number;
  private bounty: number;
  private resetting = false;

  constructor(private game: GameContext, private plan: SeaChart, private meta: GameMeta, private options: VoyageOptions) {
    this.guide = options.guide?.trim().slice(0, 32) || 'Captain Sol';
    this.endurance = Number.isFinite(options.endurance) ? Math.max(0, options.endurance!) : 185;
    this.bounty = Number.isFinite(options.bounty) ? Math.min(5000, Math.max(0, Math.round(options.bounty!))) : 12;
    this.outfit = outfitPicker(game, meta, { showOnJoin: false });
    this.book = defineBook(game, plan, {
      pin: (p, index) => {
        const s = this.people.get(p.id);
        if (!s || !this.sites[index]) return;
        s.goal = index;
        s.next = 0;
        p.hud.widgetHandle('sailingLog').remove();
        p.hud.toast('Course set for ' + this.sites[index].island.name);
      },
      page: (p, shop) => this.journal(p, shop),
      buy: (p, what) => {
        const s = this.people.get(p.id);
        if (!s || !this.canTrade(p) || !p.hud.widgetHandle('sailingLog').data.shop) return;
        const before = s.fleet.level;
        const message = trade(s, what);
        if (before < s.fleet.level) this.achieve(p, 'outfitted');
        p.audio.play('click', { volume: 0.45 });
        if (message) this.journal(p, true, { speaker: 'Pip', message });
        s.next = 0;
      },
      rescue: p => {
        const s = this.people.get(p.id);
        if (s) this.home(s, false);
      },
      replay: p => this.vote(p),
      lock: (p, index) => this.turn(p, index),
    });
    game.events.on('playerReady', ({ player }) => this.arrive(player));
    game.events.on('playerLeave', ({ player }) => {
      this.fishing?.cancel(player);
      this.disembark(player);
      this.people.delete(player.id);
      this.votes.delete(player.id);
    });
  }

  private get complete() {
    return this.restored === this.plan.islands.length - 1;
  }

  start() {
    this.people.clear();
    this.votes.clear();
    this.restored = 0;
    this.resetting = false;
    this.sites = prepare(this.plan, this.options.challenges !== false);
    this.scene = stage(this.game, this.plan, this.sites);
    this.fishing = fishing(this.game, this.plan);
    this.residents = portResidents(this.game, this.plan.islands[0], this.guide, (p, shop) => {
      const s = this.people.get(p.id);
      if (!s) return;
      const dest = this.plan.islands[this.nextGoal(s, 0)];
      const message = this.options.introduction || 'The harbour light needs every island. Sail to ' + dest.name +
        ', open the chest, gather driftwood and light the beacon. Split up or sail together. We share every discovery.';
      this.journal(p, shop, shop ? undefined : { speaker: this.guide, message: this.complete ?
        'All the beacons are lit. Spend your coins at the shipyard, go fishing or start a new voyage.' : message });
    });
    for (const p of this.game.players) if (!p.frozen) this.arrive(p);
  }

  private arrive(p: Player) {
    if (p.bot || this.people.has(p.id)) return;
    const s = sailor(p, this.options.saveKey || 'voyage');
    const index = this.people.size % 9;
    this.people.set(p.id, s);
    const pier = this.plan.islands[0].landing;
    const point = { x: pier.x + [0, -1.13, 1.13][index % 3], y: pier.y + 0.09, z: pier.z + 2 + Math.floor(index / 3) * 1.3 };
    p.teleport(point, 0, 0.045);
    p.camera.orbit(p, { distance: 0, min: 0, max: 7 });
    p.hud.crosshair(false);
    s.next = 0;
    this.show(s, this.plan.islands[0], this.nextGoal(s, 0), this.game.clock.now);
  }

  private achieve(p: Player, name: string) {
    if (this.meta.achievements?.[name] && !p.achieved(name)) p.achieve(name);
  }

  private vote(p: Player) {
    if (!this.complete || !this.people.has(p.id) || this.resetting) return;
    this.votes.add(p.id);
    if (this.votes.size > this.people.size / 2) {
      this.resetting = true;
      this.game.hud.banner('New voyage', 'Fleet upgrades and colours carry over', { duration: 2.6 });
      for (const s of this.people.values()) s.p.hud.widgetHandle('sailingLog').remove();
      this.game.clock.after(2.7, () => this.game.restart());
    } else {
      this.game.hud.feed(p.name + ' voted for a new voyage. Vote in the sea chart.');
      this.journal(p, false, { speaker: 'New voyage', message: 'Waiting for a majority of the crew.' });
    }
  }

  private near(p: Player) {
    const { x, z } = p.position;
    return nearestIsland(this.plan, x, z);
  }

  private canTrade(p: Player) {
    if (p.vehicle) return false;
    const i = this.near(p);
    return !i.index && distance(p.position, i.beacon) < 23 || dock(i, p.position);
  }

  private journal(p: Player, shop: boolean, message?: Guide) {
    const s = this.people.get(p.id);
    if (!s) return;
    const here = this.near(p).index;
    const canTrade = this.canTrade(p);
    this.fishing.cancel(s.p);
    const votes = this.people.size > 1 && this.votes.size ? ' · ' + this.votes.size + '/' + this.people.size : '';
    this.book(s, this.sites, shop && canTrade, here, this.nextGoal(s, here), canTrade, message, votes, this.scene.supplies);
  }

  private nextGoal(s: Sailor, here: number) {
    if (s.goal !== null) return s.goal;
    if (this.complete) return 0;
    for (let n = 0; n < this.sites.length; n++) {
      const i = (here + n) % this.sites.length;
      if (!this.sites[i].lit) return i;
    }
    return 0;
  }

  private disembark(p: Player) {
    if (p.vehicle?.name !== 'skiff') return;
    p.vehicle.prop?.remove();
    p.leaveVehicle();
    p.freeze(false);
  }

  private home(s: Sailor, exhausted: boolean) {
    this.disembark(s.p);
    s.goal = null;
    s.shore = 0;
    s.atSea = 0;
    s.next = 0;
    this.fishing.cancel(s.p);
    if (exhausted) {
      s.energy = 70;
      s.warning = 100;
      s.p.speed = 1;
      s.p.hud.banner('Rescued', 'The harbour crew brought you back to the pier', { duration: 3 });
    }
    s.p.hud.widgetHandle('islandLock').remove();
    s.p.hud.widgetHandle('sailingLog').remove();
    s.p.teleport(this.plan.islands[0].landing, 0, 0.02);
  }

  private destination(s: Sailor, from: Island) {
    let index = this.nextGoal(s, from.index);
    if (from.index === index) {
      index = from.index === 0 ? 1 : 0;
      if (!this.complete) {
        for (let j = 1; j < this.sites.length; ++j) {
          const n = (from.index + j) % this.sites.length;
          if (!this.sites[n].lit) { index = n; break; }
        }
      }
    }
    return index;
  }

  private sail(s: Sailor, from: Island) {
    const { p } = s;
    const index = this.destination(s, from);
    s.goal = index;
    s.shore = from.index;
    s.castOff = this.game.clock.now;
    this.fishing.cancel(s.p);
    const state = embark(this.plan, from.index, index, s.fleet.level);
    const ship = this.scene.ship(s.fleet.sail, { x: state.x, y: sea, z: state.z });
    p.drive('skiff', state, { prop: ship, seat: 0.43 });
    p.audio.play('whoosh', { volume: 0.5, pitch: 0.75 });
    this.achieve(p, 'cast_off');
  }

  private land(s: Sailor, i: Island) {
    const { p } = s;
    this.disembark(p);
    s.goal = null;
    s.shore = i.index;
    s.atSea = 0;
    this.fishing.cancel(s.p);
    p.teleport(i.landing, 0, i.index ? -0.018 : 0.04);
    p.hud.banner(i.name, i.index ? this.sites[i.index].lit ? 'Beacon restored' : this.taskText(this.sites[i.index]) :
      'Trade your catch and upgrade your skiff', { duration: 2.2, color: '#ffdd85' });
    p.audio.play('spawn', { volume: 0.52, pitch: 1.24 });
    if (i.index) this.achieve(p, 'landfall');
  }

  private taskText(site: Site) {
    if (!site.fed) return site.island.kind === 'lagoon' ? 'Catch a fish from the pier to reveal the chest' : 'Find the fruit basket to unlock the chest';
    if (!site.open) return 'Recover the sunstone';
    if (!site.timber) return 'Gather driftwood for the beacon';
    return 'Light the beacon';
  }

  private open(s: Sailor, site: Site) {
    if (site.open) return;
    if (!site.fed) { s.p.hud.toast(this.taskText(site)); return; }
    if (site.locks.some(Boolean)) { lockBook(s.p, site); return; }
    site.open = true;
    this.scene.change(site, 'open');
    this.reward(s, 5, 'Sunstone recovered');
    this.game.audio.play('pickup', { at: site.island.cache, volume: 0.7, pitch: 1.22 });
  }

  private turn(p: Player, index: number) {
    const s = this.people.get(p.id);
    if (!s || p.vehicle) return;
    const site = this.sites[this.near(p).index];
    if (site.open || !site.fed || !site.locks.length || distance(p.position, site.island.cache) > 3.55) return;
    const { locks } = site;
    const kind = site.island.kind;
    if (kind === 'temple') {
      const next = [1, 2, 0][locks.filter(n => !n).length];
      if (index === next) locks[index] = 0;
      else site.locks = [2, 3, 1];
    } else if (kind === 'caldera') {
      locks[index] = Number(!locks[index]);
      if (index < 2) locks[index + 1] = Number(!locks[index + 1]);
    } else {
      locks[index] = (locks[index] + 1) % 4;
      if (index > 0) locks[index - 1] = (locks[index - 1] + 1) % 4;
    }
    const solved = !site.locks.some(Boolean);
    this.game.audio.play('click', { at: site.island.cache, volume: 0.55, pitch: 0.85 + 0.25 * index });
    for (const t of this.people.values()) {
      const lock = t.p.hud.widgetHandle('islandLock');
      if (!lock.shown || this.near(t.p).index !== site.island.index) continue;
      if (solved) lock.remove();
      else lockBook(t.p, site);
    }
    if (solved) this.open(s, site);
  }

  private reward(s: Sailor, amount: number, text: string) {
    s.helped = true;
    pay(s, amount);
    s.p.hud.pop('+' + amount + ' coins', { color: '#ffcf68', sub: text });
  }

  private light(s: Sailor, site: Site) {
    if (site.lit) return;
    if (!site.timber || !site.open) {
      s.p.hud.toast(this.taskText(site));
      return;
    }
    const { p } = s, i = site.island;
    site.lit = true;
    this.restored++;
    this.scene.change(site, 'lit');
    this.reward(s, this.bounty, 'Beacon restored');
    this.achieve(p, 'relight');
    this.game.audio.play('wave', { volume: 0.64 });
    this.game.fx.fireworks({ ...i.beacon, y: i.beacon.y + 6 }, 3);
    this.game.hud.feed(p.name + ' lit the beacon on ' + i.name, { color: '#ffdd80' });
    for (const t of this.people.values()) {
      if (t.goal === i.index && !t.p.vehicle) t.goal = null;
      t.next = 0;
      if (t !== s && distance(t.p.position, i.beacon) < i.radius + 1) this.reward(t, Math.floor(this.bounty / 2), 'Crew bonus');
    }
    this.options.onLight?.(this.game, p, i);
    if (this.complete) this.finish();
  }

  private finish() {
    const crew = [...this.people.values()].filter(s => s.helped);
    for (const s of crew) {
      ++s.fleet.voyages;
      pay(s, 25);
      this.achieve(s.p, 'finish');
    }
    this.game.hud.banner('All lights home', 'Every beacon restored  ·  25 coins for the crew', { duration: 5, color: '#ffdb78' });
    this.game.audio.play('victory', { volume: 0.7 });
    this.game.fx.fireworks({ ...this.plan.islands[0].beacon, y: 77 }, 6);
    this.options.onComplete?.(this.game, crew.map(s => s.p));
  }

  private eat(s: Sailor) {
    const { p } = s;
    if (s.energy >= 100) { p.hud.toast('Energy full'); return; }
    if (s.provisions) --s.provisions;
    else if (s.fish) --s.fish;
    else { p.hud.toast('Forage for fruit or fish at a pier'); return; }
    s.energy = Math.min(100, s.energy + 45);
    s.warning = 100;
    p.audio.play('heal', { volume: 0.58 });
    p.hud.toast('Energy restored');
  }

  private fish(s: Sailor, site: Site, now: number) {
    const { p } = s;
    if (now < s.castAfter) return;
    const line = this.fishing.get(p);
    if (!line) {
      if (!dock(site.island, p.position) && !p.vehicle) { p.hud.toast('Cast from a pier or a skiff'); return; }
      if (p.vehicle && Math.abs(p.vehicle.state.speed) > 1.6) { p.hud.toast('Brake before casting'); return; }
      if (s.fish >= 9 && site.fed) { p.hud.toast('Sell your catch in the shipyard'); return; }
      p.viewModel.play('cast');
      this.fishing.cast(p, site.island, now);
      s.castAfter = now + 0.3;
      return;
    }
    const when = now - line.bitesAt;
    this.fishing.cancel(s.p);
    s.castAfter = now + 0.5;
    if (when < 0 || when > hookWindow) { p.hud.toast(when < 0 ? 'Too early. Wait for the splash!' : 'It slipped away'); return; }
    s.fish = Math.min(9, s.fish + (p.vehicle ? 2 : 1));
    if (!p.vehicle) p.viewModel.play('gather');
    ++s.fleet.catch;
    save(s);
    this.achieve(p, 'angler');
    if (!site.fed && site.island.kind === 'lagoon' && dock(site.island, p.position)) {
      site.fed = true;
      s.helped = true;
      p.hud.pop('Pearl key found', { sub: site.island.name + ' chest unlocked', color: '#95fff1' });
    } else p.hud.pop(p.vehicle ? 'Ocean catch · 2 fish' : 'Fresh catch', { sub: 'Sell for coins or eat for energy', color: '#a4fce4' });
    p.audio.play('pickup', { volume: 0.54 });
  }


  private prompt(s: Sailor, i: Island, now: number) {
    const { p } = s;
    const site = this.sites[i.index], pos = p.position;
    const to = this.plan.islands[this.nextGoal(s, i.index)];
    const near = (at: Vec3, radius = 3.25) => distance(pos, at) < radius;
    if (p.vehicle) {
      const crate = this.scene.nearby(pos.x, pos.z, 5.1);
      if (crate) return prompt('salvage', crate, 'Supply raft', 'Salvage supplies', '8 coins and a ration');
      const gap = coastDistance(i, pos.x, pos.z);
      if (gap <= 9.4 && (i.index !== s.shore || now - s.castOff >= 2 && Math.abs(p.vehicle.state.speed) < 2))
        return prompt('land', i.beacon, i.name, 'Land on ' + i.name);
      const target = to.index ? to.beacon : to.landing;
      return prompt('none', target, to.name, '', 'Steer toward ' + to.name);
    }
    if (pos.y < sea + 0.15) {
      if (coastDistance(i, pos.x, pos.z) < 13) return prompt('land', i.landing, i.name, 'Climb ashore');
      return prompt('rescue', i.landing, i.name, 'Call the harbour crew');
    }
    if (!i.index) {
      if (dock(i, pos)) return prompt('launch', null, '', 'Set sail for ' + this.plan.islands[this.destination(s, i)].name,
        'Meet ' + this.guide + ' by the market');
      const who = this.residents.nearest(p);
      if (who) return { ...prompt('talk', null, '', who.id === 'fruit' || who.id === 'wright' ? 'Trade with ' + who.name : 'Talk to ' + who.name), person: who.id };
      return prompt('none', i.landing, 'Departure pier', '', this.complete ? 'Open the chart for a new voyage' : 'Return to the pier to set sail');
    }
    if (now >= site.ripe && near(i.fruit, 2.5) && (!site.fed || s.provisions < 8))
      return prompt('fruit', i.fruit, 'Fruit basket', 'Gather fruit');
    if (!site.timber && near(i.timber, 2.65)) return prompt('timber', i.timber, 'Driftwood', 'Gather driftwood');
    if (!site.open && site.fed && near(i.cache)) return prompt('open', i.cache, 'Sunstone', site.locks.some(Boolean) ? 'Unlock chest' : 'Open chest');
    if (!site.lit && site.open && site.timber && near(i.beacon)) return prompt('lit', i.beacon, 'Beacon', 'Light the beacon');
    if (!site.fed && i.kind === 'lagoon' && dock(i, pos) && (s.goal === null || s.goal === i.index)) return prompt('fish', null, '', 'Fish for the pearl key', 'Wait for a splash, then reel in');
    if (!site.lit && (s.goal === null || s.goal === i.index)) {
      const hint = this.taskText(site);
      if (!site.fed) return i.kind === 'grove' ? prompt('none', i.fruit, 'Fruit basket', '', hint) : prompt('none', i.landing, 'Fishing pier', '', hint);
      if (!site.open) return prompt('none', i.cache, 'Treasure chest', '', hint);
      if (!site.timber) return prompt('none', i.timber, 'Driftwood', '', hint);
      return prompt('none', i.beacon, 'Beacon', '', hint);
    }
    const destination = this.plan.islands[this.destination(s, i)].name;
    if (dock(i, pos)) return prompt('launch', null, '', 'Set sail for ' + destination);
    return prompt('none', i.landing, 'Departure pier', '', this.complete ? 'Sail home or start a new voyage' : 'Sail on to ' + destination);
  }

  private act(s: Sailor, site: Site, now: number) {
    const { p } = s;
    const action = this.prompt(s, site.island, now);
    if (this.fishing.get(p)) return this.fish(s, site, now);
    switch (action.task) {
      case 'salvage': {
        const mark = this.scene.nearby(p.position.x, p.position.z, 5.1);
        if (mark && this.scene.collect(mark)) {
          pay(s, 8);
          s.provisions = Math.min(8, s.provisions + 1);
          this.achieve(p, 'salvage');
          p.hud.pop('+8 coins', { color: '#ffcf68', sub: 'Supplies salvaged' });
          p.audio.play('pickup', { volume: 0.65 });
        }
        return;
      }
      case 'launch': return this.sail(s, site.island);
      case 'land': return this.land(s, site.island);
      case 'talk': return this.residents.talk(p, action.person!);
      case 'rescue': return this.home(s, false);
      case 'open': return this.open(s, site);
      case 'lit': return this.light(s, site);
      case 'timber':
        site.timber = true;
        p.viewModel.play('gather');
        this.scene.change(site, 'timber');
        this.reward(s, 2, 'Driftwood gathered');
        p.audio.play('pickup', { pitch: 0.8, volume: 0.48 });
        break;
      case 'fruit':
        if (!site.fed && site.island.kind === 'grove') {
          site.fed = true;
          s.helped = true;
          p.hud.toast('A key among the fruit! The chest is unlocked.');
        } else p.hud.toast('Fruit packed');
        site.ripe = now + 25;
        p.viewModel.play('gather');
        this.scene.change(site, 'fruit');
        s.provisions = Math.min(8, s.provisions + 2);
        p.audio.play('heal', { pitch: 1.22, volume: 0.42 });
        break;
      case 'fish': return this.fish(s, site, now);
      case 'none':
        // A crew can split up mid-task. One can leave even with an incomplete beacon.
        if (!p.vehicle && dock(site.island, p.position)) this.sail(s, site.island);
        else if (now - s.castOff >= 1) p.hud.toast(action.hint);
        break;
    }
  }

  private show(s: Sailor, i: Island, goal: number, now: number) {
    const prompt = this.prompt(s, i, now);
    const state = s.p.vehicle?.state as SailingState | undefined;
    const line = this.fishing.get(s.p);
    const hooked = line ? Math.floor((now - line.bitesAt) * 10) / 10 : null;
    const warning = s.energy <= 24 && !!(s.provisions || s.fish);
    const display: VoyageDisplay = {
      stop: i.index, goal, lit: this.restored,
      coins: s.fleet.coins, provisions: s.provisions, fish: s.fish, energy: Math.ceil(s.energy),
      sail: s.fleet.sail, level: s.fleet.level,
      action: hooked !== null ? hooked >= 0 ? 'Reel in!' : 'Wait for a bite…' : prompt.action || (warning ? 'Eat to restore energy' : ''),
      key: hooked !== null || prompt.task === 'fish' ? 'fish' : prompt.action ? 'use' : warning ? 'eat' : '',
      hint: hooked !== null ? '' : prompt.hint, target: prompt.at, label: prompt.label, bite: hooked, cast: line?.at ?? null, cork: line?.cork.id ?? null,
      sailing: state ? { bearing: Math.round(state.yaw * 100) / 100, speed: Math.round(state.speed * 10) / 10 } : null,
      clock: Math.round(this.game.env.time * 96),
      salvage: this.scene.supplies, current: !!state && currentAt(this.scene.marks, state.x, state.z) > 0.05,
    };
    const code = JSON.stringify(display);
    if (s.last !== code) {
      this.game.clients.send(s.p, 'voyage', display);
      s.last = code;
    }
    s.next = now + (state || hooked !== null ? 0.095 : 0.12);
  }

  update(dt: number) {
    const now = this.game.clock.now;
    this.outfit.update();
    for (const s of this.people.values()) {
      const { p } = s;
      const here = this.near(p), site = this.sites[here.index];
      const reading = !p.vehicle && (p.hud.widgetHandle('islandLock').shown || p.hud.widgetHandle('sailingLog').shown);
      if (!p.vehicle && !here.index && s.energy < 100) {
        s.energy = Math.min(100, s.energy + 6 * dt);
        s.warning = 100;
      } else if (!reading && (p.vehicle || here.index) && this.endurance > 0) {
        const strength = p.vehicle ? currentAt(this.scene.marks, p.position.x, p.position.z) : 0;
        s.energy -= (p.vehicle || p.position.y < sea ? 100 + 235 * strength : 69) * dt / this.endurance;
        if (s.energy <= 0) { this.home(s, true); continue; }
        if (s.energy < 24 && s.warning > 24) {
          s.warning = 24;
          p.hud.toast(s.fish || s.provisions ? 'Low energy. Eat a ration or fish.' : 'Low energy. Find fruit or return to port.');
        }
      }
      p.speed = s.energy < 14 ? 0.76 : 1;
      if (!p.vehicle && p.position.y < sea - 2) s.atSea += dt;
      else s.atSea = 0;
      if (s.atSea > 7 || p.position.y < 25) { this.home(s, true); continue; }
      const line = this.fishing.get(p);
      if (line) {
        if (!p.vehicle && !dock(here, p.position) || p.vehicle && Math.abs(p.vehicle.state.speed) > 1.8) {
          this.fishing.cancel(p);
        } else if (now - line.bitesAt > hookWindow) {
          this.fishing.cancel(p);
          p.hud.toast('It got away');
        }
      }
      const pressed = p.input;
      if (pressed.pressed('KeyM')) this.journal(p, false);
      else if (pressed.pressed('KeyF')) { this.fish(s, site, now); s.next = 0; }
      else if (pressed.pressed('KeyR')) { this.eat(s); s.next = 0; }
      else if (pressed.pressed('KeyE')) { this.act(s, site, now); s.next = 0; }
      if (now >= s.next) {
        const i = this.near(p);
        this.show(s, i, this.nextGoal(s, i.index), now);
      }
    }
  }
}

/** Ready-to-play rules for an archipelago. Setup, start and update are ordinary
 * game callbacks. You can call them alongside your own rules and mountScene. */
export function voyage(plan: SeaChart, meta: GameMeta, options: VoyageOptions = {}): ServerDefinition {
  const rooms = new WeakMap<GameContext, Crew>();
  return {
    autoStart: true,
    setup(game) { rooms.set(game, new Crew(game, plan, meta, options)); },
    start(game) { rooms.get(game)!.start(); },
    update(game, dt) { rooms.get(game)!.update(dt); },
  };
}
