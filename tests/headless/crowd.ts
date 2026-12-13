import { strict as assert } from 'node:assert';
import { Euler, Quaternion } from 'three';
import { crowd } from './_crowd';
import { BONES } from '../../src/platform/character/build';

export default function actorsAtDistance() {
  for (const lean of [true, false]) {
    const limit = lean ? 24 : 48;
    const group = crowd(1, lean);
    const { players, view, skins } = group;
    const actor = players[0];
    const draw = (z: number) => {
      actor.z = z;
      group.frame();
      return view.figures.all[0].state.carried;
    };
    actor.x = 0;
    try {
      const remove = group.define('right', 'parcel');
      actor.carried = { right: 'parcel' };
      for (let i = 0; i < 5; i++) assert(!draw(limit + i), 'distant spawns skip hand poses');
      assert.equal(group.stats.reads, 0, 'no mesh or GLB work on distant spawns');
      assert.equal(group.stats.bones, BONES.length);
      assert.deepEqual(draw(limit - 1), { left: 'support', right: 'palm' });
      assert.equal(group.stats.attached, 2);
      const slots = () => {
        const nodes = skins[0].skeleton.bones.filter((b) => b.name === 'handL' || b.name === 'handR');
        return nodes.flatMap((b) => b.children.filter((c) => c.children.some((m) => 'isMesh' in m)));
      };
      assert.equal(slots().filter((n) => n.visible).length, 2);
      for (let i = 0; i < 16; i++) {
        const outside = i % 2 === 0;
        draw(limit + (outside ? 0.25 : -0.25));
        assert.equal(slots().filter((n) => n.visible).length, outside ? 0 : 2);
      }
      assert.equal(group.stats.materials, 2, 'walking along the boundary reuses mounts');
      assert.equal(group.stats.disposed, 0);
      actor.carried = undefined;
      draw(limit + 1);
      assert.equal(group.stats.attached, 1, 'stow the old prop without creating its replacement while hidden');
      assert.equal(group.stats.reads, 2);
      assert.deepEqual(draw(3), { left: 'support', right: 'support' });
      assert(group.stats.bones > BONES.length);
      assert(!draw(limit * 1.25));
      assert.equal(group.stats.attached, 0, 'release all mounts beyond the retention range');
      actor.size = 2;
      assert(draw(limit * 1.5), 'a larger avatar keeps detail proportionally farther away');
      actor.size = 1;
      actor.player = undefined;
      actor.dying = 0.5;
      assert(!draw(3), 'no shared defaults on a fallen figure');
      actor.dying = -1;
      assert(!draw(3), 'no shared defaults on a non-player');
      actor.carried = { right: 'parcel' };
      assert.deepEqual(draw(3), { right: 'palm' }, 'a specific accessory still works');
      remove();
      assert(!draw(3));
      actor.player = 'p1';
      actor.carried = undefined;
      assert(draw(3));
      const leftTurn = new Quaternion().setFromEuler(new Euler(0.2, 0, 0));
      const rightTurn = new Quaternion().setFromEuler(new Euler(0, 0, -0.1));
      const stowLeft = group.define('left', 'letter', leftTurn);
      const stowRight = group.define('right', 'box', rightTurn);
      actor.carried = { left: 'letter', right: 'box' };
      assert.deepEqual(draw(3), { left: 'palm', leftTurn, right: 'palm', rightTurn });
      actor.carried = { right: 'box' };
      draw(limit + 1);
      assert.deepEqual(draw(3), { left: 'support', right: 'palm', rightTurn });
      actor.carried = undefined;
      assert.deepEqual(draw(3), { left: 'support', right: 'support' }, 'stowing clears each wrist rotation');
      stowLeft();
      stowRight();
      players.length = 0;
      group.frame();
      assert.equal(group.stats.disposed, group.stats.materials, 'leaving the room releases every per-player material');
      assert.equal(group.scene.children.length, 0);
    } finally {
      group.dispose();
    }
  }
  console.log('  near and distant guests · boundary crossings · scale · stow and disposal');
}
