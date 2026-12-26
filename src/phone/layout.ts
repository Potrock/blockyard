import type { PadButton } from '../platform/api/types';
import { PAD_BUTTONS, stick, type PadState } from '../platform/player/gamepad';

export type Screen = 'ready' | 'teams' | 'watch' | 'play' | 'paused' | 'final' | 'wait';
export type Reading = { buttons: number[]; axes: number[] };
export const player = { playerLabel: 'P1 Phone', playerColor: '#50e4ce' };

/** Both sports use the same positions. The east key combines turbo and pass for a two-thumb check. */
export class PhonePad {
  private held = new Set<PadButton>();
  private taps = new Set<PadButton>();
  private move: [number, number] = [0, 0];

  update({ buttons, axes }: Reading) {
    const down = new Set<PadButton>();
    for (const b of ['A', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start'] as const) {
      if (buttons[PAD_BUTTONS.indexOf(b)] > (b === 'RT' || b === 'LT' ? 0.2 : 0.5)) down.add(b);
    }
    if (buttons[1] > 0.5) down.add('RT').add('X');
    const [x, y] = stick(axes[0], axes[1], 0.16);
    this.move = [x, -y];
    for (const b of down) if (!this.held.has(b)) this.taps.add(b);
    this.held = down;
  }

  tap(button: PadButton) {
    this.taps.add(button);
  }

  read(): PadState {
    // A quick tap can begin and end between two frames.
    const down = new Set([...this.held, ...this.taps]);
    this.taps.clear();
    return { down, move: this.move, look: [0, 0], lookTilt: 0 };
  }

  clear() {
    this.taps.clear();
    this.held.clear();
    this.move = [0, 0];
  }
}

const key = (event: string, label: string, color = '#478bde') => ({ id: event, event, label, color, fill: true });

export function layout(screen: Screen, ice: boolean, teams: string[], restart: boolean) {
  const title = ice ? 'Block Ice' : 'Block Jam';
  if (screen === 'play') return {
    ...player, kind: 'gamepad', title, modes: ['gamepad'], completeControls: true, labels: 'standard',
    parts: { left: 'stick', right: 'buttons-4', shoulders: 'lr-triggers' },
    faceLabels: {
      'face.south': 'SHOOT', 'face.west': 'PASS', 'face.east': ice ? 'CHECK' : 'SHOVE', 'face.north': 'TEAMS',
    },
    captions: {
      'stick.left': ice ? 'SKATE' : 'RUN', 'shoulder.left': 'VIEW', 'shoulder.right': 'TURBO',
      'trigger.left': ice ? 'PASS / POKE' : 'PASS / STEAL', 'trigger.right': 'TURBO',
      'menu.select': 'BOX SCORE', 'menu.start': 'PAUSE', 'face.south': ice ? 'HOLD + RELEASE' : 'JUMP / SHOOT',
    },
    instruments: { lcd: [title, player.playerLabel, ice ? 'Hold for slap shot' : 'Release at the top'] },
  };

  const rows: object[] = [];
  const keys = (...list: ReturnType<typeof key>[]) => rows.push({ type: 'keys', shape: 'screen', columns: list.length, keys: list });
  const text = { ready: 'Ready to play', teams: 'Choose your team', watch: 'Watching', paused: 'Paused', final: 'Final', wait: 'See the big screen' }[screen];
  let sub = '';
  if (screen === 'ready') {
    sub = 'Play as the guest on this screen';
    keys(key('play', 'Play'));
  } else if (screen === 'teams') {
    sub = 'Pick a team or set the bot level';
    keys(...teams.map((name, i) => key('team' + i, name)));
    keys(key('rookie', 'Rookie', '#36765a'), key('pro', 'Pro', '#36765a'), key('allstar', 'All-Star', '#36765a'), key('watch', 'Just watch', '#56576e'));
  } else if (screen === 'watch') {
    sub = 'Pick a team to play';
    keys(key('teams', 'Teams'), key('view', 'View'), key('pause', 'Pause'));
  } else if (screen === 'paused' || screen === 'final') {
    sub = screen === 'paused' ? 'The match keeps running' : 'Next match starts automatically';
    const actions = screen === 'paused' ? [key('resume', 'Resume')] : [];
    if (restart) actions.push(key('restart', 'Restart match', '#b65732'));
    if (actions.length) keys(...actions);
  }
  const lcd = { type: 'lcd', title: title + '  /  ' + player.playerLabel, text, sub };
  return { ...player, kind: 'surface', surface: { v: 1, id: screen, root: { type: 'column', children: [lcd, ...rows] } } };
}
