import type { GameMeta } from './types';

/** Controls shared by voyage() and voyageHud(). A game can edit each binding. */
export const sailingControls: Pick<GameMeta, 'controls' | 'gamepad' | 'touch'> = {
  controls: [
    ['E', 'Interact, sail or land'], ['M', 'Sea chart and pack'], ['F', 'Fish'], ['R', 'Eat a ration'],
    ['WASD', 'Walk or steer'], ['Space', 'Jump or brake'], ['O', 'Change outfit'],
  ],
  gamepad: { X: ['KeyE', 'Use'], Y: ['KeyM', 'Chart'], LB: ['KeyF', 'Fish'], RB: ['KeyR', 'Eat'], Down: ['KeyO', 'Outfits'] },
  touch: { RT: ['KeyE', 'Use'], LT: ['KeyM', 'Chart'], X: ['KeyF', 'Fish'], Y: null, Up: null, Down: ['KeyO', 'Style'], LB: ['KeyR', 'Eat'], RB: null, Left: null, Right: null },
};
