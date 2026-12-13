import {actorController,runActors,type ActorController} from './actors';
import { motorRover } from './rover';
import { wireLogic } from './logic';
import {
  type Player,
  type PhysicsGround,
  type Prop,
  type Entity,
  assetModel,
  type AssetPack,
  type ModelLinks,
  readAssetPacks,
  castLook,
  actorBody,
  actorIdle,
  Models,
  Blueprint,
  readScene,
  type GameContext,
  type Piece,
  type PropModel,
  type SceneObject,
  type LogicGraph,
  type ComponentName,
} from '@platform';

const models = new WeakMap<GameContext, Map<string, PropModel>>();

/** Call once in start(). Timers and bodies belong to the round, cached geometry to the room. */
export function mountScene(game: GameContext, objects: readonly SceneObject[], terrain: readonly Piece[] | (PhysicsGround & {obstacles?:readonly Piece[]}) = [], source: readonly AssetPack[] = [], links: ModelLinks = {}, logic?:LogicGraph) {
  const packs = readAssetPacks(source);
  const scene = readScene(objects, packs, links);
  const rovers: Prop[] = [];
  const props = new Map<string, Prop>(),
    actors = new Map<string, Entity>();
  const directors=new Map<string,ActorController>();
  const pilots = new Map<Player, Prop>();
  let showRemoteHints = true;
  const shapes = new Map<string, ReturnType<typeof assetModel>>();
  let cache = models.get(game);
  if (!cache) models.set(game, (cache = new Map()));
  const pushes = new WeakMap<object, number>();
  const weights: Array<() => { x: number; y: number; z: number }> = [];
  const plates: Array<(now: number) => void> = [];
  const channels = new Map<number, number>();
  const activateChannel = (channel:number,seconds:number) => { channels.set(channel,Math.max(channels.get(channel)??0,game.clock.now+seconds)); };
  let collect:ReturnType<typeof wireLogic>|undefined;
  const active: Array<(now: number) => void> = [];
  const physics = scene.some((o) => o.components.some((c) => c.type === 'Pushable' || c.type === 'Pendulum' || c.type === 'Remote'));
  // Templates paint paths and signs by filling blocks twice. Avoid duplicate
  // contact surfaces and reserve the body budget for moving objects.
  if ('heights' in terrain) {
    if (physics){
      game.physics.ground(terrain);
      for(const [x,y,z,w,h,d] of terrain.obstacles??[]){
        game.physics.body({position:{x:x+w/2,y:y+h/2,z:z+d/2},size:{x:w,y:h,z:d}});
      }
    }
  } else if (physics) {
    const covers = ([x, y, z, w, h, d]: Piece, [a, b, c, i, j, k]: Piece) =>
      a >= x && b >= y && c >= z && a + i <= x + w && b + j <= y + h && c + k <= z + d;
    for (let n = 0; n < terrain.length; n++) {
      const tile = terrain[n];
      if (terrain.some((t, i) => i !== n && covers(t, tile) && (i < n || !covers(tile, t)))) continue;
      const [x, y, z, w, h, d] = tile;
      game.physics.body({ position: { x: x + w / 2, y: y + h / 2, z: z + d / 2 }, size: { x: w, y: h, z: d } });
    }
  }
  for (const o of scene) {
    const look = castLook(o.asset,o.actor);
    if (look || o.actor) {
      const type = 'scene-' + o.id;
      const file = links[o.asset];
      if(!look && !file) throw Error('Missing model link for ' + o.asset);
      const {walk,run} = o.actor?.model?.clips ?? {};
      const idle = actorIdle(o.actor,file?.animation);
      const model = look ? Models.character(look) : Models.gltf(file.url,{
        ...(idle||walk||run?{clips:{idle,walk,run}}:{}),
        stride:o.actor?.model?.stride,
      });
      game.entities.define(type, {
        name: o.actor?.name??(look?o.asset.split(' ')[0]:o.asset.split('/')[1]),
        model,
        hitbox: actorBody(o.actor),
        health: 10,
        speed: o.actor?.speed??1.75,
        invulnerable: true,
        knockbackResistance: 1,
      });
      const yaw = (o.yaw * Math.PI) / 180;
      const npc = game.entities.spawn(type, { x: o.x, y: o.y, z: o.z }, { yaw });
      actors.set(o.id, npc);
      npc.size = o.scale;
      directors.set(o.id,actorController(game,npc,o,!look));
      continue;
    }
    if (Object.hasOwn(links, o.asset)) {
      const { url, animation } = links[o.asset];
      let model = cache.get(o.asset);
      if (!model) cache.set(o.asset, (model = game.props.gltf(url, { animation })));
      const prop = game.props.spawn(model, { position: { x: o.x, y: o.y, z: o.z }, scale: o.scale });
      props.set(o.id, prop);
      const spin = o.components.find((c) => c.type === 'Spin')?.value;
      const lift = o.components.find((c) => c.type === 'Lift')?.value;
      const pose = (time: number) => {
        const a = (o.yaw + (spin ?? 0) * time) * Math.PI / 360;
        prop.quaternion.set(0, Math.sin(a), 0, Math.cos(a));
        if (lift) prop.position.y = o.y + lift * (1 - Math.cos(time * Math.PI / 2)) / 2;
      };
      pose(0);
      if (lift || spin) active.push(pose);
      continue;
    }
    let shape = shapes.get(o.asset);
    if (!shape) shapes.set(o.asset, (shape = assetModel(o.asset, packs)));
    const { pieces, w, h, d, unit: cell } = shape;
    let model = cache.get(o.asset);
    if (!model) {
      const bp = new Blueprint({ x: 0, y: 0, z: 0 }, { x: w, y: h, z: d });
      for (const [x, y, z, a, b, c, block] of pieces) bp.fill({ x, y, z }, { x: x + a - 1, y: y + b - 1, z: z + c - 1 }, block);
      cache.set(o.asset, (model = game.props.model(bp, { scale: cell, pivot: { x: w / 2, y: h / 2, z: d / 2 } })));
    }
    const unit = o.scale * cell;
    const size = { x: w * unit, y: h * unit, z: d * unit };
    const position = { x: o.x, y: o.y + size.y / 2, z: o.z };
    const yaw = (o.yaw * Math.PI) / 180;
    const values = (name: ComponentName) => o.components.find((c) => c.type === name)?.value;
    const spring = values('Spring'),
      door = values('Door'),
      spin = values('Spin'),
      lift = values('Lift'),
      pickup = values('Pickup');
    const plate = values('Plate'),
      latch = values('Latch');
    const solid = !pickup && !plate && !values('Decoration');
    const prop = game.props.spawn(model, { solid, position, scale: o.scale });
    props.set(o.id, prop);
    const turn = (angle: number) => prop.quaternion.set(0, Math.sin(angle / 2), 0, Math.cos(angle / 2));
    turn(yaw);
    if (plate) {
      const touches = (p: { x: number; y: number; z: number }) => {
        const x = p.x - o.x,
          z = p.z - o.z;
        return (
          Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) <= size.x / 2 + 0.12 &&
          Math.abs(z * Math.cos(yaw) + x * Math.sin(yaw)) <= size.z / 2 + 0.12 &&
          p.y >= o.y - 0.12 &&
          p.y <= o.y + size.y + 0.18
        );
      };
      plates.push(() => {
        const pressed = weights.some((get) => touches(get())) || game.players.some((p) => touches(p.position));
        if (pressed) activateChannel(plate,1.25);
        prop.position.y = position.y - (pressed ? Math.min(0.12, size.y * 0.6) : 0);
      });
      continue;
    }
    const speed = values('Remote');
    if (speed) {
      // Open worlds reserve E for the block picker, including after a live edit.
      const driveKey='heights' in terrain?'KeyF':'KeyE';
      const letter=driveKey.slice(-1);
      rovers.push(prop);
      const rover = motorRover(game.physics, prop, position, size, yaw);
      weights.push(() => ({ x: prop.position.x, y: prop.position.y - size.y / 2, z: prop.position.z }));
      let pilot: Player | undefined;
      const hints = new WeakSet<Player>();
      active.push(() => {
        if (prop.position.y < o.y - 12) rover.reset();
        if (pilot) {
          const here = game.players.includes(pilot);
          const exit = pilot.input.pressed(driveKey);
          if (!here || !pilot.alive || exit || !pilot.frozen) {
            if (exit) pilot.input.consume(driveKey);
            if (here && pilot.alive) pilot.freeze(false);
            pilots.delete(pilot);
            pilot = undefined;
          }
        } else {
          for (const p of game.players) {
            if (!p.alive || pilots.has(p) || p.bot) continue;
            const { x, y, z } = p.position;
            if (Math.hypot(x - prop.position.x, y + 0.6 - prop.position.y, z - prop.position.z) > 3 || p.frozen) continue;
            if (showRemoteHints && !hints.has(p)) {
              p.hud.toast(letter+' · Control rover');
              hints.add(p);
            }
            if (!p.input.pressed(driveKey)) continue;
            p.input.consume(driveKey);
            pilot = p;
            pilots.set(p, prop);
            p.freeze(true);
            if (showRemoteHints) p.hud.toast('WASD · Drive   '+letter+' · Release');
            break;
          }
        }
        if (!pilot) return rover.drive(0, 0);
        const controls = pilot.input;
        if (controls.pressed('KeyR')) {
          controls.consume('KeyR');
          rover.reset();
        }
        const down = (k: string, arrow: string) => Number(controls.isDown(k) || controls.isDown(arrow));
        const stick = controls.move;
        const turn = stick ? Math.sign(stick[0]) * stick[0] ** 2 : down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
        rover.drive(stick?.[1] ?? (down('KeyW','ArrowUp')-down('KeyS','ArrowDown')), turn, speed);
      });
      continue;
    }
    const mass = values('Pushable'),
      length = values('Pendulum');
    if (mass || length) {
      const body = game.physics.body({
        mass: mass ?? 2,
        fixedRotation: !!mass,
        friction: mass ? 0 : 0.65,
        damping: mass ? 0.99 : 0.05,
        position,
        size,
        yaw,
        prop,
      });
      if (mass) weights.push(() => ({ x: prop.position.x, y: prop.position.y - size.y / 2, z: prop.position.z }));
      if (length) {
        const part = '@chain';
        let segment = cache.get(part);
        if (!segment) {
          const link = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }).set(0, 0, 0, 'stone_bricks');
          cache.set(part, (segment = game.props.model(link, { scale: 0.12, pivot: { x: 0.5, y: 0.5, z: 0.5 } })));
        }
        const anchor = game.physics.body({ position: { ...position, y: position.y + length }, size: { x: 0.1, y: 0.1, z: 0.1 } });
        game.physics.rope(anchor, body, Math.min(4, Math.max(2, Math.floor(length * 2))), () => game.props.spawn(segment!));
        body.impulse({ x: 4, y: 0, z: 0 });
      }
      active.push(() => {
        const p = body.position;
        if (p.y < o.y - 24) return body.move(position, yaw);
        for (const player of game.players) {
          const { x, y, z } = player.position;
          const dx = p.x - x,
            dz = p.z - z,
            distance = Math.hypot(dx, dz);
          if (distance < Math.max(size.x, size.z) / 2 + 0.6 && distance > 0.01 && Math.abs(y + 0.8 - p.y) < size.y / 2 + 0.8) {
            // Character movement already resolved its collision. Use the intended direction too,
            // so holding forward against a resting crate still transfers a push.
            const held = (key: string, arrow: string) => Number(player.input.isDown(key) || player.input.isDown(arrow));
            const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
            const side = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
            const sin = Math.sin(player.yaw),
              cos = Math.cos(player.yaw);
            const wish = ((cos * side - sin * forward) * dx - (cos * forward + sin * side) * dz) / distance;
            const speed = Math.max(0, (player.velocity.x * dx + player.velocity.z * dz) / distance, 2.8 * wish);
            const v = body.velocity;
            const closing = speed - (v.x * dx + v.z * dz) / distance;
            const push = speed > 0 ? Math.min(1.65, Math.max(0, closing) * (mass ?? 2) * 0.55) / distance : 0;
            if (speed > 0.25 && game.clock.now >= (pushes.get(player) ?? 0)) {
              player.animate('push', { layer: 'upper', fade: 0.12 });
              pushes.set(player, game.clock.now + 0.62);
            }
            if (push > 0) body.impulse({ x: dx * push, y: 0, z: dz * push });
          }
        }
      });
      continue;
    }
    const collider = physics && solid ? game.physics.body({ position, size, yaw }) : undefined;
    if (!spin && !door && !lift && !spring && !pickup && !latch) continue;
    let open = 0,
      respawn = 0;
    active.push((now) => {
      const angle = yaw + ((spin ?? 0) * now * Math.PI) / 180;
      if (spin) turn(angle);
      if (lift) prop.position.y = position.y + (lift * (1 - Math.cos((now * Math.PI) / 2))) / 2;
      if (pickup) prop.visible = now >= respawn;
      let near = latch !== undefined && (channels.get(latch) ?? -1) >= now;
      if (door || spring || pickup)
        for (const player of game.players) {
          const { x, y, z } = player.position;
          const distance = Math.hypot(prop.position.x - x, prop.position.z - z);
          if (door && distance < door && Math.abs(position.y - y) < size.y / 2 + 2) near = true;
          if (distance > Math.max(size.x, size.z) / 2 + 0.28) continue;
          const dy = y - prop.position.y - size.y / 2;
          if (spring && dy > -0.2 && dy < 0.22 && player.velocity.y <= 0) player.impulse(0, spring - player.velocity.y, 0);
          if (pickup && prop.visible && dy < 0.3 && dy > -size.y - 1.8) {
            player.animate('collect', { layer: 'upper', fade: 0.1 });
            player.hud.toast('Collected ' + o.asset.split(' ')[0]);
            prop.visible = false;
            respawn = now + pickup;
            collect?.(player,o.id);
          }
        }
      if (door || latch) {
        open = Math.min(1, Math.max(0, open + (near ? 0.1 : -0.1)));
        prop.position.y = position.y + open * (size.y + 1);
      }
      if (door || latch || lift || spin) collider?.move(prop.position, angle);
    });
  }
  if (active.length || plates.length)
    game.clock.every(1 / 30, () => {
      for (const plate of plates) plate(game.clock.now);
      for (const update of active) update(game.clock.now);
    });
  runActors(game,[...directors.values()]);
  const api = {
    controller:(id:string)=>directors.get(id),
    rovers,
    open:activateChannel,
    remote: (player: Player) => pilots.get(player),
    remoteHints(on:boolean) { showRemoteHints = on; },
    prop: (id: string) => props.get(id),
    actor: (id: string) => actors.get(id),
    active: (channel: number) => (channels.get(channel) ?? -1) >= game.clock.now,
  };
  if(logic)collect=wireLogic(game,api,scene,logic);
  return api;
}
