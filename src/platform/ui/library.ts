import { h } from './dom';
import { matchesGame, tags } from './directory';
import { cardArt, cardKeys } from './shelf';
import { tally, type Earned } from './profile';
import { ago, type Played } from './recent';
import type { DirectoryGame } from '../package/link';
import { emptyDiscovery, ratingLabel, type Discovery } from '../discovery';
import { recommendations } from './recommend';

/** A game as the library lists it: its meta's name, pitch, colour, cover and achievements. */
export interface LibraryGame {
  id: string;
  title: string;
  tagline?: string;
  tags?: string[];
  accent?: string;
  cover?: string;
  achievements?: Record<string, { title: string; description: string; hidden?: boolean }>;
}

/** What the home page knows, for the library to show. */
export interface LibraryState {
  /** The games on the home page, in its order. */
  games: LibraryGame[];
  /** The game on show. */
  current: string | null;
  /** How many are playing each game's public game now. */
  players: ReadonlyMap<string, number> | null;
  /** The games played from this browser, the latest first. */
  recent: Played[];
  /** What the signed-in player has earned (null: a guest). */
  earned: Earned | null;
  discovery: Discovery;
}

type Tab = 'all' | 'live' | 'community' | 'saved' | 'recommended';

const SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20"/></svg>';
const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.4 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.7V7zm10 0v2.7A2 2 0 0 0 18 8V7h-1zM6 20h12v2H6v-2z"/></svg>';

/** A card's game, and what its foot says of it. */
interface Entry {
  game: LibraryGame;
  /** Its owners (a community game). */
  by?: string[];
  /** When it was last played from this browser. */
  played?: number;
  reason?: string;
}

/**
 * Every game, over the home page: the ones played lately first (to jump back in), then the home
 * page's games, then the community's (uploaded by players, not on the home page), as a grid of
 * cards to search and to narrow to what's being played now. Picking one features it on the page.
 */
export class LibraryPanel {
  readonly root = h<'dialog'>('dialog.screen.library-screen', { 'aria-label': 'Browse games' });
  private http: string | null = null;
  private request?: AbortController;
  private search = h('input.library-search-input', { type: 'search', placeholder: 'Search games, genres or creators', spellcheck: false, autocomplete: 'off', 'aria-label': 'Search games' }) as HTMLInputElement;
  private tabs = h('div.library-tabs', { role: 'group', 'aria-label': 'Show games' });
  private body = h('div.library-body');
  private count = h('span.library-count');
  private tab: Tab = 'all';
  private state: LibraryState = { games: [], current: null, players: new Map(), recent: [], earned: null, discovery: emptyDiscovery() };
  /** The community's games (null: not asked yet, or it couldn't be had; `asked` says which). */
  private community: DirectoryGame[] | null = null;
  private asked: 'no' | 'asking' | 'failed' | 'yes' = 'no';
  /** The results in order, for Enter to pick the first. */
  private shown: Entry[] = [];
  /** A game picked: play it. */
  onPick: ((id: string, publicGame: boolean) => void) | null = null;

  constructor() {
    const touch = matchMedia('(pointer: coarse)').matches;
    const close = h('button.library-close', { onclick: () => this.close(), 'aria-label': 'Close', autofocus: touch }, '×');
    const field = h('label.library-search');
    field.innerHTML = SEARCH;
    field.append(this.search);
    this.search.autofocus = !touch;
    this.search.addEventListener('input', () => {
      this.render();
      this.body.scrollTop = 0;
    });
    this.search.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.body.querySelector<HTMLElement>('.library-card')?.focus();
      } else if (e.key === 'Enter' && this.shown[0]) {
        e.preventDefault();
        this.pick(this.shown[0].game.id);
      }
    });
    this.root.append(h('div.library-panel', {}, h('header.library-head', {}, h('div.library-heading', {}, h('h2.library-title', {}, 'Browse games'), this.count), field, close), this.tabs, this.body));
    this.root.addEventListener('click', (e) => e.target === this.root && this.close());
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      if (this.search.value) this.clearSearch();
      else this.close();
    });
    this.root.addEventListener('close', () => {
      if (!this.open) this.request?.abort();
    });
    cardKeys(this.body, this.search);
  }

  get open() {
    return this.root.open;
  }

  private clearSearch() {
    this.search.value = '';
    this.search.focus();
    this.render();
    this.body.scrollTop = 0;
  }

  show(http: string | null, state: LibraryState, tab: Tab = 'all') {
    this.state = state;
    this.tab = tab;
    this.search.value = '';
    this.connected(http);
    this.render();
    this.body.scrollTop = 0;
    this.root.showModal();
    if (http) void this.ask(http);
  }

  /** A connection can finish opening with the library already on screen. */
  connected(http: string | null) {
    if (this.http === http) return;
    this.http = http;
    this.request?.abort();
    this.community = null;
    this.asked = 'no';
    if (this.open && http) void this.ask(http);
  }

  update(state: LibraryState) {
    const old = this.state;
    this.state = state;
    // Keep keyboard focus and the grid still between changes to public player counts.
    if (old.earned === state.earned && old.current === state.current && old.discovery === state.discovery && old.players?.size === state.players?.size
      && !Array.from(state.players ?? []).some(([id, n]) => old.players?.get(id) !== n)) return;
    if (this.open) this.render();
  }

  close() {
    this.root.close();
    this.request?.abort();
  }

  private pick(id: string) {
    this.close();
    this.onPick?.(id, this.tab === 'live');
  }

  private async ask(http: string) {
    this.request?.abort();
    this.request = new AbortController();
    const { signal } = this.request;
    this.asked = 'asking';
    if (!this.community) this.render();
    try {
      const r = await fetch(`${http}/g/directory`, { signal });
      if (!r.ok) throw new Error();
      const { games } = await r.json() as { games: DirectoryGame[] };
      if (signal.aborted) return;
      this.community = games;
      this.asked = 'yes';
    } catch {
      if (signal.aborted) return;
      this.asked = 'failed';
    }
    if (this.open) this.render();
  }

  /** The community's games that aren't on the home page (one approved for it is there already). */
  private others(): Entry[] {
    const listed = new Set(this.state.games.map((g) => g.id));
    return (this.community ?? []).filter((g) => !listed.has(g.id)).map((g) => ({ game: { ...g, tags: g.entry?.meta?.tags }, by: g.by }));
  }

  private render() {
    const key = this.root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.padKey : undefined;
    const { games, players, recent, discovery } = this.state;
    const home: Entry[] = games.map((game) => ({ game }));
    const others = this.others();
    const all = [...home, ...others];
    const index = new Map(all.map((e) => [e.game.id, e]));
    const saved = discovery.saved.flatMap((id) => index.get(id) ?? []);
    const picks: Entry[] = this.tab === 'recommended' ? recommendations(games, recent, discovery, players) : [];
    const live = home.filter((e) => (players?.get(e.game.id) ?? 0) > 0).sort((a, b) => (players?.get(b.game.id) ?? 0) - (players?.get(a.game.id) ?? 0));
    this.count.textContent = String(all.length);

    const tab = (id: Tab, label: string, n: number | null) =>
      h('button.library-tab.directory-filter', { 'data-pad-key': 'filter-' + id, 'aria-pressed': String(this.tab === id), onclick: () => ((this.tab = id), this.render(), (this.body.scrollTop = 0)) }, label, n === null ? null : h('span.library-tab-count', {}, String(n)));
    this.tabs.replaceChildren(tab('all', 'All', null), tab('saved', 'Saved', saved.length || null), tab('recommended', 'For you', null),
      tab('live', 'Live', live.length || null), tab('community', 'Community', others.length || null));

    const query = this.search.value.trim().toLowerCase();
    const sections: (HTMLElement | null)[] = [];
    if (query) {
      const source = this.tab === 'live' ? live : this.tab === 'community' ? others : this.tab === 'saved' ? saved :
        this.tab === 'recommended' ? picks : all;
      const found = source.filter(({ game, by }) => matchesGame({ ...game, by }, query));
      // (A name that starts with what's typed comes first.)
      found.sort((a, b) => Number(b.game.title.toLowerCase().startsWith(query)) - Number(a.game.title.toLowerCase().startsWith(query)));
      this.shown = found;
      sections.push(found.length ? this.grid(found) : this.empty(`No game matches “${this.search.value.trim()}”.`, 'Clear search', () => this.clearSearch()));
    } else if (this.tab === 'saved') {
      this.shown = saved;
      sections.push(this.section('Saved games', discovery.account ? 'Private to your account' : 'Saved on this browser',
        saved.length ? this.grid(saved) : this.empty('Use the bookmark beside Play now to save a game here.')));
    } else if (this.tab === 'recommended') {
      const matches = picks.filter((p) => p.reason);
      const more = picks.filter((p) => !p.reason);
      this.shown = matches.length ? [...matches, ...more] : picks;
      sections.push(this.section('For you', 'Based on games you play, save and rate, plus public player counts.',
        picks.length ? this.grid(matches.length ? matches : picks) : this.empty('You’ve already saved or rated all the games on the shelf.')));
      if (matches.length && more.length) sections.push(this.section('Try something new', null, this.grid(more)));
    } else if (this.tab === 'live') {
      this.shown = live;
      sections.push(live.length ? this.grid(live) : this.empty(players ? 'Nobody’s in a public game right now.' : 'Player counts are unavailable.', 'Show all games', () => {
        this.tab = 'all';
        this.render();
      }));
    } else if (this.tab === 'community') {
      this.shown = others;
      sections.push(this.section('Community games', 'Made and uploaded by players, and not reviewed for the home page', this.communityGrid(others)));
    } else {
      const again = recent.flatMap((p): Entry[] => {
        const e = all.find((x) => x.game.id === p.id);
        return e ? [{ ...e, played: p.at }] : [];
      }).slice(0, 4);
      this.shown = [...again, ...home, ...others];
      if (again.length) sections.push(this.section('Jump back in', 'What you played last, from this browser', this.grid(again, 'wide')));
      sections.push(this.section('On Blockyard', null, this.grid(home)));
      if (others.length || this.asked !== 'yes') sections.push(this.section('Community games', 'Made and uploaded by players, and not reviewed for the home page', this.communityGrid(others)));
    }
    this.body.replaceChildren(...sections.filter((s) => s !== null));
    if (key) this.root.querySelector<HTMLElement>(`[data-pad-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  private section(title: string, note: string | null, content: HTMLElement): HTMLElement {
    return h('section.library-section', {}, h('header.library-section-head', {}, h('h3', {}, title), note ? h('span', {}, note) : null), content);
  }

  private empty(text: string, label?: string, action?: () => void): HTMLElement {
    return h('div.library-empty', { role: 'status' }, text, label ? h('button', { onclick: action }, label) : null);
  }

  /** The community's games, or why there are none to show. */
  private communityGrid(others: Entry[]): HTMLElement {
    if (others.length) return this.grid(others);
    if (!this.http) return this.empty('Community games are available when connected.');
    if (this.asked === 'asking' || this.asked === 'no') return this.empty('Looking…');
    if (this.asked === 'failed') return this.empty("Couldn't reach the game server.", 'Try again', () => this.http && void this.ask(this.http));
    return this.empty('Nothing here yet. Upload a game from the account menu (Your games) and put it in the directory.');
  }

  private grid(entries: Entry[], kind?: 'wide'): HTMLElement {
    return h(`div.library-grid${kind ? `.${kind}` : ''}`, {}, ...entries.map((e) => this.card(e)));
  }

  private card({ game, by, played, reason }: Entry): HTMLElement {
    const { players, current, earned } = this.state;
    const here = players?.get(game.id) ?? 0;
    const art = h('span.library-art');
    cardArt(art, game.cover);
    if (here) art.append(h('span.library-live', {}, h('span.live-dot'), `${here} playing`));
    if (game.id === current) art.append(h('span.library-onshow', {}, 'On show'));
    const { have, all } = tally(game, earned);
    const feats = all ? h('span.library-feats', {}) : null;
    if (feats) {
      feats.innerHTML = TROPHY;
      feats.append(earned ? `${have}/${all}` : String(all));
      feats.title = earned ? `${have} of ${all} achievements` : `${all} achievements to earn`;
    }
    const rating = this.state.discovery.ratings.find((r) => r.game === game.id);
    const foot = [
      reason ? h('span.library-reason', {}, reason) : null,
      played !== undefined ? h('span.library-played', {}, `Played ${ago(played)}`) : null,
      by?.length ? h('span.library-by', {}, `by ${by.join(', ')}`) : null,
      rating ? h('span.library-likes', { title: rating.total + ' ratings' }, ratingLabel(rating)) : null, feats,
    ].filter((x) => x !== null);
    const genres = tags(game).slice(0, 3).join(' · ');
    const card = h(
      'button.library-card',
      {
        'aria-current': game.id === current ? 'true' : null,
        'data-game': game.id,
        'data-pad-key': (played === undefined ? 'game-' : 'recent-') + game.id,
        onclick: () => this.pick(game.id),
      },
      art,
      h('span.library-text', {}, h('span.library-name', {}, game.title), genres ? h('span.library-tagline', {}, genres) : null, game.tagline ? h('span.library-tagline', {}, game.tagline) : null, foot.length ? h('span.library-foot', {}, ...foot) : null),
    );
    card.style.setProperty('--game', game.accent ?? '#7fd46b');
    return card;
  }
}
