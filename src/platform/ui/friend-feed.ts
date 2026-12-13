import type { SocialSummary } from '../community';

/** A single stream for the signed-in hub and its community dialog. Events contain
 * no personal information. Collapse bursts and never keep a stream during play. */
export class FriendFeed {
  private stream?: EventSource;
  private task?: AbortController;
  private timer?: number;
  private user = '';
  private endpoint = '';
  private shown = false;
  private wanted = false;

  constructor(private update: (summary?: SocialSummary) => void, private changed: () => void) {
    document.addEventListener('visibilitychange', this.sync);
    window.addEventListener('pagehide', () => this.stop());
    window.addEventListener('pageshow', this.sync);
  }

  watch(server: string | null, user?: string, shown = true) {
    const next = server ? server + '/community' : '';
    if (next !== this.endpoint || this.user !== (user ?? '')) {
      this.stop();
      this.update();
    }
    this.endpoint = next;
    this.user = user ?? '';
    this.shown = shown;
    this.sync();
  }

  private sync = () => {
    if (!this.user || !this.endpoint || !this.shown || document.hidden) return this.stop();
    if (this.stream) return;
    if (!window.EventSource) return this.refresh();
    const stream = this.stream = new EventSource(this.endpoint + '?hub=1', { withCredentials: true });
    stream.onopen = stream.onmessage = () => {
      if (stream !== this.stream) return;
      this.changed();
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.refresh(), 180);
    };
    stream.onerror = () => {
      if (stream !== this.stream) return;
      this.update();
      if (stream.readyState === EventSource.CLOSED) {
        this.stop();
        this.refresh();
      }
    };
  };

  private refresh() {
    if (this.task) {
      this.wanted = true;
      return;
    }
    const task = this.task = new AbortController();
    const timer = window.setTimeout(() => task.abort(), 7000);
    void fetch(this.endpoint, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'summary' }), signal: task.signal,
    }).then(async (r) => {
      const s = r.ok ? await r.json() as SocialSummary : undefined;
      if (task === this.task) this.update(s?.account === this.user ? s : undefined);
    }).catch(() => {}).finally(() => {
      clearTimeout(timer);
      if (task !== this.task) return;
      this.task = undefined;
      if (this.wanted) {
        this.wanted = false;
        this.refresh();
      }
    });
  }

  private stop() {
    clearTimeout(this.timer);
    this.task?.abort();
    this.task = undefined;
    this.wanted = false;
    this.stream?.close();
    this.stream = undefined;
  }
}
