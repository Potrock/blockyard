import {
  actorBody,
  actorTarget,
  type ActorGesture,
  type Entity,
  type GameContext,
  type Player,
  type Routine,
  type SceneObject,
  type Vec3,
} from '@platform';
import { ActorMotor } from './walk-route';

type Result = 'success' | 'running' | 'failure';
type Memory = { tick: number; at?: number; cursor?: number; target?: Vec3 };
export interface ActorController {
  update(now: number): void;
  gesture(clip: ActorGesture): void;
  listen(player: Player, seconds?: number): void;
  /** Last active step, for playtests and inspection. */
  readonly active: string;
}

function classic(o: SceneObject): Routine | undefined {
  const greet = o.components.find((c) => c.type === 'Greet')?.value,
    patrol = o.components.find((c) => c.type === 'Patrol')?.value;
  const children: Routine[] = [];
  if (greet)
    children.push({
      type: 'near',
      range: greet,
      child: {
        type: 'sequence',
        children: [
          { type: 'gesture', clip: 'wave', cooldown: 5 },
          { type: 'face', range: greet, seconds: 0.25 },
        ],
      },
    });
  if (patrol) children.push({ type: 'sequence', children: [{ type: 'walk', x: patrol / o.scale, y: 0, z: 0 }, { type: 'home' }] });
  return children.length ? { type: 'selector', children } : undefined;
}

/** One reactive tree per character. A higher priority branch can interrupt a
 * route. Its inactive sequence state expires without walking the whole tree.
 * Gestures and speech have separate cooldowns across branch changes. */
export function actorController(game: GameContext, npc: Entity, o: SceneObject, custom = false): ActorController {
  const root = o.actor?.routine ?? classic(o);
  const body = actorBody(o.actor);
  const motor = new ActorMotor(game.world, npc, { width: body.width * o.scale, height: body.height * o.scale });
  const memory = new Map<Routine, Memory>();
  const cooldown = new Map<Routine, number>();
  const home = { x: o.x, y: o.y, z: o.z };
  const name = o.actor?.name ?? (custom ? o.asset.split('/')[1] : o.asset.split(' ')[0]);
  let now = 0,
    tick = 0;
  let focus: Player | undefined, following: Player | undefined;
  let move: Vec3 | undefined;
  let active = 'idle';
  let listener: Player | undefined,
    until = 0;
  let spoken = -Infinity;
  let gestured = -Infinity;
  function gesture(clip: ActorGesture, dialogue = false) {
    if (custom) {
      const named = o.actor?.model?.clips?.[clip];
      if (!named) return;
      npc.animate(named, { fade: 0.13 });
    } else if (dialogue) npc.animate(clip, { layer: ['head'], fade: 0.12 });
    else npc.animate(clip, { layer: 'upper', fade: 0.13 });
    if (!dialogue) gestured = game.clock.now;
  }
  let retry = 0;
  let seed = 0x811c9dc5;
  for (const c of o.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const nearby = (range: number, visible = true) => {
    let best: Player | undefined;
    for (const player of game.players) {
      if (!player.alive || player.spectating) continue;
      const d = npc.distanceTo(player);
      if (d > range || (visible && !npc.canSee(player))) continue;
      best = player;
      range = d;
    }
    return best;
  };
  const action = (step: Routine): Result => {
    let m = memory.get(step);
    if (!m || m.tick !== tick - 1) {
      m = { tick };
      memory.set(step, m);
    }
    m.tick = tick;
    active = step.type;
    switch (step.type) {
      case 'selector':
        for (const child of step.children) {
          const status = action(child);
          if (status !== 'failure') return status;
        }
        return 'failure';
      case 'sequence': {
        while ((m.cursor ?? 0) < step.children.length) {
          const i: number = m.cursor ?? 0;
          const status = action(step.children[i]);
          if (status === 'failure') {
            m.cursor = 0;
            return status;
          }
          if (status === 'running') return status;
          m.cursor = i + 1;
        }
        m.cursor = 0;
        return 'success';
      }
      case 'near': {
        const p = nearby(step.range);
        if (!p) return 'failure';
        focus = p;
        const result = action(step.child);
        if (result === 'failure') focus = undefined;
        return result;
      }
      case 'follow': {
        const player = nearby(step.range, false);
        if (!player) return 'failure';
        if (npc.distanceTo(player) > step.distance) following = player;
        else focus = player;
        return 'running';
      }
      case 'walk':
      case 'home':
      case 'wander': {
        if (now < (cooldown.get(step) ?? 0)) {
          active = 'blocked';
          return 'failure';
        }
        if (!m.target) {
          if (step.type === 'wander') {
            const angle = random() * Math.PI * 2,
              r = step.radius * (0.35 + random() * 0.65);
            m.target = actorTarget(o, { x: Math.sin(angle) * r, y: 0, z: Math.cos(angle) * r });
          } else m.target = step.type === 'home' ? home : actorTarget(o, step);
        }
        move = m.target;
        const status = motor.move(move, now);
        if (status === 'moving') return 'running';
        m.target = undefined;
        move = undefined;
        if (status === 'blocked') {
          active = 'blocked';
          cooldown.set(step, now + 1.5);
          return 'failure';
        }
        return 'success';
      }
      case 'face':
      case 'wait': {
        if (step.type === 'face') {
          focus = nearby(step.range);
          if (!focus) return 'failure';
        }
        m.at ??= now;
        if (now - m.at < step.seconds) return 'running';
        m.at = undefined;
        return 'success';
      }
      case 'gesture':
        if (now >= (cooldown.get(step) ?? 0)) {
          gesture(step.clip);
          cooldown.set(step, now + step.cooldown);
        }
        return 'success';
      case 'say': {
        const p = nearby(step.range);
        if (!p) return 'failure';
        focus = p;
        if (now >= (cooldown.get(step) ?? 0) && now - spoken >= 2) {
          p.hud.feed([{ text: name + '   ', color: '#ffce79' }, step.text]);
          if (now - gestured > 1.35) gesture('speak', true);
          spoken = now;
          cooldown.set(step, now + step.cooldown);
        }
        return 'success';
      }
    }
  };
  return {
    gesture,
    get active() {
      return active;
    },
    listen(player, seconds = 1.25) {
      if (game.clock.now >= until) gesture('speak', true);
      listener = player;
      until = game.clock.now + seconds;
      motor.stop();
      npc.lookAt(player);
      active = 'talk';
    },
    update(time) {
      if (!npc.alive) return;
      now = time;
      if (npc.position.y < o.y - 18 || (npc.position.y < o.y - 4 && !o.actor?.routine)) {
        npc.teleport(home);
        motor.stop();
        memory.clear();
      }
      if (listener && now < until && listener.alive && npc.distanceTo(listener) < 10) {
        npc.stop();
        npc.lookAt(listener);
        return;
      }
      if (listener) {
        listener = undefined;
        npc.lookAt(null);
        active = 'idle';
      }
      if (!root || now < retry) return;
      focus = undefined;
      move = undefined;
      following = undefined;
      tick++;
      const status = action(root);
      if (!move) motor.stop();
      if (following) npc.moveTo(following);
      npc.lookAt(move || following ? null : (focus ?? null));
      if (status === 'failure') retry = now + (active === 'blocked' ? 0.75 : 0.2);
    },
  };
}

/** Think at 10 Hz. Split a scene's eight characters into three groups so
 * no tick has to advance more than three pending path searches. The engine
 * keeps moving and animating them at the normal rate between decisions. */
export function runActors(game: GameContext, controllers: readonly ActorController[]) {
  if (!controllers.length) return;
  const groups = Math.min(controllers.length, 3);
  let group = 0;
  game.clock.every(0.1 / groups, () => {
    for (let i = group; i < controllers.length; i += groups) controllers[i].update(game.clock.now);
    group = (group + 1) % groups;
  });
}
