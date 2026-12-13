import { readFileSync } from 'node:fs';
import { defineGame, Models } from '../../src/platform';
import { emotes } from '../../src/platform/character/emotes';
import { bodyGestures } from '../../src/platform/character/gestures';
import { GameHost } from '../../src/platform/host/game';
import { check } from './_harness';

/** Player gestures use the existing command, clip and late-join paths. No cheats. */
export default function gestures() {
  const create = (allow = true) =>
    new GameHost(
      defineGame({
        id: 'greetings',
        title: 'Greetings',
        world: { terrain: 'flat' },
        player: { emotes: allow },
        setup(game) {
          game.items.define('pear', { name: 'Pear', kind: 'fruit' });
        },
      }),
      {
        engine: readFileSync('engine/pkg/voxel_engine_bg.wasm'),
        seed: 3,
        remote: true,
        radius: 2,
        budget: Infinity,
        cheats: false,
        player: { id: 'p1', name: 'One' },
      },
    );
  const host = create();
  const one = host.connect('One');
  const two = host.connect('Two');
  const p = host.sim.players[0];
  const exec = (line: string) => host.sim.exec('/emote ' + line, p);
  check(!exec('wave').ok, 'not before playing');
  for (const c of [one, two]) host.command(c.id, { t: 'start' });
  const step = () => host.step(1 / 30);
  const rest = () => {
    for (let i = 0; i < 54; i++) step();
  };
  step();
  check(host.sim.commands.complete('/emote ').options.length === emotes.length, 'discoverable without cheats');
  for (const e of emotes) {
    const clip = bodyGestures.find((c) => c.name === e.clip)!;
    check(clip.duration > e.time && clip.duration < 1.7, 'one shot within cooldown');
    if (e.key !== 'nod') {
      const mirror = bodyGestures.find((c) => c.name === e.clip + '_left')!;
      check(
        mirror.duration === clip.duration &&
          mirror.tracks.some((t) => t.name === 'fingersL.position') &&
          !mirror.tracks.some((t) => t.name.includes('R.')),
        'while holding use the other hand',
      );
    }
  }
  check(!exec('collect').ok && !exec('wave p2').ok && !exec('constructor').ok, 'clip and target are fixed');
  host.command(one.id, { t: 'exec', line: '/emote wave', id: 45 });
  const frame = step();
  const seen = frame.get(two.id)!.frame!.players;
  const clip = seen.find((v) => v.id === one.id)?.clip;
  check(clip?.name === 'wave' && clip.layer === 'upper' && !clip.loop && clip.speed === 1, 'another visitor sees the gesture');
  check(!seen.find((v) => v.id === two.id)?.clip, 'only animates the sender');
  check(!frame.get(two.id)!.events.some((e) => e.t === 'reply' && e.id === 45), 'command response stays private');
  check(!exec('nod').ok && p.frame().clip === clip, 'cannot spam');
  const third = host.connect('Three');
  check(third.batch.frame?.players.find((a) => a.id === one.id)?.clip?.at === clip?.at, 'late viewer gets original time');
  rest();
  check(!p.frame().clip, 'expired request removed');
  p.inventory.set(0, { item: 'pear', count: 1 });
  check(exec('wave').ok && p.frame().clip?.name === 'wave_left', 'carrying');
  p.inventory.clear();
  check(!p.frame().clip, 'changing items releases the gesture');
  rest();
  check(exec('cheer').ok, 'again after cooldown');
  p.api.animate('speak', { loop: true });
  rest();
  check(!exec('nod').ok && p.frame().clip?.name === 'speak', 'a game loop takes priority');
  p.api.animate(null);
  p.spectate(true);
  check(!exec('nod').ok, 'not while spectating');
  p.spectate(false);
  p.api.setModel(Models.gltf('custom.glb'));
  check(!exec('wave').ok, 'respect custom rigs');
  p.api.setModel(Models.character({ hair: 'bob' }));
  check(exec('point').ok, 'generated characters work');
  check(!create(false).sim.commands.complete('/emote').options.length, 'per-game opt out');
  console.log('gestures on two players, late arrival, carrying, animation priority and game opt-out');
}
