import type { GameContext, MenuEntry, MenuOptions, Player } from '@platform';
import { fighterOf, match, type Fighter } from './match';
import { BUILD_NAMES } from './modes';
import { DEFAULT_PERKS, PERKS, PERK_TIERS, type PerkId } from './perks';
import type { Progression } from './progression';
import { DEFAULT_KILLSTREAKS, KILLSTREAK_IDS, KILLSTREAKS, PICKS, type KillstreakId } from './streaks/kinds';
import { BLURBS, feedIcon, LETHAL_BLURBS, LETHALS, PRIMARIES, SIDEARMS, WEAPONS } from './weapons';

/** Each slot starts with a different play style, even before the first unlock. */
type Build = Pick<Fighter, 'primary' | 'sidearm' | 'lethal'> & Fighter['choice'];
type Locker = { slot: number; builds: Build[] };

const defaults = (perks: PerkId[], killstreaks: KillstreakId[]): Build => ({
  primary: 'rifle', sidearm: 'pistol', lethal: 'frag', perks, killstreaks,
});
const STARTERS = [
  defaults(DEFAULT_PERKS, DEFAULT_KILLSTREAKS),
  defaults(['ghost', 'sleight', 'lowprofile'], ['uav', 'counter', 'rush']),
  defaults(['flak', 'warlord', 'secondwind'], ['rush', 'mortar', 'chopper']),
];

const movement = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyG'];
const cost = (a: KillstreakId, b: KillstreakId) => KILLSTREAKS[a].kills - KILLSTREAKS[b].kills;

/** A stored build can predate new rules, a level reset, or an item being retired. */
function restore(p: Player, xp: Progression): Locker {
  const saved = p.store.get<Locker>('loadouts');
  const builds = STARTERS.map((base, index) => {
    const b = saved?.builds?.[index];
    const streaks = Array.isArray(b?.killstreaks) ? b.killstreaks : base.killstreaks;
    return {
      primary: b && PRIMARIES.includes(b.primary) && xp.has(p, b.primary) ? b.primary : base.primary,
      sidearm: b && SIDEARMS.includes(b.sidearm) && xp.has(p, b.sidearm) ? b.sidearm : base.sidearm,
      lethal: b && Object.hasOwn(LETHALS, b.lethal) && xp.has(p, b.lethal) ? b.lethal : base.lethal,
      perks: PERK_TIERS.map((tier, i) => b?.perks && tier.includes(b.perks[i]) ? b.perks[i] : base.perks[i]),
      killstreaks: [...new Set(streaks.filter((id) => KILLSTREAK_IDS.includes(id)))].slice(0, PICKS).sort(cost),
    };
  });
  const slot = saved?.slot;
  return { slot: typeof slot === 'number' && Number.isInteger(slot) && builds[slot] ? slot : 0, builds };
}

function select(f: Fighter, b: Build) {
  f.primary = b.primary;
  f.sidearm = b.sidearm;
  f.lethal = b.lethal;
  f.choice = { perks: [...b.perks], killstreaks: [...b.killstreaks] };
}

export function restoreLoadout(f: Fighter, xp: Progression) {
  const locker = restore(f.player, xp);
  select(f, locker.builds[locker.slot]);
}

/** Staging is only for a first arrival. Opening L in a fight never grants protection or refills. */
export class Loadouts {
  private menus = new Map<Player, { choose(index: number): void; refresh(): void; visible: boolean }>();

  constructor(
    private game: GameContext,
    private xp: Progression,
    private deploy: (f: Fighter) => void,
    private preparing: () => boolean,
    private arm: (p: Player, f: Fighter) => void,
  ) {
    game.events.on('clientMessage', ({ player, name, data }) => {
      const f = fighterOf(player);
      if (!f || player.bot || match.phase !== 'playing') return;
      if (name === 'loadout.slot' && f.menu?.open && typeof data === 'number' && Number.isInteger(data)) {
        this.menus.get(player)?.choose(data);
      }
      if (name === 'loadout.ready') {
        const menu = this.menus.get(player);
        if (menu) menu.visible = true;
      }
      // Once the initial screen is actually open, take them off the field. No target, pickups,
      // score or input until they deploy. This can only happen once, before their first action.
      if (name === 'loadout.ready' && !f.chose && (f.menu?.open || f.settingUp) && !player.spectating &&
          !f.deaths && !f.kills && player.alive && f.firedAt < f.spawnedAt && f.hurtAt < f.spawnedAt && match.mode.id !== 'case') {
        f.staging = true;
        player.freeze(true, { weapons: true });
        player.spectate(true);
      }
    });
  }

  /** A slow first paint is fine. Once someone has actually played they cannot opt back into staging. */
  observe(f: Fighter) {
    if (f.chose || f.staging || f.player.bot) return;
    const { input } = f.player;
    if (input.button(0) || input.buttonPressed(0) || movement.some((key) => input.isDown(key))) f.chose = true;
  }

  reset() {
    this.menus.clear();
  }

  /** Wait to respawn only if the player is looking at the live editor. */
  editing(p: Player) {
    return this.menus.get(p)?.visible ?? false;
  }

  refresh(p: Player) {
    this.menus.get(p)?.refresh();
  }

  leave(f: Fighter) {
    this.menus.delete(f.player);
    f.chose = true;
    f.menu?.close();
  }

  finish(f: Fighter) {
    if (f.chose || match.phase !== 'playing' || !match.fighters.has(f.player.id)) return;
    f.chose = true;
    if (f.staging) {
      f.staging = false;
      this.deploy(f);
    }
  }

  /** The host can choose a saved kit for the opening spawn without leaving match setup. */
  presets(f: Fighter) {
    const locker = restore(f.player, this.xp);
    return {
      entries: (refresh: () => void): MenuEntry[] => BUILD_NAMES.map((label, i) => ({
        label, active: i === locker.slot, note: locker.builds[i].perks.map((id) => PERKS[id].name).join(' · '),
        onSelect: () => { locker.slot = i; refresh(); },
      })),
      apply: () => {
        select(f, locker.builds[locker.slot]);
        f.player.store.set('loadouts', locker);
      },
    };
  }

  open(f: Fighter) {
    const p = f.player;
    if (f.menu?.open || f.settingUp || p.bot || match.phase !== 'playing') return;
    const locker = restore(p, this.xp);
    const xp = this.xp;
    const initial = !f.chose && match.mode.id !== 'case';
    const refresh = () => f.menu?.update({ sections: sections(), view: view() });
    const save = () => {
      locker.builds[locker.slot] = { primary: f.primary, sidearm: f.sidearm, lethal: f.lethal, ...f.choice };
      p.store.set('loadouts', locker);
      if (this.preparing() && p.alive) this.arm(p, f);
      refresh();
    };
    const choose = (index: number) => {
      if (!locker.builds[index] || index === locker.slot) return;
      locker.slot = index;
      select(f, locker.builds[index]);
      save();
    };
    this.menus.set(p, { choose, refresh, visible: false });
    const gear = (kind: 'primary' | 'sidearm' | 'lethal', ids: readonly string[]): MenuEntry[] =>
      ids.map((id) => xp.gate(p, id, {
        icon: feedIcon(id) ?? undefined,
        label: WEAPONS[id]?.name ?? LETHALS[id].name,
        note: kind === 'lethal' ? LETHAL_BLURBS[id] : BLURBS[id as keyof typeof BLURBS],
        active: f[kind] === id,
        onSelect: () => {
          if (f[kind] === id) return;
          Object.assign(f, { [kind]: id });
          save();
        },
      }));
    const perks = (tier: number) => PERK_TIERS[tier].map((id) => ({
      label: PERKS[id].name,
      note: PERKS[id].blurb,
      active: f.choice.perks[tier] === id,
      onSelect: () => {
        f.choice.perks[tier] = id;
        save();
      },
    }));
    const streaks = () => KILLSTREAK_IDS.map((id) => {
      const k = KILLSTREAKS[id];
      const disabled = !!k.lethal && match.mode.id === 'case';
      return {
        label: k.name, note: disabled ? 'Inactive in The Briefcase' : k.blurb,
        detail: `${k.kills} kills`, active: f.choice.killstreaks.includes(id),
        onSelect: () => {
          const current = f.choice.killstreaks;
          if (!current.includes(id) && current.length >= PICKS) {
            p.hud.toast(`${PICKS} killstreaks at most. Remove one to swap it.`);
            return;
          }
          f.choice.killstreaks = current.includes(id) ? current.filter((x) => x !== id) : [...current, id].sort(cost);
          save();
        },
      };
    });
    const sections = (): MenuOptions['sections'] => [
      { title: 'Primary', entries: gear('primary', PRIMARIES) },
      { title: 'Sidearm', entries: gear('sidearm', SIDEARMS) },
      { title: 'Lethal (G)', entries: gear('lethal', Object.keys(LETHALS)) },
      ...PERK_TIERS.map((_, i) => ({ title: `Perk ${i + 1}`, entries: perks(i) })),
      { title: `Killstreaks (pick ${PICKS})`, entries: streaks() },
      xp.outfits(p, f.outfit, f.team, (i) => { f.outfit = i; refresh(); }),
    ];
    const view = () => ({
      name: 'loadout',
      data: {
        initial, slot: locker.slot, map: match.map.id, mode: match.mode.id, name: p.name, ...xp.progress(p),
        waiting: !p.alive && match.mode.id !== 'case',
        team: f.team, guest: !p.account, privateRoom: this.game.room !== 'public',
        preparing: this.preparing(), starters: locker.builds.map((b) => b.perks.map((id) => PERKS[id].name)),
      },
    });
    f.menu = p.hud.menu({
      title: 'Loadout',
      subtitle: initial ? `${match.mode.name} · ${match.map.name}` : 'Changes take effect on your next spawn.',
      view: view(), sections: sections(),
      onClose: () => {
        this.menus.delete(p);
        f.menu = null;
        if (initial) this.finish(f);
      },
    });
  }
}
