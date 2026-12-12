import { Blueprint, math, type GameContext, type Prop, type PropModel } from '@platform';
import { AXLE } from './maps/pier';

const N = 12;
const STEP = Math.PI * 2 / N;
const axis = new math.Vector3(0, 0, 1);
const colors = ['neon_pink', 'neon_yellow', 'neon_cyan', 'neon_red'];
const size = { scale: .5, pivot: { x: .5, y: .5, z: .5 } };

function buildRim(game: GameContext) {
  const bp = new Blueprint({ x: -38, y: -38, z: -6 }, { x: 77, y: 77, z: 13 });
  for (const s of [-1, 1]) {
    for (let x = -37; x <= 37; x++) for (let y = -37; y <= 37; y++) {
      const d = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      const spoke = Math.abs(Math.sin(a * N / 2)) * d < 5;
      const rim = d >= 34 && d < 36.6;
      const band = Math.abs(d - 23) < .8;
      if (rim || band || d < 6 || (spoke && d <= 34)) {
        bp.set(x, y, s * 5, band ? 'neon_cyan' : 'white_concrete');
      }
      if (rim && d > 34.6) bp.set(x, y, s * 6, Math.cos(a * N * 3) > .48 ? 'neon_yellow' : 'neon_pink');
      if (d >= 5 && d < 7) bp.set(x, y, s * 6, 'neon_yellow');
    }
  }
  for (let i = 0; i < N; i++) {
    const x = Math.round(35 * Math.cos(i * STEP));
    const y = Math.round(35 * Math.sin(i * STEP));
    bp.fill({ x, y, z: -5 }, { x, y, z: 5 }, 'iron_block');
  }
  return game.props.model(bp, size);
}

function buildCar(game: GameContext, stripe: string) {
  const bp = new Blueprint({ x: -4, y: -8, z: -4 }, { x: 9, y: 9, z: 9 });
  bp.set(0, 0, 0, 'iron_block');
  for (const h of [-1, -6]) bp.fill({ x: -4, y: h, z: -4 }, { x: 4, y: h, z: 4 }, stripe);
  bp.fill({ x: -3, y: -7, z: -3 }, { x: 3, y: -7, z: 3 }, 'white_concrete');
  bp.fill({ x: -2, y: -8, z: -2 }, { x: 2, y: -8, z: 2 }, 'blue_concrete');
  for (const x of [-3, 3]) for (const z of [-3, 3]) {
    bp.fill({ x, y: -5, z }, { x, y: -2, z }, 'white_concrete');
  }
  return game.props.model(bp, size);
}

/** A ride out over the water. One rigid wheel and twelve upright cars, all visible in replays. */
export class PierWheel {
  private rim?: PropModel;
  private models?: PropModel[];
  private wheel?: Prop;
  private cars: Prop[] = [];

  constructor(private game: GameContext) {}

  start(active: boolean) {
    // A restart removes the old props. Reuse models on successive visits to the pier.
    this.wheel = undefined;
    this.cars = [];
    if (!active) return;
    this.rim ??= buildRim(this.game);
    this.models ??= colors.map((color) => buildCar(this.game, color));
    this.wheel = this.game.props.spawn(this.rim, { position: AXLE });
    for (let i = 0; i < N; i++) this.cars.push(this.game.props.spawn(this.models[i % colors.length]));
    this.update();
  }

  update() {
    if (!this.wheel) return;
    const angle = this.game.clock.now * .12;
    this.wheel.quaternion.setFromAxisAngle(axis, angle);
    for (let i = 0; i < N; i++) {
      const a = angle + i * STEP;
      this.cars[i].position.set(AXLE.x + 17.5 * Math.cos(a), AXLE.y + 17.5 * Math.sin(a), AXLE.z);
    }
  }
}
