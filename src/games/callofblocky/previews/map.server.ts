import { defineServer } from '@platform';
import { MAPS } from '../map';
import { PierWheel } from '../wheel';
import { shared } from './map.shared';

let wheel: PierWheel;

/** The same sky and scenery as a match. Follow the first visitor between arenas. */
export default defineServer(shared, {
  setup(game) {
    wheel = new PierWheel(game);
  },
  start() {
    wheel.start(true);
  },
  update(game) {
    wheel.update();
    const p = game.players[0]?.position;
    if (!p) return;
    const map = MAPS.find(({ bounds: b }) => p.x >= b.min.x - 20 && p.x <= b.max.x + 20 && p.z >= b.min.z - 20 && p.z <= b.max.z + 20);
    if (map && Math.abs(game.env.time - map.time) > .001) game.env.time = map.time;
  },
});
