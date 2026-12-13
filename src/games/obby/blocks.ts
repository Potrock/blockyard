import type { BlockDefinition, BlockTexture } from '@platform';

// The broad planes stay quiet. The narrow lip under each landing is visible from below,
// while its entire pale top is always a safe place for the runner's feet.
const navy = '#18364b';
const keel = '#102d40';
const ivory = '#fff1cd';
const orange = '#fa5424';
const brass = '#f4ad43';
const plank = (base: string, shade: string): BlockTexture => ({
  paint: (x, y) => (x === 0 || x === 8 || (x === 3 && y < 5) || (x === 14 && y > 11) ? shade : base),
});
const solid = (color: string) => ({ color, noise: 0 });
const grain = (color: string, noise = 0.042) => ({ color, noise, scale: 4 });

function landing(top: BlockTexture, lip: string, edge = ivory): BlockDefinition {
  return {
    texture: {
      top: typeof top === 'string' ? solid(top) : top,
      side: {
        paint(x, y) {
          if (y < 2) return edge;
          if (y < 6) return lip;
          if (y === 6 || y > 13) return keel;
          if (y === 7) return '#295069';
          return (x === 2 || x === 13) && y === 11 ? '#54707b' : navy;
        },
      },
      bottom: solid(keel),
    },
  };
}

const split: BlockTexture = {
  paint(x, y) {
    const crack = [5, 6, 6, 7, 8, 7, 6, 7, 8, 8, 9, 8, 9, 10, 9, 9][y];
    if (x === crack || (x > 6 && x + y === 14 && x < 13)) return '#bd7435';
    if (x === crack + 1 || y === 0 || x === 0) return '#ffe1a1';
    return (x + y * 3) % 11 === 0 ? '#e5ae60' : '#efbd70';
  },
};

// Alternating pads have distinct marks as well as colours. Their paint leaves with
// the actual blocks, including the intermediate glass and gravel states.
function blink(base: string, line: string, double: boolean) {
  const top = {
    paint(x: number, y: number) {
      if (x === 0 || y === 0) return line;
      const dx = Math.abs(x - 7.5);
      return y >= 5 && y <= 10 && (double ? dx >= 1.5 && dx <= 2.5 : dx <= 0.5) ? ivory : base;
    },
  };
  return landing(top, base, line);
}

export const blocks: Record<string, BlockDefinition> = {
  // The detailed posts, rigging and off-course silhouettes have the original solid cells underneath.
  mooring: { transparency: 'invisible' },
  mooring_light: { transparency: 'invisible', light: 15 },
  sprigs: { shape: 'cross', solid: false, transparency: 'invisible' },
  sky_grass: {
    texture: {
      top: grain('#92b63d', 0.07),
      side: {
        paint(x, y) {
          const hem = [3, 3, 3, 4, 4, 3, 3, 2][x % 8];
          if (y < hem) return y === 0 ? '#91b33d' : '#769732';
          if (y === hem) return '#71673a';
          if (y < 10) return x < 7 ? '#ddc498' : '#e4cea4';
          return y < 12 && x < 11 ? '#b49c83' : '#8c8590';
        },
      },
      bottom: solid('#777385'),
    },
  },
  sky_shale: { texture: grain('#737889') },
  sky_slate: { texture: grain('#596276') },
  sky_strata: { texture: grain('#918d96') },

  // Launch and finish.
  flight_paint: { texture: { top: plank('#12637c', '#0c546c'), side: solid('#155770'), bottom: solid(navy) } },
  flight_timber: { texture: { top: plank('#dd9251', '#c97a3f'), side: solid('#a65631'), bottom: solid(navy) } },
  flight_deck: landing(plank(ivory, '#f2dbb4'), orange),
  flight_checkpoint: {
    texture: { top: grain('#ffc258', 0.022), side: solid('#de8e30'), bottom: solid(navy) },
    light: 15,
    glow: 0.12,
  },
  flight_rim: landing('#166880', brass, '#2b8391'),

  // The ten stages share the same profile. Each has its own material and signal colour.
  flight_step: landing('#ffe8bb', '#168499'),
  flight_beam: landing(plank('#eda755', '#d18642'), '#96552d', '#ffca75'),
  flight_post: landing('#ffedbb', '#1998a2'),
  flight_pier: { texture: { top: solid(navy), side: plank('#354964', '#263953'), bottom: solid(keel) } },
  flight_basalt: { texture: grain('#343347') },
  flight_sand: landing(split, '#d67b33', '#ffdb94'),
  flight_ledge: landing(plank('#fff1cc', '#ebdcbf'), '#268895'),
  flight_spring: { ...landing('#08768b', '#148e9a', '#66e6d4'), light: 15, glow: 0.06 },
  flight_red: blink('#de4139', '#ff8560', false),
  flight_blue: blink('#2766bf', '#6bb8f1', true),
  flight_spiral: landing('#ffce58', orange, '#ffe69a'),
  flight_tower: { texture: { top: solid('#e9d5aa'), side: grain('#f3dfb8'), bottom: solid('#b3a284') } },
  flight_band: {
    texture: {
      top: solid(navy),
      side: { paint: (_, y) => (y === 1 || y === 14 ? brass : y < 5 || y > 10 ? navy : '#17738b') },
      bottom: solid(navy),
    },
    light: 15,
    glow: 0.08,
  },
  flight_walk: landing(plank('#4a687b', '#3f5a6b'), orange, '#ffb44d'),
  flight_signal: {
    texture: {
      top: solid(brass),
      side: {
        paint(x, y) {
          if (y === 0 || y === 15) return brass;
          if (x === 0 || x === 15) return navy;
          return Math.abs(y - 7.5) < 3 ? '#ffef9b' : '#ffb236';
        },
      },
      bottom: solid(navy),
    },
    light: 15,
    glow: 0.32,
  },
};
