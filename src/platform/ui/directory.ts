import type { GameMeta } from '../api/types';
import type { DirectoryGame } from '../package/link';
import { h } from './dom';
import { cardArt, cardKeys, showPlayers } from './shelf';

type View = 'all' | 'live' | 'community';
type Listing = Pick<GameMeta, 'id' | 'title' | 'tagline' | 'tags' | 'accent' | 'cover'> & { by?: string[] };

// Older uploads have no tags. Only strings from an upload belong in the label and the search index.
const tags = (g: Listing) => Array.isArray(g.tags) ? g.tags.filter((tag) => typeof tag === 'string') : [];
const fold = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Each word may match a different field. "coop", "co-op" and "Co op" all find co-op games. */
export function matchesGame(game: Listing, query: string): boolean {
  if (!query.trim()) return true;
  const fields = [game.title, game.id, game.tagline, ...tags(game), ...(game.by ?? [])].map((s) => fold(s ?? ''));
  return query.trim().split(/\s+/).every((word) => {
    const key = fold(word);
    return fields.some((field) => field.includes(key));
  });
}

const views = { all: 'All games', live: 'Playing now', community: 'Community' };

/**
 * Browse the shelf without starting a world for each game. Only the community view makes a
 * request of its own. Those uploads stay separate from the games approved for the home page.
 */
export class DirectoryPanel {
  readonly root = h('dialog.screen.directory-screen', { 'aria-label': 'Browse games' }) as HTMLDialogElement;
  private search = h('input.directory-search', { type: 'search', placeholder: 'Search games or genres', 'aria-label': 'Search games', autocomplete: 'off', spellcheck: false }) as HTMLInputElement;
  private grid = h('div.directory-grid');
  private notice = h('div.directory-notice', {}, 'Uploaded by players. These games haven’t been reviewed for the home page.');
  private empty = h('div.directory-empty', { role: 'status' });
  private filters = new Map<View, HTMLButtonElement>();
  private view: View = 'all';
  private current = '';
  private http: string | null = null;
  private request?: AbortController;
  private counts: ReadonlyMap<string, number> | null = null;
  private cards = new Map<Listing, { el: HTMLElement; badge: HTMLElement }>();

  constructor(private games: GameMeta[], private pick: (id: string, publicGame: boolean) => void) {
    const filters = h('div.directory-filters', { role: 'group', 'aria-label': 'Show games' });
    for (const view of Object.keys(views) as View[]) {
      const button = h('button.directory-filter', { onclick: () => this.choose(view) }, view === 'live' ? h('span.live-dot') : null, views[view]) as HTMLButtonElement;
      this.filters.set(view, button);
      filters.append(button);
    }
    // Opening the list on a phone shouldn't also bring up the keyboard over it.
    const close = h('button.profile-close', { onclick: () => this.close(), 'aria-label': 'Close', autofocus: matchMedia('(pointer: coarse)').matches }, '×');
    this.root.append(
      h('div.directory-panel', {},
        h('header.directory-head', {}, h('h2.profile-name', {}, 'Browse games'), this.search, close),
        filters, this.notice, this.empty, this.grid,
      ),
    );
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    this.root.addEventListener('close', () => {
      if (!this.root.open) this.request?.abort();
    });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        this.close();
      }
    });
    cardKeys(this.grid, this.search);
    this.search.addEventListener('input', () => {
      this.grid.scrollTop = 0;
      this.filter();
    });
    this.search.addEventListener('keydown', (e) => {
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const first = this.grid.querySelector<HTMLElement>('button:not([hidden])');
      if (e.key === 'Enter') first?.click();
      else first?.focus();
    });
  }

  show(view: View, current: string, http: string | null) {
    this.current = current;
    this.http = http;
    this.search.value = '';
    this.choose(view);
    this.root.showModal();
  }

  close() {
    this.root.close();
  }

  /** A connection can finish opening with the directory already on screen. */
  connected(http: string) {
    if (this.http === http) return;
    this.http = http;
    if (this.root.open && this.view === 'community') this.choose('community');
  }

  /** The shelf's regular poll also updates an open list, without moving focus or the scroll position. */
  update(counts: ReadonlyMap<string, number> | null) {
    this.counts = counts;
    if (!this.root.open || this.view === 'community') return;
    for (const game of this.games) if (!this.cards.has(game)) this.add(game);
    this.filter();
  }

  private choose(view: View) {
    this.request?.abort();
    this.view = view;
    for (const [key, button] of this.filters) button.setAttribute('aria-pressed', String(key === view));
    this.notice.hidden = view !== 'community';
    this.search.placeholder = view === 'community' ? 'Search games or creators' : 'Search games or genres';
    this.cards.clear();
    this.grid.replaceChildren();
    this.grid.scrollTop = 0;
    this.empty.replaceChildren();
    if (view === 'community') {
      this.request = new AbortController();
      void this.community(this.request.signal);
    } else {
      for (const game of this.games) this.add(game);
      this.filter();
    }
  }

  private async community(signal: AbortSignal) {
    this.empty.textContent = 'Loading community games…';
    try {
      if (!this.http) throw new Error();
      const r = await fetch(`${this.http}/g/directory`, { signal });
      if (!r.ok) throw new Error();
      const { games } = await r.json() as { games: DirectoryGame[] };
      if (signal.aborted) return;
      if (!games.length) {
        this.empty.textContent = 'No community games yet. Upload one from Your games in the account menu.';
        return;
      }
      for (const game of games) this.add({ ...game, tags: game.entry?.meta?.tags });
      this.filter();
    } catch {
      if (!signal.aborted) this.empty.replaceChildren('Couldn’t load community games.', h('button', { onclick: () => this.choose('community') }, 'Try again'));
    }
  }

  private add(game: Listing) {
    const badge = h('span.home-card-live');
    const [genre, ...more] = tags(game);
    const details = game.by ? `by ${game.by.join(', ')}` : genre || game.tagline;
    const el = h(
      'button.directory-card',
      {
        title: game.tagline ?? game.title,
        'aria-current': game.id === this.current ? 'true' : null,
        onclick: () => {
          this.close();
          this.pick(game.id, this.view === 'live');
        },
      },
      cardArt(game.cover), badge,
      h('span.directory-text', {},
        h('span.directory-title', {}, game.title),
        h('span.directory-detail', {}, details, !game.by && more.length ? h('span', {}, ' · ' + more.join(' · ')) : null),
        game.by && game.tagline ? h('span.directory-tagline', {}, game.tagline) : null,
      ),
    );
    el.style.setProperty('--game', game.accent ?? '#7fd46b');
    this.cards.set(game, { el, badge });
    this.grid.append(el);
  }

  private filter() {
    // The community request owns its loading, error and empty states.
    if (this.view === 'community' && !this.cards.size) return;
    let shown = 0;
    for (const [game, { el, badge }] of this.cards) {
      const players = this.counts?.get(game.id) ?? 0;
      showPlayers(badge, players);
      el.hidden = (this.view === 'live' && !players) || !matchesGame(game, this.search.value);
      if (!el.hidden) shown++;
    }
    if (shown) this.empty.replaceChildren();
    else if (this.search.value.trim()) {
      this.empty.replaceChildren('No matching games.', h('button', { onclick: () => {
        this.search.value = '';
        this.search.focus();
        this.filter();
      } }, 'Clear search'));
    } else {
      this.empty.replaceChildren(this.counts ? 'Nobody is playing a public game yet.' : 'Player counts are unavailable.',
        h('button', { onclick: () => this.choose('all') }, 'Show all games'));
    }
  }
}
