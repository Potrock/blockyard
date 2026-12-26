import { check } from './_harness';
import { layout, PhonePad } from '../../src/phone/layout';
import { padBindings } from '../../src/platform/player/gamepad';
import ice from '../../src/games/blockice/meta';
import jam from '../../src/games/blockjam/meta';

export default function phone() {
  const pad = new PhonePad();
  const send = (axes: number[], ...held: number[]) => pad.update({ axes, buttons: Array.from({ length: 16 }, (_, i) => +held.includes(i)) });
  send([1, -1], 0, 7);
  const turn = pad.read();
  check(turn.move.every(x => x > 0.5) && Math.hypot(...turn.move) <= 1, 'up and right together');
  for (const game of [ice, jam]) {
    const bind = padBindings(game.gamepad);
    check(turn.down.has('A') && bind.A === 'Space' && turn.down.has('RT') && bind.RT === 'ShiftLeft', 'shoot and turbo');
    check(bind.X === 'KeyE' && bind.Y === 'KeyM' && bind.LB === 'KeyV' && bind.Back === 'Tab' && bind.Start === 'pause', 'sports layout');
  }
  check(pad.read().down.has('A'), 'held across frames');
  send([0, 0], 2);
  send([0, 0]);
  const tap = pad.read();
  check(tap.down.has('X') && !tap.down.has('A') && !pad.read().down.size, 'release a shot and keep a quick pass for one frame');
  send([1, 0], 1);
  check(pad.read().down.has('RT') && pad.read().down.has('X'), 'check with one thumb');
  send([1, 0], 0, 3);
  pad.clear();
  check(!pad.read().down.size && !Math.hypot(...pad.read().move), 'a drop clears taps, holds and the stick');
  pad.tap('Y');
  check(pad.read().down.has('Y') && !pad.read().down.size, 'a spectator can reopen teams');
  check(!JSON.stringify(layout('watch', true, [], false)).includes('SHOOT'), 'no skater controls while watching');
  check(!JSON.stringify(layout('paused', true, [], false)).includes('restart'), 'no restart where the game forbids it');
}
