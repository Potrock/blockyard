import type { GameMeta } from '../api/types';
import { ArrowRight, Bookmark, createElement } from 'lucide';
import { tags } from './directory';
import { h } from './dom';

let cards: Map<string, string> | undefined;

export function cardSource(cover: string) {
  cards ??= new Map([...document.querySelectorAll<HTMLMetaElement>('meta[name="blockyard-card"]')]
    .map(m => [m.dataset.cover!, m.content]));
  return cards.get(cover) ?? cover;
}

/** The game's name is already in the button. Defer pictures below the fold,
 * including creator uploads, so Play and the featured artwork get priority. */
export function cardArt(art: HTMLElement, cover?: string) {
  if (!cover) {
    art.classList.add('blank');
    return;
  }
  const src = cardSource(cover);
  const image = h<'img'>('img', { alt: '', loading: 'lazy', decoding: 'async', fetchpriority: 'low', src });
  if (src !== cover) image.addEventListener('error', () => { image.src = cover; }, { once: true });
  art.prepend(image);
}

/** Move focus through visible cards without loading their games. In the grid, up from the first row goes back to search. */
export function cardKeys(list: HTMLElement, search?: HTMLInputElement) {
  list.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || !(e.target instanceof HTMLButtonElement)) return;
    const cards = [...list.querySelectorAll<HTMLButtonElement>('button:not([hidden])')];
    const at = cards.indexOf(e.target);
    let next: number;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = cards.length - 1;
    else if (e.key === 'ArrowLeft') next = at - 1;
    else if (e.key === 'ArrowRight') next = at + 1;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // The recent, catalog and community sections may all have short last rows.
      // Aim for the closest column in the adjacent row instead of assuming a fixed grid.
      const step = e.key === 'ArrowUp' ? -1 : 1;
      const current = cards[at];
      let i = at + step;
      while (cards[i] && cards[i].offsetTop === current.offsetTop) i += step;
      next = i;
      while (cards[i] && cards[i].offsetTop === cards[next].offsetTop) {
        if (Math.abs(cards[i].offsetLeft - current.offsetLeft) < Math.abs(cards[next].offsetLeft - current.offsetLeft)) next = i;
        i += step;
      }
      if (next < 0) search?.focus();
    } else return;
    e.preventDefault();
    cards[next]?.focus();
  });
}

/** A short caption for a cover. Keep the sport and team size together. */
export function genres(game: GameMeta) {
  const all = tags(game);
  const specific = all.filter((tag) => tag !== 'Sports');
  return (specific.length >= 2 ? specific : all).slice(0, 2).join(' · ') || 'Multiplayer';
}

/** A game's card stays mounted when filtered or featured, including when the server adds games. */
export class GameShelf {
  readonly root: HTMLElement;
  private list = h('div.home-shelf');
  private filters = h('div.home-filters', { role: 'group', 'aria-label': 'Filter games' });
  private cards = new Map<string, { el: HTMLElement; live: HTMLElement; tags: string[] }>();
  private filter = 'All';
  private current = '';

  constructor(private pick: (id: string) => void, browse: () => void) {
    for (const genre of ['All', 'Co-op', 'Sports', 'Adventure', 'PvP']) {
      this.filters.append(h('button', {
        onclick: () => {
          this.filter = genre;
          this.refresh();
        },
      }, genre));
    }
    const all = h('button.home-all', { onclick: browse, 'aria-haspopup': 'dialog' }, 'View all',
      createElement(ArrowRight, { 'aria-hidden': 'true' }));
    this.root = h('section.home-explore', { 'aria-labelledby': 'explore-title' },
      h('header.home-bar', {}, h('h2#explore-title', {}, 'Explore games'), this.filters, all), this.list);
    cardKeys(this.list);
  }

  listGames(games: GameMeta[]) {
    for (const game of games) {
      if (this.cards.has(game.id)) continue;
      const live = h('span.home-card-live');
      const art = h('span.home-card-art', {}, live);
      cardArt(art, game.cover);
      const el = h('button.home-card', { 'data-game': game.id, title: game.tagline ?? game.title, onclick: () => this.pick(game.id) },
        art, h('strong', {}, game.title), h('span.home-card-tags', {}, genres(game)));
      el.style.setProperty('--game', game.accent ?? '#7fd46b');
      this.cards.set(game.id, { el, live, tags: tags(game) });
      this.list.append(el);
    }
    this.refresh();
  }

  update(counts: ReadonlyMap<string, number> | null) {
    for (const [id, { live }] of this.cards) {
      const n = counts?.get(id);
      live.textContent = n ? `${n} playing` : '';
    }
  }

  select(id: string) {
    this.current = id;
    this.refresh();
  }

  mark(saved: string[]) {
    const ids = new Set(saved);
    for (const [id, { el }] of this.cards) {
      const badge = el.querySelector('.home-card-saved');
      if (ids.has(id) && !badge) el.firstElementChild?.append(h('span.home-card-saved', { title: 'Saved' },
        createElement(Bookmark, { 'aria-label': 'Saved' })));
      if (!ids.has(id)) badge?.remove();
    }
  }

  private refresh() {
    for (const button of this.filters.children) {
      button.setAttribute('aria-pressed', String(button.textContent === this.filter));
    }
    for (const [id, card] of this.cards) {
      // Keep the full set of matches when filtering, even if the only match is featured.
      card.el.hidden = this.filter === 'All' ? id === this.current : !card.tags.includes(this.filter);
      if (id === this.current) card.el.setAttribute('aria-current', 'true');
      else card.el.removeAttribute('aria-current');
    }
  }
}
