import { Models, type CharacterLook, type Entity, type GameContext, type Player, type Vec3 } from '@platform';

export interface Villager {
  /** A stable identifier for dialogue, markers and quests. */
  id: string;
  name: string;
  position: Vec3;
  look: CharacterLook;
  yaw?: number;
  /** Additional waypoints in walking order. With no path, the character stays at their station. */
  path?: readonly Vec3[];
  /** Distance in metres at which to stop, turn and greet someone. Defaults to 6. */
  greet?: number;
  speed?: number;
  lines?: readonly string[];
  onTalk?(player: Player, actor: Entity): void;
}

/** Call in start(). The clock and characters belong to this round. To use a custom
 * dialogue panel, handle onTalk and call talk() from your own interaction key. */
export function villagers(game: GameContext, people: readonly Villager[]) {
  const byId = new Map<string, { person: Villager; actor: Entity; step: number; wave: number }>();
  const visits = new WeakMap<Player, Map<string, number>>();
  for (const person of people) {
    if (!/^[A-Za-z0-9_-]{1,48}$/.test(person.id) || byId.has(person.id)) throw Error('Give each villager a unique id.');
    const type = 'resident-' + person.id;
    game.entities.define(type, {
      name: person.name, model: Models.character(person.look),
      hitbox: { width: 0.58, height: 1.8 }, health: 20, speed: person.speed ?? 1.8,
      invulnerable: true, knockbackResistance: 1,
    });
    const actor = game.entities.spawn(type, person.position, { yaw: person.yaw ?? 0 });
    byId.set(person.id, { person, actor, step: 0, wave: 0 });
  }
  game.clock.every(0.22, () => {
    for (const entry of byId.values()) {
      const { actor, person, step } = entry;
      if (!actor.alive) continue;
      if (actor.position.y < person.position.y - 4) actor.teleport(person.position);
      const greet = person.greet ?? 6;
      const p = greet > 0 && actor.nearestPlayer();
      if (p && actor.distanceTo(p) < greet && actor.canSee(p)) {
        actor.stop();
        actor.lookAt(p);
        if (game.clock.now > entry.wave) {
          actor.animate('wave', { layer: 'upper' });
          entry.wave = game.clock.now + 12;
        }
      } else {
        actor.lookAt(null);
        if (person.path?.length) {
          const next = person.path[step] ?? person.position;
          if (actor.distanceTo(next) < 0.55) entry.step = (step + 1) % (person.path.length + 1);
          actor.moveTo(person.path[entry.step] ?? person.position);
        } else if (actor.distanceTo(person.position) > 0.39) actor.moveTo(person.position);
        else actor.stop();
      }
    }
  });
  return {
    actor: (id: string) => byId.get(id)?.actor,
    nearest(player: Player, within = 3.5) {
      let nearest: Villager | undefined;
      for (const { person, actor } of byId.values()) {
        const d = actor.distanceTo(player);
        if (actor.alive && d < within && actor.canSee(player)) {
          nearest = person;
          within = d;
        }
      }
      return nearest;
    },
    talk(player: Player, id: string, within = 3.5) {
      const entry = byId.get(id);
      if (!entry || !entry.actor.alive || entry.actor.distanceTo(player) > within || !entry.actor.canSee(player)) return false;
      const { actor, person } = entry;
      actor.lookAt(player);
      actor.animate('wave', { layer: 'upper' });
      if (person.lines?.length) {
        let counts = visits.get(player);
        if (!counts) visits.set(player, (counts = new Map()));
        const index = counts.get(id) ?? 0;
        counts.set(id, index + 1);
        player.hud.feed([{ text: person.name + '   ', color: '#ffcf76' }, person.lines[index % person.lines.length]]);
      }
      person.onTalk?.(player, actor);
      return true;
    },
  };
}
