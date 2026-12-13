import type { GameContext, Player, Prop, Vec3 } from '@platform';
import { coastDistance, fishingFloat, nearestIsland, reefFish, sea, type Island, type SeaChart } from '@platform/art';

interface Line {
  at: Vec3;
  from: Vec3;
  start: number;
  bitesAt: number;
  struck: boolean;
  cork: Prop;
  fish: Prop;
}

function castPoint(plan: SeaChart, vessel: boolean, pos: Vec3, i: Island) {
  if (!vessel) return { ...i.launch, z: i.launch.z + 4 };
  // Cast out to sea even when the skiff is right up against the pier.
  let furthest = -Infinity, best = i.launch;
  for (let n = 0; n < 12; n++) {
    const a = n * Math.PI / 6;
    const x = pos.x + Math.sin(a) * 7.5, z = pos.z + Math.cos(a) * 7.5;
    const near = nearestIsland(plan, x, z);
    if (Math.abs(near.x + 0.5 - x) < 3 && z > near.z && z < near.launch.z) continue;
    const distance = coastDistance(near, x, z);
    if (distance > furthest) {
      furthest = distance;
      best = { x, z, y: sea };
    }
  }
  return best;
}

const tackle = new WeakMap<GameContext, ReturnType<typeof models>>();

function models(game: GameContext) {
  const make = (skin: string, model: ReturnType<typeof fishingFloat>) =>
    game.props.model(model.blueprint, { pivot: model.pivot, scale: model.scale, skin: 'voyage/' + skin });
  const corkModel = make('cork', fishingFloat()), reef = make('reef', reefFish()), deep = make('deep', reefFish(true));
  return { corkModel, reef, deep };
}

/** Visible to other players. Only the angler gets the close camera. */
export function fishing(game: GameContext, plan: SeaChart) {
  let art = tackle.get(game);
  if (!art) tackle.set(game, art = models(game));
  const { corkModel, reef, deep } = art;
  const active = new Map<string, Line>();
  const cancel = (p: Player) => {
    const line = active.get(p.id);
    if (!line) return;
    line.cork.remove();
    line.fish.remove();
    active.delete(p.id);
  };
  const cast = (p: Player, i: Island, now: number) => {
    cancel(p);
    const from = { x: p.position.x, y: p.position.y + 1.55, z: p.position.z };
    const at = castPoint(plan, !!p.vehicle, from, i);
    const cork = game.props.spawn(corkModel, { position: from });
    const fish = game.props.spawn(p.vehicle ? deep : reef, { position: at });
    fish.visible = false;
    active.set(p.id, { at, from, start: now, bitesAt: now + game.rng.range(1.7, 3.6), struck: false, cork, fish });
    p.audio.play('whoosh', { volume: 0.38, pitch: 1.5 });
  };
  const advance = (line: Line, now: number) => {
    const { at, from, cork, fish } = line;
    const age = now - line.start;
    const t = Math.min(1, age / 0.48);
    const bite = now - line.bitesAt;
    const swing = bite < 0 ? 0.11 : 0.46;
    const bob = swing * Math.sin(age * (bite < 0 ? 5 : 22));
    cork.position.set(
      from.x + t * (at.x - from.x),
      from.y + (at.y - from.y) * t + 8.5 * t * (1 - t) + 0.055 + bob * 0.49,
      from.z + t * (at.z - from.z),
    );
    cork.quaternion.set(0, 0, Math.sin(bob), Math.cos(bob));
    if (bite < 0) return;
    if (!line.struck) {
      line.struck = true;
      game.audio.play('bounce', { at, volume: 0.75, pitch: 1.12 });
      game.fx.burst({ ...at, y: sea + 0.18 }, { color: '#99fff8', count: 19, speed: 2.9, life: 0.74 });
    }
    const arc = Math.min(1, bite / 0.87);
    fish.visible = arc < 1;
    if (!fish.visible) return;
    const theta = Math.atan2(at.x - from.x, at.z - from.z);
    const dx = Math.cos(theta), dz = -Math.sin(theta);
    const offset = 3 * (arc - 0.5);
    fish.position.set(at.x + offset * dx, sea + 6.4 * arc * (1 - arc) - 0.1, at.z + offset * dz);
    const a = theta / 2, r = (0.5 - arc) * 1.18;
    fish.quaternion.set(Math.sin(a) * Math.sin(r), Math.sin(a) * Math.cos(r),
      Math.cos(a) * Math.sin(r), Math.cos(a) * Math.cos(r));
  };
  game.clock.every(1 / 24, () => {
    for (const line of active.values()) advance(line, game.clock.now);
  });
  return { cast, cancel, get: (p: Player) => active.get(p.id) };
}
