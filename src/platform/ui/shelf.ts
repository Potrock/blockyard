import type { GameMeta } from '../api/types';
import { h } from './dom';

/** The shelf and the game browser share a cover and the number of people playing in public. */
export function cardArt(cover?: string) {
  const art = h('span.home-card-art');
  if (cover) art.style.backgroundImage = `url("${cover}")`;
  else art.classList.add('blank');
  return art;
}

export function showPlayers(badge: HTMLElement, players: number) {
  badge.classList.toggle('on', players > 0);
  badge.textContent = players ? String(players) : '';
  if (players) badge.setAttribute('aria-label', `${players} playing`);
  else badge.removeAttribute('aria-label');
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
    else if (search && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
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
      if (next < 0) search.focus();
    } else return;
    e.preventDefault();
    cards[next]?.focus();
  });
}

/** The home page's horizontal list. Picking a card and scrolling to see more games are separate actions. */
export class GameShelf {
  readonly root: HTMLElement;
  private list: HTMLElement = h('nav.home-shelf', { 'aria-label': 'Games' });
  private previous = this.arrow(-1, 'Previous games');
  private next = this.arrow(1, 'More games');
  private community: HTMLElement;
  private cards = new Map<string, { el: HTMLElement; live: HTMLElement }>();
  private current?: HTMLElement;

  constructor(private pick: (id: string) => void, browseCommunity: () => void) {
    this.root = h('div.home-rail', {}, this.previous, this.list, this.next);
    this.community = h('button.home-card.home-card-community', { title: 'Games made and uploaded by players', onclick: browseCommunity },
      cardArt(), h('span.home-card-name', {}, 'Community games'));
    cardKeys(this.list);
    // Keep native horizontal gestures. A vertical mouse wheel can run the shelf sideways too.
    this.list.addEventListener('wheel', (e) => {
      if (this.list.scrollWidth <= this.list.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      this.list.scrollLeft += e.deltaY;
    }, { passive: false });
    this.list.addEventListener('scroll', () => this.edges());
    new ResizeObserver(() => {
      this.reveal();
      this.edges();
    }).observe(this.list);
  }

  /** The server may add games after the page appears. Keep the original buttons and their focus. */
  listGames(games: GameMeta[]) {
    if (games.length < 2) return;
    if (!this.community.parentElement) this.list.append(this.community);
    for (const game of games) {
      if (this.cards.has(game.id)) continue;
      const live = h('span.home-card-live');
      const el = h('button.home-card', { title: game.tagline ?? game.title, onclick: () => this.pick(game.id) },
        cardArt(game.cover), live, h('span.home-card-name', {}, game.title));
      el.style.setProperty('--game', game.accent ?? '#7fd46b');
      this.cards.set(game.id, { el, live });
      this.list.insertBefore(el, this.community);
    }
    this.edges();
  }

  update(counts: ReadonlyMap<string, number> | null) {
    for (const [id, card] of this.cards) showPlayers(card.live, counts?.get(id) ?? 0);
  }

  select(id: string) {
    this.current?.classList.remove('current');
    this.current?.removeAttribute('aria-current');
    this.current = this.cards.get(id)?.el;
    this.current?.classList.add('current');
    this.current?.setAttribute('aria-current', 'true');
    this.reveal();
  }

  /** Scroll just the shelf, never the page. */
  private reveal() {
    const card = this.current;
    if (!card) return;
    const s = this.list;
    const margin = parseFloat(getComputedStyle(s).paddingLeft) || 0;
    const left = card.offsetLeft - margin;
    const right = card.offsetLeft + card.offsetWidth + margin - s.clientWidth;
    if (s.scrollLeft > left) s.scrollLeft = left;
    else if (s.scrollLeft < right) s.scrollLeft = right;
  }

  private edges() {
    const s = this.list;
    this.previous.disabled = s.scrollLeft <= 1;
    this.next.disabled = s.scrollLeft + s.clientWidth >= s.scrollWidth - 1;
  }

  private arrow(direction: number, label: string) {
    return h('button.shelf-arrow', {
      'aria-label': label,
      disabled: true,
      onclick: () => {
        const s = this.list;
        const step = (s.children[1] as HTMLElement).offsetLeft - (s.children[0] as HTMLElement).offsetLeft;
        const width = s.clientWidth - 2 * parseFloat(getComputedStyle(s).paddingLeft);
        const page = step * Math.max(1, Math.floor(width / step));
        s.scrollBy({ left: direction * page, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      },
    }) as HTMLButtonElement;
  }
}
