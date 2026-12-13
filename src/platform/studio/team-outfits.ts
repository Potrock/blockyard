import type { Uniform } from '../character/look';

/** Apply the same clothing to a player or a character while preserving their identity. */
export const teamOutfits = {
  Playmaker: {
    top: 'tank',
    topColor: '#16767b',
    accent: '#ffe173',
    outerwear: 'jersey',
    jerseyNumber: '07',
    trim: '#132845',
    hat: 'none',
    neckwear: 'none',
    bottom: 'shorts',
    bottomColor: '#163659',
    shoes: 'sneakers',
    shoeColor: '#fff3e5',
    gloves: 'wraps',
    gloveColor: '#fff3e5',
  },
  Skater: {
    top: 'sweater',
    topColor: '#bc3141',
    accent: '#ffecce',
    emblem: 'wings',
    outerwear: 'jersey',
    jerseyNumber: '23',
    trim: '#172743',
    hat: 'hockey',
    hatColor: '#203454',
    neckwear: 'none',
    bottom: 'shorts',
    bottomColor: '#192033',
    shoes: 'boots',
    shoeColor: '#151923',
    gloves: 'padded',
    gloveColor: '#192033',
  },
} satisfies Record<string, Uniform>;
