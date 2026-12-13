import { MousePointer2 } from 'lucide';
import { h } from '../ui/dom';
import { icon } from './source';
import type { SourcesView } from './code-editor';
import type { EditorLocation, EditorPeer } from './editor-locations';
import './peers.css';

/** No polling. A cursor update is sent only with explicit sharing and another editor present. */
export class EditorPeers {
  readonly badges = h('div.editor-badges', { 'aria-label': 'Other editors' });
  private readonly members = h('div.editor-members');
  private readonly share = h<'button'>('button.studio-button', { type: 'button', 'aria-pressed': 'false', onclick: () => {
    this.sharing = !this.sharing;
    this.share.setAttribute('aria-pressed', String(this.sharing));
    this.share.replaceChildren(icon(MousePointer2, 13), this.sharing ? 'Hide my cursor' : 'Share my cursor');
    this.schedule();
  } }, icon(MousePointer2, 13), 'Share my cursor');
  readonly panel = h('section.editor-peers', {}, h('h2', {}, 'Here now'), this.members, this.share,
    h('p.studio-hint', {}, 'Share your filename, line and column with editors in this draft. Unsaved text stays in your browser.'));
  private readonly life = new AbortController();
  private peers: EditorPeer[] = [];
  private sharing = false;
  private key = '';
  private file = '';
  private revision = '';
  private line = 1;
  private column = 1;
  private timer = 0;
  private sending = false;
  private previous = '';

  constructor(private source: SourcesView, private endpoint: string, private jump: (where: EditorLocation) => void,
    feed: EventSource) {
    this.panel.hidden = true;
    const { signal } = this.life;
    feed.addEventListener('seat', (e) => {
      this.key = (e as MessageEvent<string>).data;
      this.previous = '';
      this.schedule();
    }, { signal });
    feed.addEventListener('editors', (e) => {
      this.peers = JSON.parse((e as MessageEvent<string>).data) as EditorPeer[];
      this.display();
    }, { signal });
    feed.addEventListener('error', () => {
      this.key = '';
      this.peers = [];
      this.display();
    }, { signal });
    document.addEventListener('visibilitychange', () => this.schedule(), { signal });
    source.onCursor = (line, column) => {
      this.line = line;
      this.column = column;
      this.schedule();
    };
  }

  dispose() {
    this.life.abort();
    this.source.onCursor = undefined;
    this.source.showCarets([]);
    this.key = '';
    this.badges.remove();
    this.panel.remove();
    clearTimeout(this.timer);
  }

  update(path: string, revision: string) {
    this.file = path;
    this.revision = revision;
    this.display();
  }

  private display() {
    const peers = this.peers;
    this.badges.replaceChildren();
    this.members.replaceChildren();
    this.panel.hidden = peers.length === 0;
    const active = (p: EditorPeer) => p.cursor?.revision === this.revision;
    for (const [i, peer] of peers.entries()) {
      const location = active(peer) ? peer.cursor : undefined;
      const text = location ? location.path + ' · ' + location.line + ':' + location.column : 'Online';
      const label = peer.name + ' · ' + text;
      const attrs = { type: 'button', title: label, 'aria-label': label, disabled: !location,
        onclick: () => { if (location) this.jump(location); } };
      const badge = () => h('span.editor-dot.ink-' + (peer.slot % 8), {}, [...peer.name][0]?.toUpperCase() || '?');
      if (i < 3) this.badges.append(h('button', attrs, badge()));
      this.members.append(h('button', attrs, badge(), h('span', {}, h('strong', {}, peer.name), h('small', {}, text))));
    }
    this.source.showCarets(peers.filter((p) => active(p) && p.cursor?.path === this.file));
    this.schedule();
  }

  private schedule() {
    if (this.timer || this.sending || !this.key || (!this.sharing && !this.previous)) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      void this.send();
    }, 300);
  }

  private async send() {
    const key = this.key;
    if (!key || this.life.signal.aborted) return;
    const cursor = this.sharing && !document.hidden && this.peers.length && this.file && this.revision ?
      { revision: this.revision, path: this.file, line: this.line, column: this.column } : null;
    const tag = cursor ? JSON.stringify(cursor) : '';
    if (tag === this.previous) return;
    this.previous = tag;
    this.sending = true;
    try {
      const res = await fetch(this.endpoint + '/cursor', {
        credentials: 'include', signal: this.life.signal, method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, cursor }),
      });
      if (!res.ok && key === this.key) this.previous = '';
    } catch {
      if (key === this.key) this.previous = '';
    } finally {
      this.sending = false;
      if (this.previous === tag || this.key !== key) this.schedule();
    }
  }
}
