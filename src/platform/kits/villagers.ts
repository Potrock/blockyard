import { Models, readRoutine, type CharacterLook, type Entity, type GameContext, type Player, type Routine, type Vec3 } from '@platform';
import { actorController, runActors, type ActorController } from './actors';
import { ActorMotor } from './walk-route';

export interface Villager {
  /** A stable identifier for dialogue, markers and quests. */
  id: string;
  name: string;
  position: Vec3;
  look: CharacterLook;
  yaw?: number;
  /** Additional waypoints in walking order. With no path, the character stays at their station. */
  path?: readonly Vec3[];
  /** A Studio routine takes over both walking and greetings. Walk offsets use the villager's local frame. */
  routine?: Routine;
  /** Distance in metres at which to stop, turn and greet someone. Defaults to 6. */
  greet?: number;
  speed?: number;
  lines?: readonly string[];
  onTalk?(player: Player, actor: Entity): void;
}

/** Call in start(). The clock and characters belong to this round. To use a custom
 * dialogue panel, handle onTalk and call talk() from your own interaction key. */
export function villagers(game: GameContext, people: readonly Villager[]) {
  const byId = new Map<string, { person: Villager; actor: Entity; step: number; wave: number; pause: number; motor: ActorMotor; controller?: ActorController }>();
  const routines: ActorController[] = [];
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
    const controller = person.routine && actorController(game, actor, {
      id: person.id, asset: person.name, ...person.position, yaw: (person.yaw ?? 0) * 180 / Math.PI, scale: 1, components: [],
      actor: { name: person.name, routine: readRoutine(person.routine) },
    });
    if (controller) routines.push(controller);
    const motor = new ActorMotor(game.world, actor, { width: .58, height: 1.8 });
    byId.set(person.id, { person, actor, step: 0, wave: 0, pause: 0, motor, controller });
  }
  runActors(game, routines);
  if (routines.length < byId.size) game.clock.every(0.15, () => {
    for (const entry of byId.values()) {
      const { actor, person, step, motor } = entry;
      if (entry.controller || !actor.alive || game.clock.now < entry.pause) continue;
      if (actor.position.y < person.position.y - 4) {
        actor.teleport(person.position);
        motor.stop();
      }
      const greet = person.greet ?? 6;
      const p = greet > 0 && actor.nearestPlayer();
      if (p && actor.distanceTo(p) < greet && actor.canSee(p)) {
        motor.stop();
        actor.lookAt(p);
        if (game.clock.now > entry.wave) {
          actor.animate('wave', { layer: 'upper' });
          entry.wave = game.clock.now + 12;
        }
      } else {
        actor.lookAt(null);
        if (person.path?.length) {
          const next = person.path[step] ?? person.position;
          const status = motor.move(next, game.clock.now);
          if (status !== 'moving') {
            entry.step = (step + 1) % (person.path.length + 1);
            if (status === 'blocked') entry.pause = game.clock.now + 1;
          }
        } else if (actor.distanceTo(person.position) > 0.39) motor.move(person.position, game.clock.now);
        else motor.stop();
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
      entry.motor.stop();
      entry.pause = game.clock.now + 1.25;
      entry.controller?.listen(player);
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
