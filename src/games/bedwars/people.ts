import type { TeamColor } from './map';
import type { CharacterLook } from '@platform';

export { UNIFORMS } from './meta';

/** The bots: someone for each team, in its kit (a sword in hand: `held`). */
export const BOT_LOOKS: Record<TeamColor, CharacterLook> = {
  red: { build: 'broad', skin: '#e0a882', hair: 'crew', hairColor: '#8e3b1f', facialHair: 'stubble' },
  blue: { build: 'slim', curvy: true, skin: '#8c5a3a', hair: 'pony', hairColor: '#1c1714', face: 'lashes' },
  green: { build: 'heavy', skin: '#c98d64', hair: 'bald', hairColor: '#3b2619', facialHair: 'beard' },
  yellow: { build: 'slim', skin: '#f6d7c3', hair: 'swept', hairColor: '#d9b45e' },
};

/** The item shop's keeper: a big shopkeeper in an apron. */
export const SHOPKEEPER: CharacterLook = {
  build: 'heavy',
  skin: '#c98d64',
  hair: 'bald',
  hairColor: '#6a4424',
  facialHair: 'moustache',
  top: 'apron',
  topColor: '#e8dcc4',
  accent: '#7a4a2a',
  neckwear: 'bowtie',
  gloves: 'fingerless',
  gloveColor: '#553431',
  trim: '#f2ae50',
  bottom: 'trousers',
  bottomColor: '#3c4048',
  shoes: 'boots',
  shoeColor: '#6b4a2e',
};
