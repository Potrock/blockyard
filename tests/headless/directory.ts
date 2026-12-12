import { matchesGame } from '../../src/platform/ui/directory';
import { games, check } from './_harness';

/** The launcher searches the catalog's metadata alone, before loading a game's client. */
export default function directory() {
  const ids = (query: string) => games.filter((game) => matchesGame(game, query)).map((game) => game.id);
  check(ids('  ').length === games.length, 'an empty search keeps the entire shelf');
  check(ids('HoCkEy   2v2').includes('blockice'), 'a sport and a mode can find a game by its tags');
  check(!ids('hockey 2v2').includes('blockjam'), 'every search word must match');
  check(ids('block jam').includes('blockjam') && ids('blockjam').includes('blockjam'), 'title and id both work');
  check(ids('CO-OP sky').includes('skyship') && ids('coop beacons').includes('skyship'), 'punctuation and case are optional, and the tagline is searched');
  check(ids('golf').includes('golf'), 'a game whose title omits the sport can still be found');

  const upload = { id: 'find-me', title: 'Les îles', by: ['Zoë', 'Alex'] };
  check(matchesGame(upload, 'iles zoe'), 'community uploads without tags match title and creator across accents');
  check(matchesGame(upload, 'findme alex'), 'any creator and the hosted id can match');
  check(!matchesGame(upload, 'zoe hockey'), 'a match on the creator alone does not satisfy a longer query');
}
