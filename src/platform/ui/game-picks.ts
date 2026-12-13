import { Bookmark, createElement, ThumbsDown, ThumbsUp } from 'lucide';
import { emptyDiscovery, ratingLabel, ratingSeconds, type Discovery, type GameRating } from '../discovery';
import { kept } from '../client/storage';
import { PREVIEW_ID } from '../package/link';
import { h } from './dom';

const mark = (icon: typeof Bookmark) => createElement(icon, { 'aria-hidden': 'true' });
const localKey = 'blockyard.saved';
function localGames() {
  try {
    const saved: unknown = JSON.parse(kept.get(localKey) ?? '[]');
    if (Array.isArray(saved)) return saved.filter((item) => typeof item === 'string').slice(0, 500) as string[];
  } catch { /* A restricted browser may only remember this visit. */ }
  return [];
}

/** Save directly from the featured game. Send a vote only after an explicit click.
 * A response for a previous account must never replace the current player's choices. */
export class GamePicks {
  data = emptyDiscovery();
  readonly save = h<'button'>('button.home-save', { type: 'button', hidden: true, onclick: () => this.toggle() }, mark(Bookmark));
  private up = h<'button'>('button', { 'aria-label': 'Like this game', title: 'Like this game', onclick: () => this.rate(1) }, mark(ThumbsUp));
  private down = h<'button'>('button', { 'aria-label': 'Dislike this game', title: 'Dislike this game', onclick: () => this.rate(-1) }, mark(ThumbsDown));
  private result = h('span', { role: 'status' });
  readonly rating = h('div.home-rating', { hidden: true, role: 'group', 'aria-label': 'Player ratings' }, this.result, this.up, this.down);
  private current = '';
  private endpoint = '';
  private account?: string;
  private request?: AbortController;
  private last = 0;
  private busy = false;
  private error = '';

  constructor(private update: (data: Discovery) => void, private announce: (message: string) => void) {}

  use(server: string, id?: string) {
    if (this.endpoint !== server || this.account !== id) {
      this.request?.abort();
      this.request = undefined;
      this.busy = false;
      this.endpoint = server;
      this.account = id;
      this.last = 0;
      this.set({ ...emptyDiscovery(), saved: id ? [] : localGames() });
    }
    if (!this.request && Date.now() - this.last > 30000) void this.load();
  }

  played() { this.last = 0; }

  select(id: string) {
    this.error = '';
    this.current = PREVIEW_ID.test(id) ? '' : id;
    this.draw();
  }

  private set(data: Discovery) {
    this.data = data;
    this.update(data);
    this.draw();
  }

  private draw() {
    const id = this.current;
    this.save.hidden = !id || !this.endpoint;
    this.save.disabled = this.busy;
    const saved = this.data.saved.includes(id);
    this.save.setAttribute('aria-pressed', String(saved));
    this.save.setAttribute('aria-label', 'Save game');
    this.save.title = saved ? 'Remove from saved games' : this.account ? 'Save game' : 'Save in this browser';
    const vote = this.vote();
    const eligible = this.data.eligible.includes(id);
    this.up.setAttribute('aria-pressed', String(vote === 1));
    this.down.setAttribute('aria-pressed', String(vote === -1));
    this.up.disabled = this.busy || (!eligible && vote !== 1);
    this.down.disabled = this.busy || (!eligible && vote !== -1);
    this.up.hidden = this.down.hidden = !this.account;
    const score = this.data.ratings.find((r) => r.game === id);
    const label = ratingLabel(score);
    const hint = this.account ? vote ? (vote === 1 ? 'You liked this game' : 'You disliked this game') :
      eligible ? 'How was it?' : `Rate after ${ratingSeconds}s of play` : '';
    this.result.textContent = this.error || [label && `${label} · ${score!.total} ratings`, hint].filter(Boolean).join(' · ');
    this.rating.hidden = !id || !this.result.textContent;
  }

  private vote() { return this.data.votes.find(([id]) => id === this.current)?.[1] ?? 0; }

  private toggle() {
    if (this.busy || !this.current) return;
    const enabled = !this.data.saved.includes(this.current);
    if (this.account) return void this.load({ action: 'save', game: this.current, enabled });
    const saved = this.data.saved.filter((id) => id !== this.current);
    if (enabled) saved.unshift(this.current);
    kept.set(localKey, JSON.stringify(saved.slice(0, 500)));
    this.set({ ...this.data, saved: saved.slice(0, 500) });
    this.announce(enabled ? 'Saved in this browser' : 'Removed from saved games');
  }

  private rate(n: number) {
    if (this.busy || !this.account) return;
    void this.load({ action: 'rate', game: this.current, vote: this.vote() === n ? 0 : n });
  }

  private async load(change?: { action: 'rate' | 'save'; game: string; vote?: number; enabled?: boolean }) {
    this.request?.abort();
    const task = this.request = new AbortController();
    const timeout = window.setTimeout(() => task.abort(), 8000);
    this.busy = !!change;
    this.error = '';
    this.draw();
    try {
      const r = this.account ? await fetch(this.endpoint + '/community', {
        method: 'POST', credentials: 'include', signal: task.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change ?? { action: 'discovery' }),
      }) : await fetch(this.endpoint + '/ratings', { signal: task.signal });
      const body = await r.json();
      if (this.request !== task) return;
      if (!r.ok || body.account !== this.account) throw Error(body.error || 'Refresh your sign-in.');
      this.last = Date.now();
      this.set(this.account ? body as Discovery : { ...this.data, ratings: body.ratings as GameRating[] });
      if (change?.game === this.current && change.action === 'save')
        this.announce(change.enabled ? 'Saved to your account' : 'Removed from saved games');
    } catch (err) {
      if (this.request !== task || !change || change.game !== this.current) return;
      const message = err instanceof Error && err.name === 'Error' ? err.message : 'Couldn’t save. Try again.';
      if (change.action === 'rate') this.error = message;
      else this.announce(message);
    } finally {
      clearTimeout(timeout);
      if (this.request === task) {
        this.request = undefined;
        this.busy = false;
        this.draw();
      }
    }
  }
}
