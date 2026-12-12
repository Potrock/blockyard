import type { GameContext, Player } from '@platform';
import { FIELD_SKILLS } from './classes';
import { fighterOf, match, teamFighters, type Fighter } from './match';

type Earn = (f: Fighter, points: number) => void;
const ASSIST_WINDOW = 7;

function distance(a: Player, b: Player) {
  const p = a.position,
    q = b.position;
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
}

/** Each side has one active call. Nearby bots help between fights, leaving the rest on objective. */
export function callBackup(now: number, f: Fighter) {
  const p = f.player;
  if (p.bot || p.frozen || !p.alive || f.staging || !p.input.pressed('KeyX')) return;
  if (match.backup.has(f.team)) return p.hud.toast('Your squad already has a backup marker');
  if (now < f.backupReady) return p.hud.toast('Backup available in ' + Math.ceil(f.backupReady - now) + 's');
  const allies = teamFighters(f.team).filter((a) => a !== f && !a.staging && a.player.alive);
  if (!allies.length) return p.hud.toast('No teammates available');
  const responders = allies
    .filter((a) => a.player.bot && !a.player.frozen)
    .sort((a, b) => distance(p, a.player) - distance(p, b.player))
    .slice(0, 2)
    .map((a) => a.player.id);
  const marker = { caller: p.id, at: { ...p.position }, responders };
  match.backup.set(f.team, { marker, until: now + 15 });
  f.backupReady = now + 30;
  p.audio.play('ui_backup');
  p.hud.pop('BACKUP REQUESTED', { sub: responders.length ? responders.length + ' responding' : 'Squad notified', color: '#6ffad0' });
  for (const a of allies) {
    if (a.player.bot) continue;
    a.player.audio.play('ui_backup');
    a.player.hud.feed([{ text: p.name, color: '#6ffad0' }, ' needs backup']);
  }
}

export function updateBackup(now: number) {
  for (const [team, { marker, until }] of match.backup) {
    const caller = match.fighters.get(marker.caller);
    if (now >= until || !caller?.player.alive || caller.team !== team) {
      match.backup.delete(team);
      continue;
    }
    marker.responders = marker.responders.filter((id) => {
      const ally = match.fighters.get(id);
      return ally?.team === team && ally.player.alive;
    });
  }
}

/** A scan records who was in range at the instant of the pulse, then tracks them on team radar. */
export function fieldSkill(game: GameContext, f: Fighter, earn: Earn) {
  const p = f.player;
  const now = game.clock.now;
  if (!p.alive || p.frozen || f.hero || f.staging || now < f.powerReady) return;
  const skill = FIELD_SKILLS[f.cls];
  if (p.bot) {
    // Bots use their ability in a fight, never on a timer at spawn.
    if (f.cls === 'specialist' ? now - f.firedAt > 1 : p.health > p.maxHealth * 0.62) return;
  } else if (!p.input.pressed('KeyQ')) return;

  let result = '';
  switch (f.cls) {
    case 'trooper': {
      let total = 0,
        support = 0;
      for (const ally of match.fighters.values()) {
        const a = ally.player;
        if (ally.team !== f.team || !a.alive || ally.staging || ally.hero || a.health >= a.maxHealth) continue;
        if (a !== p && (distance(p, a) > skill.radius || !game.world.lineOfSight(p.eye, a.eye))) continue;
        const restored = Math.min(a.maxHealth - a.health, 35);
        a.health += restored;
        total += restored;
        if (a !== p) {
          support += restored;
          if (!a.bot) a.hud.pop('RALLIED', { sub: '+' + Math.round(restored) + ' HP', color: skill.color });
        }
      }
      if (!total) {
        if (!p.bot) p.hud.toast('No injured troopers nearby');
        return;
      }
      const bonus = Math.round(support);
      if (bonus) earn(f, bonus);
      result = '+' + Math.round(total) + ' HP' + (bonus ? '  ·  +' + bonus + ' BP' : '');
      break;
    }
    case 'heavy':
      result = '50% damage reduction';
      break;
    case 'specialist': {
      let count = 0;
      for (const enemy of match.fighters.values()) {
        if (enemy.team === f.team || !enemy.player.alive || enemy.staging || distance(p, enemy.player) > skill.radius) continue;
        enemy.revealedUntil = now + skill.duration;
        count++;
      }
      result = count === 1 ? '1 enemy located' : count + ' enemies located';
      break;
    }
  }
  f.powerUntil = now + skill.duration;
  f.powerReady = now + skill.cooldown;
  if (!p.bot) p.hud.pop(skill.name.toUpperCase(), { sub: result, color: skill.color });
  game.clients.send('all', 'bf.skill', { at: p.position, id: p.id, cls: f.cls });
}

export function setupCombat(game: GameContext) {
  game.events.on('damage', (hit) => {
    const by = hit.source;
    if (!by || by === 'world' || by.kind !== 'player' || hit.target.kind !== 'player' || by === hit.target) return;
    const source = fighterOf(by),
      victim = fighterOf(hit.target);
    if (!source || !victim) return;
    if (source.team === victim.team || victim.staging) {
      hit.cancel();
      return;
    }
    if (!victim.hero && victim.cls === 'heavy' && victim.powerUntil > game.clock.now) hit.amount *= 0.5;
  });

  game.events.on('playerDamage', ({ player, amount, source }) => {
    if (!source || source === 'world' || source.kind !== 'player' || source === player) return;
    const victim = fighterOf(player);
    if (!victim) return;
    const last = victim.contributors.get(source.id);
    const at = game.clock.now;
    const recent = last && at - last.at <= ASSIST_WINDOW ? last.damage : 0;
    victim.contributors.set(source.id, { at, damage: recent + amount });
  });
}

/** Credit recent substantial hits once, even when the final hit comes from the world. */
export function creditAssists(victim: Fighter, killer: Fighter | undefined, now: number, earn: Earn) {
  for (const [id, hit] of victim.contributors) {
    const ally = match.fighters.get(id);
    if (!ally || ally === killer || ally.team === victim.team || hit.damage < 15 || now - hit.at > ASSIST_WINDOW) continue;
    ally.assists++;
    earn(ally, 50);
    if (!ally.player.bot) ally.player.hud.pop('ASSIST', { sub: '+50 BP', color: '#ffd273' });
  }
  victim.contributors.clear();
}
