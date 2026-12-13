import type { GameContext, Player, Prop, PropModel, Vec3 } from '@platform';
import {
  driftwood, fruitBasket, gull, sailingBoat, signalBowl, sunstone, treasureChest, windmillRotor,
  sea, seaMarks, supplyRaft, whirlpool, type SeaMark, type Island, type Sail, type SeaChart,
} from '@platform/art';
import { villagers } from '../villagers';
import type { Site } from './crew';

type Model = ReturnType<typeof fruitBasket>;
type Models = ReturnType<typeof buildModels>;
function buildModels(game: GameContext) {
  const model = (skin: string, m: Model) => game.props.model(m.blueprint, { pivot: m.pivot, scale: m.scale, skin: 'voyage/' + skin });
  const ships = new Map<Sail, PropModel>();
  return {
    fruit: model('fruit', fruitBasket()), logs: model('logs', driftwood()),
    box: model('chest', treasureChest()), empty: model('empty', treasureChest(true)),
    unlit: model('bowl', signalBowl()), lit: model('lit', signalBowl(true)), stone: model('sunstone', sunstone()),
    windmill: model('rotor', windmillRotor()), gull: model('gull', gull()),
    raft: model('salvage', supplyRaft()), foam: model('current', whirlpool()),
    ship(sail: Sail) {
      let hull = ships.get(sail);
      if (!hull) ships.set(sail, hull = model('skiff/' + sail, sailingBoat(sail)));
      return hull;
    },
  };
}

const models = new WeakMap<GameContext, Models>();
const center = (i: Island, x: number, y: number, z: number) => ({ x: i.x + 0.5 + x, y: 65 + y, z: i.z + 0.5 + z });

export function portResidents(game: GameContext, home: Island, guide: string, talk: (p: Player, shop: boolean) => void) {
  return villagers(game, [
    {
      id: 'guide', name: guide, position: center(home, 1.15, 0, 18.9), yaw: -0.21, greet: 9,
      look: { skin: '#aa654b', eyes: '#26374a', build: 'slim', hair: 'pony', hairColor: '#352039', face: 'freckles',
        hat: 'brim', hatColor: '#ffcd67', top: 'camp', topColor: '#f56542', emblem: 'compass', neckwear: 'bandana',
        gloves: 'fingerless', bottom: 'trousers', bottomColor: '#15455b', trim: '#ffdd82', shoes: 'boots' },
      onTalk: (p) => talk(p, false),
    },
    {
      id: 'fruit', name: 'Nori', position: center(home, -5, 0, 14.98), greet: 4,
      look: { skin: '#8e5446', hair: 'afro', hairColor: '#271d35', face: 'lashes', top: 'apron', topColor: '#c6432c',
        accent: '#fff4be', emblem: 'heart', hat: 'none', bottom: 'jeans', shoes: 'boots' },
      onTalk: (p) => talk(p, true),
    },
    {
      id: 'wright', name: 'Pip', position: center(home, 6, 0, 14.98), greet: 4,
      look: { skin: '#db9662', hair: 'short', hairColor: '#a04630', facialHair: 'beard', face: 'specs',
        build: 'heavy', top: 'shirt', topColor: '#19809e', hat: 'beanie', hatColor: '#f6a837',
        neckwear: 'scarf', trim: '#fff6ce', gloves: 'leather', bottom: 'trousers', shoes: 'boots' },
      onTalk: (p) => talk(p, true),
    },
    {
      id: 'runner', name: 'Wren', position: center(home, -1, 0, 10), greet: 5,
      path: [center(home, -1, 0, 2), center(home, 2, 0, 1), center(home, 2, 0, 9)],
      look: { top: 'aloha', topColor: '#028474', hat: 'cap', hatColor: '#da4c48', hair: 'swept',
        hairColor: '#592b30', skin: '#e9a16d', face: 'shades', bottom: 'shorts' },
      lines: ['A full pack? Pip buys fish by the blue awning.', 'My favourite view is from the lighthouse. Climb the ladder inside!'],
    },
  ]);
}

/** Register models once per room. A replay only needs new placements. */
export function stage(game: GameContext, plan: SeaChart, sites: Site[]) {
  let m = models.get(game);
  if (!m) models.set(game, m = buildModels(game));
  const spawn = (model: PropModel, position: Vec3) => game.props.spawn(model, { position });
  const port = plan.islands[0];
  const marks = seaMarks(plan);
  const rafts = new Map<SeaMark, Prop>();
  const foam: Prop[] = [];
  let supplies = 0;
  for (const mark of marks) {
    if (mark.kind === 'salvage') {
      rafts.set(mark, spawn(m.raft, mark));
      supplies |= 1 << (mark.stop - 1);
    } else foam.push(spawn(m.foam, mark));
  }
  const flock: Prop[] = Array.from({ length: 4 }, () => spawn(m.gull, center(port, 0, 12, 1)));
  const objects = sites.map(({ island: i }) => {
    if (!i.index) return null;
    const vanes = i.kind === 'mill' ? spawn(m.windmill, center(i, 0, 9, -3.75)) : null;
    return {
      chest: spawn(m.box, i.cache), lamp: spawn(m.unlit, i.beacon),
      timber: spawn(m.logs, i.timber), fruit: spawn(m.fruit, i.fruit), light: null as Prop | null, vanes,
    };
  });
  const e = { x: 0, y: 0, z: 0 };
  const move = (time: number) => {
    // Distant points stay still. A sixteen-stop game pays for animation only
    // around the crew, with the phase preserved when someone returns.
    const close = (p: Prop) => game.players.some(q => (q.position.x - p.position.x) ** 2 + (q.position.z - p.position.z) ** 2 < 68 ** 2);
    const spin = time * 0.56;
    for (const p of foam) if (close(p)) p.quaternion.set(0, Math.sin(spin), 0, Math.cos(spin));
    for (const [mark, p] of rafts) {
      if (!close(p)) continue;
      const angle = time * 0.35 + mark.stop;
      p.position.y = sea + 0.11 * Math.sin(angle * 6);
      p.quaternion.set(0, Math.sin(angle), 0, Math.cos(angle));
    }
    for (let j = 0; j < flock.length; j++) {
      const f = flock[j];
      const a = (time * 0.38 + j * 0.23) * (j < 2 ? 1 : 0.77) + (j < 2 ? 0 : 2.3);
      const r = 13 + j * 2.65;
      f.position.set(port.x + 3 + Math.sin(a) * r, 76 + Math.sin(a * 3.1) * 1.45 + j * 1.35,
        port.z + 12 + Math.cos(a) * r);
      const y = a / 2 + Math.PI / 4, b = -0.12 + Math.cos(a * 2.75) * 0.13;
      f.quaternion.set(Math.sin(y) * Math.sin(b), Math.sin(y) * Math.cos(b), Math.cos(y) * Math.sin(b), Math.cos(y) * Math.cos(b));
    }
    for (let n = 1; n < objects.length; n++) {
      const { light, fruit, vanes } = objects[n]!;
      const site = sites[n];
      if (!fruit.visible && site.ripe <= time) fruit.visible = true;
      if (vanes) {
        const phase = time * (site.lit ? -0.53 : -0.19);
        vanes.quaternion.set(0, 0, Math.sin(phase), Math.cos(phase));
      }
      if (!light) continue;
      const angle = time * 0.69 + n;
      light.quaternion.set(0, Math.sin(angle), 0, Math.cos(angle));
      light.position.y = site.island.beacon.y + 3.13 + Math.sin(angle * 2) * 0.22;
    }
  };
  move(0);
  game.clock.every(1 / 20, () => move(game.clock.now));
  return {
    marks,
    get supplies() { return supplies; },
    nearby(x: number, z: number, range: number) {
      for (const [mark] of rafts) if ((mark.x - x) ** 2 + (mark.z - z) ** 2 < range ** 2) return mark;
    },
    collect(mark: SeaMark) {
      const p = rafts.get(mark);
      if (!p) return false;
      p.remove();
      rafts.delete(mark);
      supplies &= ~(1 << (mark.stop - 1));
      game.fx.burst({ ...mark, y: sea + 1.45 }, { count: 24, glow: 0.66, color: '#fff57e', speed: 3.1, life: 0.8 });
      return true;
    },
    ship: (sail: Sail, at: Vec3) => spawn(m.ship(sail), at),
    change(site: Site, action: 'timber' | 'fruit' | 'open' | 'lit') {
      const i = site.island;
      const o = objects[i.index]!;
      if (action === 'timber') o.timber.remove();
      if (action === 'fruit') o.fruit.visible = false;
      if (action === 'open') {
        o.chest.remove();
        o.chest = spawn(m.empty, i.cache);
      }
      if (action === 'lit') {
        o.lamp.remove();
        o.lamp = spawn(m.lit, i.beacon);
        o.light = spawn(m.stone, center(i, 0, 3.1, 0));
      }
      const at = action === 'lit' ? i.beacon : action === 'open' ? i.cache : i[action];
      e.x = at.x; e.y = at.y + (action === 'lit' ? 3 : 1); e.z = at.z;
      game.fx.burst({ ...e }, { color: action === 'timber' ? '#ffab5d' : '#ffdd67', count: 18, speed: 3.1, life: 0.8, glow: 0.55 });
    },
  };
}
