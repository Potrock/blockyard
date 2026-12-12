import { defineServer, Models, type Bot, type GameContext, type IconRef, type MenuHandle, type MenuOptions, type Player, type Vec3 } from '@platform';
import { guns, melee, navGrid, skipVote, throwables, type NavGrid, type SkipVote } from '@platform/kits';
import { postName, type DeployData } from './briefing';
import { callBackup, creditAssists, fieldSkill, setupCombat, updateBackup } from './field-skills';
import { TROOPER_VARIANTS } from './models';
import { STYLE } from './style';
import { makeBots, type Bots } from './bots';
import { CLASSES, CLASS_IDS, type ClassId } from './classes';
import { Conquest, type PostNews } from './conquest';
import { HEROES, HERO_IDS, usesSaber, type HeroId } from './heroes/defs';
import { HERO_GUNS, isHeroGun } from './heroes/guns';
import { FORCE } from './heroes/powers';
import { DEFLECTED, heroItems, setupHeroes, type Heroes } from './heroes/rules';
import { BOARD_COLUMNS, SKIPVOTE } from './hud';
import type { BattleState, RadarState, SoldierState } from './telemetry';
import { MAPS, mapById, type SpawnPoint } from './map';
import { fighterOf, hostile, match, teamFighters, type Fighter, type Post } from './match';
import { CONTEST_BP, MODES, RELAY_BP, ROTATION, type MatchPlan, type ModeId } from './modes';
import { suit } from './meta';
import { COLORS, shared } from './shared';
import { setupHits } from './hits'; // hits
import { setupSkies, updateSkies } from './skies'; // skies
import { other, TEAMS, type Team } from './teams';
import { BLASTERS, COOL_AFTER, COOL_FULL, defineWeapons, feedIcon, weaponFor, weaponName } from './weapons';
import { INTRO_HOLD, introOn, joinIntro, setupCinema, showEnd, startIntro, tickEnd } from './cinema'; // cinema

/**
 * Blockfront II. The modes share loadouts, spawn rules and the battle point economy.
 *
 * - **Conquest** (conquest.ts): each side starts with reinforcements (tickets). Every death costs
 *   one; holding fewer posts than the other side bleeds more. Out of tickets, a side loses; when
 *   the clock runs out, the side with more wins.
 * - **Overload**: control the moving relay. Only uncontested time in the zone drains signal.
 * - **Heroes vs Villains**: heroes from the start, fighting over a pool of shared lives.
 * - **Troopers** (classes.ts): Trooper, Heavy or Specialist, each with their side's blasters
 *   (weapons.ts: they overheat rather than run dry) and thermal detonators. They spawn at a post
 *   their side holds: the one they pick, or wherever the fight is.
 * - **Heroes** (heroes/): battle points (kills, captures) buy a turn as one of the side's heroes,
 *   one of each at a time, two a side at most: sabers, blocking, the Force.
 * - **Third person**: seen from over the shoulder (V: through the eyes instead).
 * - **Framing** (cinema.ts, its calls marked `cinema`): an opening fly-over over the map, everyone
 *   held meanwhile, and an end screen in place of the plain scoreboard.
 *
 * Bots fill each side to its size (people take their places), fight for the posts, and become
 * heroes too once they've earned it.
 */

/** A person's all-time numbers (`player.store`, `stats`). */
type AllTime = { games: number; wins: number; kills: number; deaths: number; heroes: number };
/** Most fighters a side, people included (a mode says how many it fills to: `Mode.side`). */
const MAX_SIDE = 16;
const RESPAWN = 5;
const INTERMISSION = 15;
/** Between a match skipped (a vote) and the next: a moment for the banner. */
const SKIP_PAUSE = 4;
/** The vote to skip's key (V is the camera's), and how long into a match it opens: the fly-over, then a moment. */
const SKIP_KEY = 'KeyN';
const SKIP_OPENS = 5;
/** Heroes a side may have in play at once. */
const HEROES_A_SIDE = 2;
/** Battle points. */
const BP = { kill: 100, headshot: 25, hero: 250, capture: 200, neutralise: 80 };
/** Achievements (meta.ts): the kills that are the Force's, the saber's, and all-time kills for `galactic_veteran`. */
const FORCE_KILLS = new Set<string>([FORCE.push, FORCE.pull, FORCE.leap, FORCE.choke, FORCE.lightning, FORCE.chain, FORCE.aura]);
const saberKill = (weapon: string | undefined) => !!weapon && (weapon.startsWith('saber_') || weapon === FORCE.rush || weapon === FORCE.throw);
const VETERAN = 100;
/** Seconds of protection spawning at their side's base. */
const BASE_PROTECT = 3;
/** The third-person camera: over the right shoulder, a few blocks back. */
const SHOULDER = { distance: 3.3, shoulder: { right: 0.65, up: 0.5 } };

const BOT_NAMES: [string[], string[]] = [
  [
    'Sgt. Varno',
    'Cpl. Jex',
    'Lt. Dray',
    'Pvt. Kallis',
    'Tamsin',
    'Oro Brask',
    'Hollis',
    'Keet',
    'Marn Vosk',
    'Pell',
    'Sgt. Idrin',
    'Coyle',
    'Zara Venn',
    'Pvt. Olan',
    'Dex Farro',
    'Nima',
  ],
  [
    'TK-421',
    'TK-327',
    'TK-117',
    'TK-808',
    'TK-512',
    'TK-930',
    'TK-246',
    'TK-661',
    'TK-775',
    'TK-139',
    'TK-904',
    'TK-358',
    'TK-213',
    'TK-487',
    'TK-622',
    'TK-091',
  ],
];

let fighters = match.fighters;
let running = false;
let startedAt = 0;
let overAt = 0;
/** How long this intermission lasts (a skip's is short). */
let intermission = INTERMISSION;
/** The vote to skip the match that's on (the platform's `skipVote` kit), and whether the match now over was skipped. */
let vote: SkipVote;
let skipped = false;
let lastSecond = -1;
let boardDirty = true;
let boardAt = 0;
/** Fighters a side a command asked for (null: the mode's). */
let sideOverride: number | null = null;
/** What the next match plays; where the public rotation has got to; the match menu in a room of one's own. */
let plan: MatchPlan = ROTATION[0];
let turn = 0;
let settings: MenuHandle | null = null;
let settingUp: Player | null = null;
let offered = false;
let joining: Team | null = null;
let conquest: Conquest;
let heroes: Heroes;
let bots: Bots;
let navs = new Map<string, NavGrid>();
/** The map's hotspots, where bots drift (the array the bots read: refilled for each map). */
const hotspots: Vec3[] = [];
let lastField = '';
let nextHud = 0;
/** Each side's been warned its reinforcements are low. */
const warned: [boolean, boolean] = [false, false];
const LOW_TICKETS = 0.2;
/** People told a hero's theirs to take. */
const heroTold = new Set<string>();

const heroMode = () => match.mode.heroes;
const sideSize = () => Math.min(MAX_SIDE, sideOverride ?? match.mode.side);
const planName = (m: MatchPlan) => `${MODES[m.mode].name} on ${mapById(m.map)?.name ?? m.map}`;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const teamColor = (t: Team | null) => (t === null ? '#e9edf2' : TEAMS[t].color);

// -------------------------------------------------------------------------------------------------
// Fighters: joining, sides, what they carry, where they spawn
// -------------------------------------------------------------------------------------------------

/** Per-round state. Team, loadout, appearance and camera preferences survive the restart. */
function freshRound() {
  return {
    menu: null,
    menuKey: '',
    botSlot: -1,
    lastDefeat: '',
    backupReady: 0,
    assists: 0,
    hero: null,
    wantHero: null,
    lastHero: null,
    spawnAt: null,
    bp: 0,
    earned: 0,
    heroesPlayed: [],
    score: 0,
    kills: 0,
    deaths: 0,
    captures: 0,
    contestTime: 0,
    diedAt: -1,
    firedAt: -99,
    radar: '',
    status: '',
  } satisfies Partial<Fighter>;
}

function addFighter(p: Player): Fighter {
  const team = joining ?? smallerSide(!p.bot);
  const f: Fighter = {
    ...freshRound(),
    player: p,
    team,
    cls: 'trooper',
    nextClass: 'trooper',
    ready: false,
    staging: !p.bot,
    powerReady: 0,
    powerUntil: 0,
    revealedUntil: 0,
    contributors: new Map(),
    coolant: new Map(),
    thirdPerson: true,
    classArmor: p.bot || (p.store.get<boolean>('classArmor') ?? !p.account),
  };
  fighters.set(p.id, f);
  p.color = TEAMS[team].color;
  boardDirty = true;
  return f;
}

// Specialists cover a push from outside the scoring area. Give each side the same mix
// of roles and experience, with one specialist in Overload and two in Conquest.
const SQUAD: [ClassId, number][] = [
  ['trooper', 0.58],
  ['heavy', 0.45],
  ['specialist', 0.53],
  ['trooper', 0.36],
  ['heavy', 0.61],
  ['trooper', 0.48],
  ['trooper', 0.5],
  ['specialist', 0.41],
  ['heavy', 0.55],
  ['trooper', 0.53],
];

function assignBot(game: GameContext, f: Fighter) {
  const bot = f.player as Bot;
  if (heroMode()) {
    bots.add(bot, 0.25 + game.rng.next() * 0.5);
    return;
  }
  const used = new Set(teamFighters(f.team).map((a) => a.botSlot));
  let slot = 0;
  while (used.has(slot)) slot++;
  f.botSlot = slot;
  const [role, skill] = SQUAD[slot % SQUAD.length];
  f.nextClass = role;
  bots.add(bot, skill);
}

/** The side with fewer on it (counting only people, for a person joining; then everyone). */
function smallerSide(person: boolean): Team {
  const count = (t: Team, people: boolean) => teamFighters(t).filter((f) => !people || !f.player.bot).length;
  if (person && count(0, true) !== count(1, true)) return count(0, true) < count(1, true) ? 0 : 1;
  return count(0, false) <= count(1, false) ? 0 : 1;
}

function dress(f: Fighter) {
  if (f.classArmor) {
    const variants = TROOPER_VARIANTS[f.team][CLASSES[f.cls].model];
    const index = f.player.bot ? [...f.player.name].reduce((n, c) => n + c.charCodeAt(0), 0) % variants.length : 0;
    f.player.setModel(Models.gltf(variants[index].url, { rig: 'humanoid', ...STYLE }));
    return;
  }
  f.player.setModel(null); // Leave a hero form and return to this player's own avatar.
  f.player.setUniform(suit(f.team, CLASSES[f.cls].model));
}

/** A trooper's kit: their class's blaster, a pistol, detonators; its health and pace. */
function arm(f: Fighter) {
  const p = f.player;
  const c = CLASSES[f.cls];
  const inv = p.inventory;
  inv.clear();
  inv.give(weaponFor(f.team, c.primary));
  inv.give(weaponFor(f.team, 'pistol'));
  inv.give('detonator', c.detonators);
  inv.select(0);
  p.maxHealth = c.health;
  p.health = c.health;
  p.speed = c.speed;
}

/** Their camera: over the shoulder, or through their eyes. */
function camera(f: Fighter) {
  const p = f.player;
  if (p.bot) return;
  if (f.thirdPerson)
    p.camera.orbit(p, { distance: SHOULDER.distance, min: SHOULDER.distance, max: SHOULDER.distance, shoulder: SHOULDER.shoulder, wheel: false });
  else p.camera.orbit(null);
}

/** Heroes of a side in play now. */
const heroesUp = (t: Team) => teamFighters(t).filter((f) => f.hero && f.player.alive).length;

/** Why a fighter can't be this hero now (null: they can). */
function heroRefusal(f: Fighter, id: HeroId): string | null {
  const h = HEROES[id];
  if (h.team !== f.team) return 'the other side';
  // Heroes vs Villains: any of their side's, as many of each as like.
  if (heroMode()) return null;
  if ([...fighters.values()].some((o) => o !== f && o.hero === id && o.player.alive)) return 'in play';
  if (heroesUp(f.team) - (f.hero && f.player.alive ? 1 : 0) >= HEROES_A_SIDE) return `${HEROES_A_SIDE} heroes out`;
  if (f.bp < h.cost) return `${h.cost} BP`;
  return null;
}

/** The middle of the post their side holds nearest them (where a hurt hero falls back to). */
function nearestHeld(p: Player): Vec3 | null {
  const f = fighterOf(p);
  if (!f) return null;
  let best: Vec3 | null = null;
  let bestD = Infinity;
  for (const post of conquest.held(f.team)) {
    const d = Math.hypot(post.spec.at.x - p.position.x, post.spec.at.z - p.position.z);
    if (d < bestD) {
      bestD = d;
      best = { ...post.spec.at };
    }
  }
  return best;
}

/** Keep the last approach out of a base open for a counterattack. On a clean sweep the
 * leading side still scores for all posts, but reinforcements arrive from one post back. */
function spawnable(t: Team): Post[] {
  const held = conquest.held(t);
  if (match.mode.id === 'conquest' && held.length === match.posts.length - 1) {
    held.splice(t === 0 ? held.length - 1 : 0, 1);
  }
  return held.filter((p) => p.spec.locked || p.count[other(t)] === 0);
}

/** The post a fighter spawns at: their pick if it's still theirs to spawn at, else the front. */
function spawnPost(f: Fighter): Post {
  const ok = spawnable(f.team);
  const picked = f.spawnAt ? ok.find((p) => p.spec.id === f.spawnAt) : undefined;
  if (picked) return picked;
  return conquest.front(f.team, ok) ?? match.posts[f.team === 0 ? 0 : match.posts.length - 1];
}

/** Prefer space to move and a clear way out of the post, then face that route. */
function spawnPoint(game: GameContext, f: Fighter, post: Post): SpawnPoint {
  const others = [...fighters.values()].filter((o) => o !== f && o.player.alive && !o.staging);
  const goals = conquest.objectives(f.team);
  const objective = goals.sort((a, b) => Math.abs(a.spec.at.x - post.spec.at.x) - Math.abs(b.spec.at.x - post.spec.at.x))[0];
  const aim = objective?.spec.at ?? match.map.posts[2].at;
  let best = post.spec.spawns[0];
  let bestScore = -Infinity;
  for (const sp of post.spec.spawns) {
    const eye = { x: sp.x, y: sp.y + 1.6, z: sp.z };
    let near = 45,
      room = 5,
      seen = false;
    for (const other of others) {
      const e = other.player;
      const d = Math.hypot(e.position.x - sp.x, e.position.z - sp.z, e.position.y - sp.y);
      room = Math.min(room, d);
      if (other.team === f.team) continue;
      near = Math.min(near, d);
      if (!seen && d < 50 && game.world.lineOfSight(e.eye, eye)) seen = true;
    }
    const face = Math.atan2(sp.x - aim.x, sp.z - aim.z);
    let yaw = face,
      sight = -Infinity;
    for (const a of [face, face - 0.58, face + 0.58, sp.yaw, face - 1.12, face + 1.12]) {
      const dir = { x: -Math.sin(a), y: 0, z: -Math.cos(a) };
      const hit = game.world.raycast(eye, dir, 12);
      const open = hit ? Math.hypot(hit.point.x - eye.x, hit.point.z - eye.z) : 12;
      const score = open + 5 * Math.cos(a - face);
      if (score > sight) {
        sight = score;
        yaw = a;
      }
    }
    const score = near - (seen ? 35 : 0) + sight + room * 2 - (room < 1.3 ? 70 : 0) + game.rng.next() * 7;
    if (score > bestScore) {
      bestScore = score;
      best = { ...sp, yaw };
    }
  }
  return best;
}

/** Into the fight: at a post, as a trooper of their class or the hero they picked (paid for now). */
function spawn(game: GameContext, f: Fighter, staging = false) {
  const p = f.player;
  f.staging = staging;
  f.cls = f.nextClass;
  f.powerReady = f.powerUntil = f.revealedUntil = 0;
  f.firedAt = -99;
  f.contributors.clear();
  f.coolant.clear();
  const base = match.posts.find((post) => post.spec.locked && post.owner === f.team);
  const post = staging && base ? base : spawnPost(f);
  const sp = spawnPoint(game, f, post);
  const hero = heroMode() ? heroFor(f) : f.wantHero && !heroRefusal(f, f.wantHero) ? f.wantHero : null;
  if (f.wantHero && !hero && !p.bot) p.hud.toast(`${HEROES[f.wantHero].name} isn't free: back to ${CLASSES[f.cls].name}`);
  f.wantHero = null;
  if (f.hero) heroes.end(p);
  f.hero = null;
  p.revive();
  p.freeze(staging || game.clock.now < startedAt, { weapons: true });
  p.teleport({ x: sp.x, y: sp.y + 0.05, z: sp.z }, sp.yaw, 0);
  if (hero) becomeHero(game, f, hero);
  else {
    f.hero = null;
    dress(f);
    arm(f);
  }
  p.health = p.maxHealth;
  // Longer at their base: a side pushed back to it isn't cut down coming out of the door.
  p.protect(Math.max(0, startedAt - game.clock.now) + (post.spec.locked ? BASE_PROTECT : 1.5));
  f.diedAt = -1;
  f.menu?.close();
  camera(f);
  if (p.bot) bots.reset(p);
  else if (!staging) p.audio.play('respawn');
}

/** Keep a person's pick. Bots fill the missing roles, including a ranged hero on each side. */
function heroFor(f: Fighter): HeroId {
  const mine = HERO_IDS.filter((id) => HEROES[id].team === f.team);
  if (f.wantHero && mine.includes(f.wantHero)) return f.wantHero;
  if (!f.player.bot) return f.lastHero ?? mine[0];
  const allies = teamFighters(f.team).filter((o) => o !== f && !o.staging);
  const count = (id: HeroId) => allies.filter((o) => (o.hero ?? o.lastHero) === id).length;
  return mine.sort((a, b) => count(a) - count(b) || Number(usesSaber(a)) - Number(usesSaber(b)))[0];
}

/** (`cheat`: the `hero` command's, which earns no achievement.) */
function becomeHero(game: GameContext, f: Fighter, id: HeroId, cheat = false) {
  const h = HEROES[id];
  if (cheat && f.staging) {
    f.staging = false;
    f.menu?.close();
    f.player.freeze(game.clock.now < startedAt, { weapons: true });
  }
  f.powerUntil = 0;
  if (f.hero !== id && !heroMode()) f.bp -= h.cost;
  f.hero = id;
  f.lastHero = id;
  if (!f.staging && !f.heroesPlayed.includes(id)) f.heroesPlayed.push(id); // cinema
  heroes.become(f.player, id);
  boardDirty = true;
  // (In Heroes vs Villains everyone's a hero all the time: no fanfare.)
  if (heroMode()) return;
  game.hud.feed([{ text: f.player.name, color: TEAMS[f.team].color }, ` is ${h.name}`]);
  game.hud.banner(h.name.toUpperCase(), `${h.title} · for the ${TEAMS[f.team].name}`, { color: h.blade, duration: 2.2 });
  game.audio.play('hero_arrives');
  // An achievement (meta.ts): a hero paid for with battle points.
  if (!cheat && !f.player.bot) f.player.achieve('chosen_one');
}

/** The first deployment waits for a choice. Later menus queue the next life, including during respawn. */
function spawnMenu(game: GameContext, f: Fighter) {
  const p = f.player;
  if (p.bot || p === settingUp || match.phase !== 'playing') return;
  const allowed = spawnable(f.team);
  if (f.spawnAt && !allowed.some((post) => post.spec.id === f.spawnAt)) f.spawnAt = null;
  const heroes = HERO_IDS.filter((id) => HEROES[id].team === f.team);
  const locked = heroes.map((id) => heroRefusal(f, id));
  if (f.wantHero && heroRefusal(f, f.wantHero)) f.wantHero = null;
  const data: DeployData = {
    team: f.team,
    map: match.map.id,
    mode: match.mode.id,
    privateRoom: game.room !== 'public',
    stage: f.staging ? 'deploy' : p.alive ? 'queue' : 'respawn',
    wait: p.alive ? 0 : Math.max(0, Math.ceil(RESPAWN - (game.clock.now - f.diedAt))),
    balance: heroMode() ? match.tickets[f.team] : f.bp,
    role: f.wantHero ?? (heroMode() ? (f.lastHero ?? heroFor(f)) : f.nextClass),
    selected: f.spawnAt,
    front: spawnPost(f).spec.id,
    posts: match.posts.map((post) => ({
      id: post.spec.id,
      owner: post.owner,
      unsafe: !allowed.includes(post),
    })),
    relay: match.relay?.live.spec.id ?? null,
    defeat: p.alive ? '' : f.lastDefeat,
    thirdPerson: f.thirdPerson,
    classArmor: f.classArmor,
  };
  const key = JSON.stringify([data, locked, vote.voted(p)]);
  if (f.menu?.open && key === f.menuKey) return;
  f.menuKey = key;
  // Apply choices immediately but publish them together on the next tick. Quick taps share
  // one set of callbacks even when a player selects a class, appearance and post at once.
  const refresh = () => {
    f.menuKey = '';
  };
  const role = data.role in CLASSES ? CLASSES[data.role as ClassId].name : HEROES[data.role as HeroId].name;
  const go = data.stage === 'queue' ? 'Queue for next life' : data.stage === 'respawn' ? 'Deploy in ' + data.wait + 's' : 'Deploy';
  const sections: MenuOptions['sections'] = [];
  if (!heroMode())
    sections.push({
      title: 'Class',
      entries: CLASS_IDS.map((id) => ({
        icon: { item: weaponFor(f.team, CLASSES[id].primary), view: 'side' } as IconRef,
        label: CLASSES[id].name,
        note: CLASSES[id].blurb,
        active: data.role === id,
        onSelect: () => {
          f.nextClass = id;
          f.wantHero = null;
          refresh();
        },
      })),
    });
  sections.push(
    {
      title: 'Heroes',
      entries: heroes.map((id, i) => ({
        icon: { item: HEROES[id].weapon, view: 'side' } as IconRef,
        label: HEROES[id].name,
        note: HEROES[id].title,
        detail: locked[i] ?? (heroMode() ? '' : HEROES[id].cost + ' BP'),
        disabled: locked[i] !== null,
        active: data.role === id,
        onSelect: () => {
          if (heroRefusal(f, id)) return;
          f.wantHero = id;
          refresh();
        },
      })),
    },
    {
      title: 'Deploy at',
      entries: [
        {
          label: 'Front line',
          note: 'Nearest safe post',
          active: f.spawnAt === null,
          onSelect: () => {
            f.spawnAt = null;
            refresh();
          },
        },
        ...match.posts.map((post) => ({
          label: post.spec.id + ' · ' + postName(post.spec.name),
          note: post.spec.locked ? 'Home base' : 'Forward post',
          disabled: !allowed.includes(post),
          active: f.spawnAt === post.spec.id,
          onSelect: () => {
            if (spawnable(f.team).includes(post)) f.spawnAt = post.spec.id;
            refresh();
          },
        })),
      ],
    },
    {
      title: 'Go',
      entries: [
        { label: go, note: role, onSelect: () => f.menu?.close() },
        {
          label: vote.voted(p) ? 'Take back your vote to skip' : 'Vote to skip this match',
          note: match.mode.name + ' on ' + match.map.name,
          onSelect: () => {
            const reason = vote.toggle(p);
            if (reason) p.hud.toast(reason);
            if (f.menu?.open) refresh();
          },
        },
        {
          label: f.thirdPerson ? 'Third person' : 'First person',
          onSelect: () => {
            f.thirdPerson = !f.thirdPerson;
            if (p.alive) camera(f);
            refresh();
          },
        },
        ...(!heroMode()
          ? [
              {
                label: f.classArmor ? 'Class armor' : 'My avatar',
                active: f.classArmor,
                onSelect: () => {
                  f.classArmor = !f.classArmor;
                  p.store.set('classArmor', f.classArmor);
                  if (p.alive && !f.hero) dress(f);
                  refresh();
                },
              },
            ]
          : []),
      ],
    },
  );
  if (data.privateRoom)
    sections.push({
      title: 'Room',
      entries: [{ label: 'Match settings', onSelect: () => matchMenu(game, p) }],
    });
  const options = {
    title: TEAMS[f.team].name,
    subtitle: role + '  ·  ' + data.balance + (heroMode() ? ' team lives' : ' BP') + '  ·  ' + go,
    view: { name: 'bf-deploy', data },
    sections,
  };
  if (f.menu?.open) f.menu.update(options);
  else
    f.menu = p.hud.menu({
      ...options,
      onClose: () => {
        f.menu = null;
        if (f.staging && p !== settingUp && p.alive && fighters.get(p.id) === f && match.phase === 'playing') spawn(game, f);
      },
    });
}

/** Bots fill each side to its size; people take their places. */
function balanceBots(game: GameContext) {
  // A new private room lists its occupants on the invite screen. Wait for the host to
  // choose a mode before filling its slots or starting a battle in the background.
  if (game.room !== 'public' && !offered) return;
  const used = new Set(game.players.map((p) => p.name));
  for (const t of [0, 1] as Team[]) {
    const mine = teamFighters(t);
    const people = mine.filter((f) => !f.player.bot).length;
    const theirs = mine.filter((f) => f.player.bot).map((f) => f.player);
    const want = Math.max(0, sideSize() - people);
    if (theirs.length < want)
      for (let i = theirs.length; i < want; i++) {
        const name = BOT_NAMES[t].find((n) => !used.has(n)) ?? `${t ? 'TK' : 'Pvt.'} ${game.players.length + 100}`;
        used.add(name);
        joining = t;
        game.bots.add(name);
        joining = null;
      }
    else if (theirs.length > want) {
      const out = [...theirs].sort((a, b) => (fighters.get(a.id)?.score ?? 0) - (fighters.get(b.id)?.score ?? 0)).slice(0, theirs.length - want);
      for (const b of out) game.bots.remove(b);
    }
  }
}

// -------------------------------------------------------------------------------------------------
// Deaths, points, the posts changing hands
// -------------------------------------------------------------------------------------------------

const killIcon = (weapon: string): IconRef | null =>
  feedIcon(weapon) ?? (weapon.startsWith('saber_') || isHeroGun(weapon) ? { item: weapon, view: 'side' } : null);

function earn(f: Fighter, points: number) {
  f.bp += points;
  f.earned += points; // cinema
  f.score += points;
  boardDirty = true;
}

function onDeath(game: GameContext, victim: Player, source: unknown, weapon: string | undefined, headshot: boolean) {
  const v = fighters.get(victim.id);
  if (!v || match.phase !== 'playing') return;
  v.staging = false;
  v.lastDefeat = '';
  v.powerUntil = v.revealedUntil = 0;
  v.deaths++;
  v.diedAt = game.clock.now;
  conquest.died(v.team);
  const wasHero = v.hero;
  if (wasHero) {
    heroes.end(victim);
    v.hero = null;
    if (!heroMode()) game.hud.feed([{ text: `${HEROES[wasHero].name} has fallen`, color: HEROES[wasHero].blade }]);
  }
  boardDirty = true;
  const killer = typeof source === 'object' && source !== null && (source as Player).kind === 'player' ? (source as Player) : null;
  const k = killer && killer !== victim ? fighters.get(killer.id) : undefined;
  creditAssists(v, k, game.clock.now, earn);
  const icon = weapon ? killIcon(weapon) : null;
  if (k && killer) {
    k.kills++;
    earn(k, BP.kill + (headshot ? BP.headshot : 0) + (wasHero ? BP.hero : 0));
    if (!killer.bot)
      killer.hud.pop(wasHero ? 'HERO DOWN' : headshot ? 'HEADSHOT' : 'KILL', {
        sub: `+${BP.kill + (headshot ? BP.headshot : 0) + (wasHero ? BP.hero : 0)}`,
        color: COLORS.yellow,
      });
    game.hud.feed([
      { text: killer.name, color: TEAMS[k.team].color },
      ...(icon ? [{ icon }] : weapon ? [` ${weaponName(weapon)} `] : [' ✕ ']),
      ...(headshot ? ['⌖'] : []),
      { text: victim.name, color: TEAMS[v.team].color },
    ]);
    v.lastDefeat = killer.name + (weapon ? '  ·  ' + (k.hero && weapon.startsWith('saber_') ? 'Saber' : (HERO_GUNS[weapon]?.name ?? weaponName(weapon))) : '');
    if (!victim.bot) victim.hud.banner('DEFEATED', v.lastDefeat, { color: COLORS.red, duration: 0.85 });
    // Achievements (meta.ts), a person's.
    if (!killer.bot) {
      killer.achieve('dont_get_cocky');
      if (wasHero && !k.hero) killer.achieve('giant_killer');
      if (saberKill(weapon)) killer.achieve('elegant_weapon');
      if (weapon && FORCE_KILLS.has(weapon)) killer.achieve('use_the_force');
      if (weapon === DEFLECTED) killer.achieve('return_to_sender');
      if ((killer.store.get<AllTime>('stats')?.kills ?? 0) + k.kills >= VETERAN) killer.achieve('galactic_veteran');
    }
    // The death cam: a moment on the ground, then round whoever did it until they deploy again.
    if (!victim.bot)
      game.clock.after(0.9, () => {
        if (!victim.alive && killer.alive && fighters.get(victim.id) === v && fighters.get(killer.id) === k && match.phase === 'playing')
          victim.camera.orbit(killer, { distance: 6, min: 6, max: 6, wheel: false });
      });
  } else {
    game.hud.feed([{ text: victim.name, color: TEAMS[v.team].color }, weapon === 'detonator' ? ' held the detonator too long' : ' fell']);
  }
  if (!victim.bot)
    game.clock.after(1, () => {
      if (!victim.alive && fighters.get(victim.id) === v && match.phase === 'playing') spawnMenu(game, v);
    });
}

function onPost(game: GameContext, n: PostNews) {
  if (n.t === 'contest') return earn(n.fighter, CONTEST_BP);
  const where = n.post.spec.id + ' · ' + postName(n.post.spec.name);
  if (n.t === 'shift') {
    game.hud.banner('RELAY MOVED', where, { color: COLORS.yellow, duration: 1.8 });
    game.audio.play('post_gained');
    return;
  }
  if (n.t === 'signal') {
    for (const f of n.by) {
      f.captures++;
      earn(f, RELAY_BP);
    }
    return;
  }
  const t = TEAMS[n.team];
  if (n.t === 'captured') {
    for (const f of n.by) {
      f.captures++;
      earn(f, BP.capture);
      if (f.player.bot) continue;
      f.player.hud.pop('POST CAPTURED', { sub: `+${BP.capture}`, color: t.color });
      f.player.achieve('high_ground');
    }
    game.hud.feed([{ text: t.short, color: t.color }, ` took ${where}`]);
    for (const f of fighters.values()) {
      if (f.player.bot) continue;
      f.player.audio.play(f.team === n.team ? 'post_gained' : 'post_lost');
      if (f.team !== n.team) f.player.hud.banner('POST LOST', where, { color: COLORS.red, duration: 1.8 });
    }
  } else {
    for (const f of n.by) {
      earn(f, BP.neutralise);
      if (!f.player.bot) f.player.hud.pop('NEUTRALISED', { sub: `+${BP.neutralise}`, color: t.color });
    }
    game.hud.feed([{ text: t.short, color: t.color }, ` neutralised ${where}`]);
  }
  boardDirty = true;
}

/** The match is over, `winner` taking it. (`cheat`: ended by the `win` command, which earns no achievements.) */
function endMatch(game: GameContext, winner: Team | null, cheat = false) {
  if (match.phase === 'over') return;
  match.phase = 'over';
  settings?.close();
  overAt = game.clock.now;
  intermission = INTERMISSION;
  vote.reset();
  const alltime = new Map<string, string>(); // cinema
  for (const f of fighters.values()) {
    const p = f.player;
    p.freeze(true, { weapons: true });
    f.menu?.close();
    if (p.bot) continue;
    const won = f.team === winner;
    if (winner !== null) p.audio.play(won ? 'victory' : 'defeat');
    if (f.staging || cheat) continue;
    // All-time numbers, kept for their account (a guest's for the visit).
    const s = p.store.get<AllTime>('stats') ?? { games: 0, wins: 0, kills: 0, deaths: 0, heroes: 0 };
    s.games++;
    if (won) s.wins++;
    s.kills += f.kills;
    s.deaths += f.deaths;
    s.heroes = (s.heroes ?? 0) + f.heroesPlayed.length;
    p.store.set('stats', s);
    alltime.set(p.id, `All time · ${s.wins} ${s.wins === 1 ? 'win' : 'wins'} in ${s.games} · ${s.kills} kills`);
    // Achievements (meta.ts): a match played out, and won.
    p.achieve('reporting_for_duty');
    if (won) p.achieve('medal_ceremony');
  }
  // What's next: the rotation's next match in a public room; the same again in one's own.
  if (game.room === 'public') plan = ROTATION[++turn % ROTATION.length];
  scoreboard(game);
  // cinema: the end screen (the result, the top three, their own match, what's next).
  showEnd(winner, { mode: MODES[plan.mode].name, map: mapById(plan.map)?.name ?? plan.map }, INTERMISSION, alltime);
}

/**
 * The vote to skip passed: the match is over without being played out. Nobody wins, nothing goes
 * on anyone's all-time numbers, and no achievements. Everyone stops where they are, and a few
 * seconds later the next match is on: the rotation's next in a public room, and in one's own the
 * rotation's after this one (the same again would be no skip).
 */
function skipMatch(game: GameContext) {
  if (match.phase === 'over') return;
  const was = planName({ mode: match.mode.id, map: match.map.id });
  match.phase = 'over';
  settings?.close();
  skipped = true;
  overAt = game.clock.now;
  intermission = SKIP_PAUSE;
  for (const f of fighters.values()) {
    f.player.freeze(true, { weapons: true });
    f.menu?.close();
  }
  if (game.room === 'public') plan = ROTATION[++turn % ROTATION.length];
  else {
    const at = ROTATION.findIndex((m) => m.mode === match.mode.id && m.map === match.map.id);
    plan = ROTATION[(at + 1) % ROTATION.length];
  }
  game.hud.banner('SKIPPED', `The vote's in · next up: ${planName(plan)}`, { color: COLORS.yellow, duration: SKIP_PAUSE - 0.3 });
  game.hud.feed([`The vote passed: ${was} skipped`]);
}

// -------------------------------------------------------------------------------------------------
// Blasters cool while the trigger rests
// -------------------------------------------------------------------------------------------------

function cool(game: GameContext, dt: number) {
  const g = guns.of(game);
  if (!g) return;
  const now = game.clock.now;
  for (const f of fighters.values()) {
    const p = f.player;
    if (!p.alive || now - f.firedAt < COOL_AFTER) continue;
    const held = g.held(p);
    for (const stack of p.inventory.slots) {
      const def = stack && (BLASTERS[stack.item] ?? HERO_GUNS[stack.item]);
      if (!stack || !def) continue;
      if (held?.item === stack.item && g.reloading(p)) continue;
      const a = g.ammo(p, stack.item);
      if (!a || a.magazine >= def.magazine) continue;
      const acc = (f.coolant.get(stack.item) ?? 0) + (def.magazine / COOL_FULL) * dt;
      const whole = Math.floor(acc);
      f.coolant.set(stack.item, acc - whole);
      if (whole > 0) g.setAmmo(p, stack.item, { magazine: Math.min(def.magazine, a.magazine + whole) });
    }
  }
}

// -------------------------------------------------------------------------------------------------
// HUD
// -------------------------------------------------------------------------------------------------

function scoreboard(game: GameContext, show = false) {
  const left = Math.max(0, Math.min(match.mode.time, match.mode.time - (game.clock.now - startedAt))); // cinema: full during the fly-over
  const rows = [...fighters.values()]
    .sort((a, b) => a.team - b.team || b.score - a.score)
    .map((f) => ({
      name: `${f.hero ? `${HEROES[f.hero].name} · ` : ''}${f.player.name}${f.player.bot ? ' ·bot' : ''}`,
      values: [f.score, f.kills, f.assists, f.deaths, ...(match.mode.posts ? [f.captures] : [])],
      color: TEAMS[f.team].color,
      player: f.player,
    }));
  const objective = match.relay ? 'Obj = seconds held  ·  ' : match.mode.posts ? 'Obj = captures  ·  ' : '';
  const sides = `${TEAMS[0].short} ${match.tickets[0]} · ${TEAMS[1].short} ${match.tickets[1]}`;
  game.hud.scoreboard({
    title: `${match.map.name.toUpperCase()} · ${match.mode.name.toUpperCase()}`,
    columns: [...BOARD_COLUMNS, ...(match.mode.posts ? ['Obj'] : [])],
    rows,
    footer:
      match.phase === 'over'
        ? `${sides} · next: ${planName(plan)} in ${Math.max(0, Math.ceil(intermission - (game.clock.now - overAt)))}`
        : `${objective}${sides} · ${fmt(left)} left`,
    show,
  });
}

/** A shared objective snapshot, plus each player's own state and their permitted radar contacts. */
function battleHud(game: GameContext) {
  const now = game.clock.now;
  if (now < nextHud) return;
  nextHud = now + 0.1;
  const relay = match.relay;
  const field: BattleState = {
    mode: match.mode.id,
    map: match.map.id,
    time: fmt(Math.ceil(Math.min(match.mode.time, Math.max(0, match.mode.time - (now - startedAt))))),
    tickets: match.tickets,
    relay: relay && { id: relay.live.spec.id, next: relay.next.spec.id, left: Math.ceil(relay.left) },
    posts: !match.mode.posts
      ? []
      : match.posts.map((p) => ({
          id: p.spec.id,
          owner: p.owner,
          control: Math.round(p.control * 100),
          moving: p.moving,
          count: p.count,
        })),
  };
  const key = JSON.stringify(field);
  if (lastField !== key) game.clients.send('all', 'bf.field', field);
  lastField = key;
  const active = [...fighters.values()].filter((f) => !f.staging && f.player.alive);
  for (const f of fighters.values()) {
    if (!f.ready) continue;
    const p = f.player;
    const available = HERO_IDS.filter((id) => HEROES[id].team === f.team);
    const ready = !f.hero && available.some((id) => !heroRefusal(f, id));
    const zone = p.alive && !f.staging && match.mode.posts ? conquest.postOf(p) : null;
    const self: SoldierState = {
      team: f.team,
      role: f.cls,
      hero: f.hero,
      points: f.bp,
      cost: Math.min(...available.map((id) => HEROES[id].cost)),
      ready,
      cooldown: Math.max(0, Math.ceil(f.powerReady - now)),
      duration: Math.max(0, Math.ceil(f.powerUntil - now)),
      zone: zone && !zone.spec.locked && (!relay || relay.live === zone) ? zone.spec.id : null,
      scanned: f.revealedUntil > now,
      backupCooldown: Math.max(0, Math.ceil(f.backupReady - now)),
    };
    const status = JSON.stringify(self);
    if (f.status !== status) game.clients.send(p, 'bf.self', self);
    f.status = status;
    if (ready && !heroTold.has(p.id)) p.audio.play('ui_hero_ready');
    if (ready) heroTold.add(p.id);
    else heroTold.delete(p.id);

    const radar: RadarState = { friends: [], enemies: [], heroes: [] };
    for (const o of active) {
      if (o === f) continue;
      if (o.team === f.team) radar.friends.push(o.player.id);
      else if (now - o.firedAt < 1.6 || o.revealedUntil > now) radar.enemies.push(o.player.id);
      else continue;
      if (o.hero) radar.heroes.push(o.player.id);
    }
    const call = match.backup.get(f.team);
    if (call) radar.backup = call.marker;
    const contacts = JSON.stringify(radar);
    if (contacts !== f.radar) game.clients.send(p, 'bf.radar', radar);
    f.radar = contacts;
  }
}

// -------------------------------------------------------------------------------------------------
// Choosing the match: a public room goes round the rotation; a room of one's own picks (M)
// -------------------------------------------------------------------------------------------------

const MAP_ICONS: Record<string, string> = { spaceport: 'sandstone', frostline: 'snow_block', verdant: 'grass_block' };
const MODE_ICONS: Record<ModeId, IconRef> = {
  conquest: { item: 'imp_rifle', view: 'side' },
  overload: { block: 'glowstone' },
  hvv: { item: 'saber_vader', view: 'side' },
};

function matchMenu(game: GameContext, p: Player) {
  if (game.room === 'public') {
    p.hud.toast(`Next up · ${planName(ROTATION[(turn + 1) % ROTATION.length])} · N to vote to skip`);
    return;
  }
  if (settings?.open) {
    p.hud.toast('Someone is already choosing the next match');
    return;
  }
  settingUp = p;
  const menu = fighterOf(p)?.menu;
  const returnToMenu = menu?.open;
  menu?.close();
  let starting = false;
  const pick: MatchPlan = { mode: match.mode.id, map: match.map.id };
  // Selections change the view only. Replacing the callbacks would drop quick successive taps
  // (mode, map, start) made before the first server response reaches the player.
  const view = () => ({ name: 'bf-operations', data: { ...pick } });
  const choose = (part: Partial<MatchPlan>) => {
    Object.assign(pick, part);
    settings?.update({ view: view(), subtitle: planName(pick) });
  };
  const sections: MenuOptions['sections'] = [
    {
      title: 'Mode',
      entries: Object.values(MODES).map((m) => ({ icon: MODE_ICONS[m.id], label: m.name, note: m.goal, onSelect: () => choose({ mode: m.id }) })),
    },
    {
      title: 'Map',
      entries: MAPS.map((m) => ({ icon: { block: MAP_ICONS[m.id] ?? 'sandstone' }, label: m.name, note: m.blurb, onSelect: () => choose({ map: m.id }) })),
    },
    {
      title: 'Go',
      entries: [
        {
          icon: { block: 'glowstone' },
          label: 'Start the match',
          onSelect: () => {
            starting = true;
            plan = { ...pick };
            settings?.close();
            game.hud.feed([{ text: p.name, color: COLORS.yellow }, ` started ${planName(plan)}`]);
            game.restart();
          },
        },
      ],
    },
  ];
  const firstSetup = !offered;
  settings = p.hud.menu({
    title: 'Private match',
    view: view(),
    subtitle: planName(pick),
    sections,
    onClose: () => {
      settings = null;
      settingUp = null;
      const f = fighters.get(p.id);
      if (firstSetup) {
        offered = !!f || [...fighters.values()].some((o) => o.ready);
        if (!starting) balanceBots(game);
      }
      if (!starting && f && (returnToMenu || f.staging || !p.alive) && running && match.phase === 'playing') spawnMenu(game, f);
    },
  });
}

// -------------------------------------------------------------------------------------------------
// The game
// -------------------------------------------------------------------------------------------------

export default defineServer(shared, {
  // Its kinds of item: thermal detonators (first: one being cooked takes the fire button), blasters, sabers
  // (the heroes', `heroes/saber.ts`).
  items: [throwables(), guns(), melee({ fist: false }), ...heroItems()],
  setup(game) {
    match.fighters = fighters = new Map();
    match.phase = 'playing';
    match.map = MAPS[0];
    running = false;
    sideOverride = null;
    plan = ROTATION[0];
    turn = 0;
    settings = null;
    settingUp = null;
    offered = false;
    lastField = '';
    nextHud = 0;
    conquest = new Conquest(game);
    defineWeapons(game);
    setupSkies(game); // skies
    setupHits(game); // hits
    // Only fall back when there are actual command posts to regroup at.
    heroes = setupHeroes(game, { teamOf: (p) => fighterOf(p)?.team ?? null, hostile, retreat: (p) => (heroMode() ? null : nearestHeld(p)) });
    heroes.define();
    setupCinema(game); // cinema: the end screen
    game.hud.define('skipvote', SKIPVOTE);
    vote = skipVote(game, {
      people: () => [...fighters.values()].map((f) => f.player),
      playing: () => match.phase === 'playing',
      match: () => ({ mode: match.mode.name, map: match.map.name }),
      color: (p) => teamColor(fighterOf(p)?.team ?? null),
      skip: () => skipMatch(game),
      opens: INTRO_HOLD + SKIP_OPENS,
    });
    navs = new Map(MAPS.map((m) => [m.id, navGrid(game, { bounds: m.bounds })]));
    bots = makeBots(game, () => navs.get(match.map.id) ?? null, hotspots, conquest, heroes.botHooks);

    game.events.on('playerJoin', ({ player }) => {
      // Signed in for the first time since claiming their name: the numbers kept by it are theirs.
      if (player.adopted) {
        const old = game.store.get<AllTime>(`stats:${player.adopted}`);
        if (old) player.store.set('stats', old);
        game.store.delete(`stats:${player.adopted}`);
      }
      const f = fighters.get(player.id) ?? addFighter(player);
      if (player.bot && running) assignBot(game, f);
      if (running && match.phase === 'playing') spawn(game, f, !player.bot);
      if (!player.bot) {
        balanceBots(game);
        game.hud.feed([{ text: player.name, color: TEAMS[f.team].color }, ` joined the ${TEAMS[f.team].name}`]);
        // One more to count in a vote to skip.
        vote.joined(player);
      }
    });
    game.events.on('playerReady', ({ player }) => {
      const f = fighters.get(player.id);
      if (!f || !running || player.bot) return;
      f.ready = true;
      f.status = f.radar = lastField = '';
      nextHud = 0;
      if (match.phase !== 'playing') {
        const remaining = intermission - (game.clock.now - overAt);
        if (remaining > 0) player.hud.banner(skipped ? 'SKIPPED' : 'MATCH OVER', 'Up next · ' + planName(plan), { duration: remaining });
        return;
      }
      joinIntro(game, f);
      // A room of one's own: the first one in picks what to play; anyone else, what they fight as.
      if (game.room !== 'public' && !offered && !settingUp) matchMenu(game, player);
      else spawnMenu(game, f);
    });
    game.events.on('playerLeave', ({ player }) => {
      const f = fighters.get(player.id);
      fighters.delete(player.id);
      if (player === settingUp) {
        settings?.close();
        settingUp = null;
      }
      f?.menu?.close();
      if (f?.hero) heroes.end(player);
      heroTold.delete(player.id);
      bots.remove(player);
      bots.forget(player);
      boardDirty = true;
      if (!player.bot) balanceBots(game);
      // Their vote goes, and the rest are counted again (last: a vote to skip may end the match).
      vote.left(player);
    });
    game.events.on('playerDeath', ({ player, source, weapon, headshot }) => onDeath(game, player, source, weapon, !!headshot));
    game.events.on('shot', ({ player }) => {
      const f = fighters.get(player.id);
      if (f) f.firedAt = game.clock.now;
    });
    setupCombat(game);

    game.commands.register('bots', {
      usage: '<n>',
      help: 'Fill each side up to n fighters',
      cheat: true,
      run: ([n], g) => {
        sideOverride = Math.max(0, Math.min(MAX_SIDE, Math.floor(Number(n)) || 0));
        balanceBots(g);
        return `${sideSize()} a side`;
      },
    });
    game.commands.register('bp', {
      usage: '<n>',
      help: 'Give yourself battle points',
      cheat: true,
      run: ([n], _g, p) => {
        const f = fighterOf(p);
        if (!f) return 'not fighting';
        f.bp += Number(n) || 1000;
        return `${f.bp} BP`;
      },
    });
    game.commands.register('hero', {
      usage: `<${HERO_IDS.join('|')}>`,
      help: 'Become a hero now',
      cheat: true,
      complete: () => HERO_IDS,
      run: ([id], g, p) => {
        const f = fighterOf(p);
        if (!f || !HERO_IDS.includes(id as HeroId)) return `heroes: ${HERO_IDS.join(', ')}`;
        const h = HEROES[id as HeroId];
        if (h.team !== f.team) setSide(g, f, h.team);
        f.bp = Math.max(f.bp, h.cost);
        becomeHero(g, f, id as HeroId, true);
        return h.name;
      },
    });
    game.commands.register('team', {
      usage: '<0|1>',
      help: 'Change sides',
      cheat: true,
      run: ([t], g, p) => {
        const f = fighterOf(p);
        if (!f || (t !== '0' && t !== '1')) return '0 (Rebels) or 1 (Empire)';
        setSide(g, f, Number(t) as Team);
        return TEAMS[f.team].name;
      },
    });
    game.commands.register('tickets', {
      usage: '<rebels> <empire>',
      help: 'Set the tickets',
      cheat: true,
      run: ([a, b]) => {
        match.tickets = [Number(a) || 0, Number(b ?? a) || 0];
        return match.tickets.join(' · ');
      },
    });
    game.commands.register('mode', {
      usage: `<${Object.keys(MODES).join('|')}> [map]`,
      help: 'Start a match of this mode (on this map)',
      cheat: true,
      complete: () => Object.keys(MODES),
      run: ([m, where], g) => {
        if (!m || !Object.hasOwn(MODES, m)) return `modes: ${Object.keys(MODES).join(', ')}`;
        if (where && !mapById(where)) return `maps: ${MAPS.map((x) => x.id).join(', ')}`;
        plan = { mode: m as ModeId, map: where ?? match.map.id };
        g.restart();
        return planName(plan);
      },
    });
    // The vote to skip, typed (N does the same): everyone's, not a cheat.
    game.commands.register('skip', {
      help: 'Vote to skip this match (its mode and map); again to take your vote back',
      run: (_a, _g, p) => vote.toggle(p) ?? undefined,
    });
    game.commands.register('win', { help: 'End the match now', cheat: true, run: (_a, g, p) => endMatch(g, fighterOf(p)?.team ?? 0, true) });
  },

  start(game) {
    // Filling a room fires playerJoin too. Arm everyone once after the roster is complete.
    running = false;
    match.phase = 'playing';
    match.mode = MODES[plan.mode];
    match.map = mapById(plan.map) ?? MAPS[0];
    hotspots.splice(0, hotspots.length, ...match.map.hotspots);
    game.world.spawn = match.map.home;
    // Each map its own time of day (the maps share one world).
    game.env.time = match.map.time;
    conquest.begin(match.map.posts, match.mode.tickets);
    startedAt = game.clock.now + INTRO_HOLD;
    settings = null;
    settingUp = null;
    heroTold.clear();
    match.backup.clear();
    lastSecond = -1;
    skipped = false;
    intermission = INTERMISSION;
    // A new match: no votes to skip it yet (they open once the fly-over's done and a moment's gone).
    vote.reset();
    boardDirty = true;
    // (A restart puts the match's clock back to 0: times kept from the last match mean nothing now.)
    boardAt = 0;
    for (const b of game.bots.all) bots.forget(b);
    lastField = '';
    nextHud = 0;
    warned[0] = warned[1] = false;
    for (const f of fighters.values()) {
      if (f.hero) heroes.end(f.player);
      Object.assign(f, freshRound());
    }
    for (const p of game.players) if (!fighters.has(p.id)) addFighter(p);
    balanceBots(game);
    for (const f of fighters.values()) {
      if (f.player.bot) assignBot(game, f);
      spawn(game, f, !f.player.bot);
    }
    running = true;
    battleHud(game);
    // cinema: the opening fly-over (its title card in place of a banner), everyone held till it's
    // done, and the clock from then.
    startIntro(game);
    for (const f of fighters.values()) if (f.ready) spawnMenu(game, f);
    game.audio.play('match_start');
  },

  update(game, dt) {
    const now = game.clock.now;
    heroes.update(dt);
    updateSkies(game, dt); // skies
    const intro = introOn(game); // cinema
    updateBackup(now);
    bots.update(dt, match.phase !== 'playing' || intro);
    // The vote to skip (N), people's only, the dead's too: a vote that carries it ends the match here.
    for (const p of game.players) {
      if (p.bot || !p.input.pressed(SKIP_KEY, { dead: true })) continue;
      const no = vote.toggle(p);
      if (no) p.hud.toast(no);
    }
    if (match.phase === 'over') {
      if (now - overAt > intermission) game.restart();
      // (A match skipped has no end screen: its banner says what's next.)
      else if (!skipped && Math.floor(now) !== lastSecond) {
        lastSecond = Math.floor(now);
        scoreboard(game);
        tickEnd(intermission - (now - overAt)); // cinema
      }
      return;
    }
    // cinema: the posts (and the tickets they bleed) wait while the fly-over holds everyone.
    if (!intro) {
      const previous = match.relay?.left ?? 0;
      for (const n of conquest.update(dt)) onPost(game, n);
      const relay = match.relay;
      if (relay && previous > 10 && relay.left <= 10) {
        game.hud.feed([{ text: 'Relay moves to ' + relay.next.spec.id + ' in 10s', color: COLORS.yellow }]);
      }
    }
    cool(game, dt);
    for (const f of fighters.values()) {
      const p = f.player;
      if (!p.bot) {
        if (p.input.pressed('KeyH', { dead: true }) || (f.menu?.open && (!f.menuKey || Math.floor(now) !== lastSecond))) spawnMenu(game, f);
        if (p.input.pressed('KeyM')) matchMenu(game, p);
        if (p.input.pressed('KeyV')) {
          f.thirdPerson = !f.thirdPerson;
          camera(f);
        }
      }
      if (!p.alive) {
        if (f.diedAt < 0) f.diedAt = now;
        if (now - f.diedAt >= RESPAWN) {
          // Bots who've earned a hero take one now and then: on a side with people, only while
          // a hero's place is left over for them too.
          const reserve = match.relay || teamFighters(f.team).some((o) => !o.player.bot && !o.staging);
          if (p.bot && !f.wantHero && !heroMode() && heroesUp(f.team) < (reserve ? HEROES_A_SIDE - 1 : HEROES_A_SIDE) && game.rng.next() < 0.65) {
            // A bot should never take the hero a person just queued.
            const requested = teamFighters(f.team)
              .filter((o) => !o.player.bot)
              .map((o) => o.wantHero);
            const free = HERO_IDS.filter((id) => HEROES[id].team === f.team && !requested.includes(id) && !heroRefusal(f, id));
            if (free.length) f.wantHero = free[game.rng.int(0, free.length - 1)];
          }
          spawn(game, f);
        }
        continue;
      }
      // Knockback starts before the movement lock. A downed trooper cannot cast in that gap.
      if (!intro && !heroes.powers.held(p)) {
        fieldSkill(game, f, earn);
        callBackup(now, f);
      }
      if (p.position.y < match.map.bounds.min.y - 6) p.damage(1000, { source: 'world', knockback: 0 });
    }
    for (const t of [0, 1] as Team[]) {
      if (warned[t] || match.tickets[t] > match.mode.tickets * LOW_TICKETS) continue;
      warned[t] = true;
      for (const f of teamFighters(t))
        if (!f.player.bot) {
          f.player.hud.banner(match.mode.unit.toUpperCase() + ' LOW', `${match.tickets[t]} left`, { color: COLORS.red, duration: 2.5 });
          f.player.audio.play('low_tickets');
        }
      for (const f of teamFighters(other(t)))
        if (!f.player.bot) f.player.hud.feed([{ text: TEAMS[t].short, color: TEAMS[t].color }, ' are running out of ' + match.mode.unit.toLowerCase()]);
    }
    const left = match.mode.time - (now - startedAt);
    if (left <= 0 || match.tickets.some((t) => t <= 0)) {
      endMatch(game, conquest.winner());
      return;
    }
    if (Math.floor(now) !== lastSecond) {
      lastSecond = Math.floor(now);
      boardDirty = true;
    }
    battleHud(game);
    if (boardDirty && now - boardAt > 0.3) {
      boardDirty = false;
      boardAt = now;
      scoreboard(game);
    }
  },
});

/** Change a fighter's side (a command): their colour, their kit, and a fresh spawn at their side's post. */
function setSide(game: GameContext, f: Fighter, t: Team) {
  if (f.team === t) return;
  if (f.hero) heroes.end(f.player);
  f.hero = null;
  f.team = t;
  f.player.color = TEAMS[t].color;
  f.spawnAt = null;
  f.wantHero = null;
  f.lastHero = null;
  if (f.player.alive) spawn(game, f);
  boardDirty = true;
}
