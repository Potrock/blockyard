import { Camera, CameraOff, Image, Monitor, RefreshCw, Smartphone } from 'lucide';
import { coverFile } from '../cover';
import type { FrameToShell, ShellToFrame } from '../client/frame-protocol';
import { frameSettings } from '../client/storage';
import { previewSample, type PreviewMetrics, type PreviewSample } from '../preview';
import { h } from '../ui/dom';
import { icon, tool } from './source';

export interface LiveTarget {
  game: string;
  previewId: string;
  revision: string;
  version: string | null;
  ready: boolean;
  files?: {path:string}[];
  play: string | null;
}
export type RequestTool = <T>(tool: string, args: object) => Promise<T>;

/** A guest inside an opaque frame. The parent owns the signed-in channel. Only request IDs
 * generated here reach the game, never the server's capture challenge or credentials. */
export class StudioViewport {
  private readonly life = new AbortController();
  private readonly surface = h('div.preview-surface');
  private readonly message = h('div.preview-loading', { role: 'status' });
  private readonly summary = h('div.preview-metrics');
  private readonly status = h('span.preview-status', { role: 'status' });
  private readonly share = h<'button'>('button.studio-button.preview-share', {
    type: 'button', onclick: () => this.session ? this.disconnect() : this.connect(),
    title: 'Allow your connected editors to request this game canvas and performance counters for up to one hour.',
  });
  private readonly device = tool(Smartphone, 'Switch to phone viewport', () => this.resize());
  private readonly cover = tool(Image, 'Game cover', () => void this.editCover(), 'Cover');
  private coverDialog?: HTMLDialogElement;
  readonly root = h('div.studio-viewport', {},
    h('div.preview-options', {}, this.status, this.share, this.cover, this.device, tool(RefreshCw, 'Restart preview', () => this.restart())),
    this.surface, this.summary);
  private frame?: HTMLIFrameElement;
  private session?: EventSource;
  private active = false;
  private mobile = false;
  private timer = 0;
  private loading = 0;
  private source?: EventSource;
  private rendered?: string;
  private sequence = 0;
  private waiting?: { id: string; image: boolean; receive: (sample?: PreviewSample) => void };

  constructor(private target: LiveTarget, private endpoint: string, private avatar: string, private request: RequestTool) {
    this.disconnect();
    this.share.disabled = true;
    window.addEventListener('message', (e) => {
      if (this.frame && e.source === this.frame.contentWindow && e.data && typeof e.data === 'object') this.receive(e.data);
    }, { signal: this.life.signal });
    this.timer = window.setInterval(() => {
      if (this.active && !document.hidden && !this.waiting) this.post({ t: 'studioSample', request: 'metrics', image: false });
    }, 1000);
    this.update(target);
    const host = new URL(endpoint).origin;
    const stream = this.source = new EventSource(`${host}/g/${target.previewId}/live`);
    stream.onmessage = ({ data }) => {
      if (data === 'stopped') { this.failure('The creator stopped this preview.'); return; }
      if (typeof data !== 'string') return;
      if (/^rules:[0-9a-f]{12}$/.test(data)) this.rendered = data.slice(6);
      else if (/^[0-9a-f]{12}$/.test(data) && data !== this.rendered) this.restart(data);
    };
  }

  update(target: LiveTarget) {
    this.target = target;
    this.cover.disabled = !this.active || !target.ready;
    if (!this.frame && target.version) this.restart(target.version);
    else if (!target.play) this.failure('Build the draft to play it here.');
    else if (this.active && !this.session) this.status.textContent = target.ready ? 'Guest preview' : 'Last passing build';
  }

  dispose() {
    this.coverDialog?.close();
    this.life.abort();
    this.source?.close();
    clearInterval(this.timer);
    this.disconnect();
    this.dropFrame();
    this.root.remove();
  }

  private dropFrame() {
    clearTimeout(this.loading);
    this.active = false;
    this.cover.disabled = true;
    this.share.disabled = !this.session;
    this.waiting?.receive();
    this.frame?.remove();
    this.frame = undefined;
    this.summary.replaceChildren();
  }

  private failure(text: string) {
    this.disconnect();
    this.dropFrame();
    this.message.textContent = text.slice(0, 400);
    this.surface.replaceChildren(this.message);
  }

  private resize() {
    this.mobile = !this.mobile;
    this.surface.classList.toggle('compact', this.mobile);
    const label = this.mobile ? 'Switch to desktop viewport' : 'Switch to phone viewport';
    this.device.replaceChildren(icon(this.mobile ? Monitor : Smartphone));
    this.device.title = label;
    this.device.setAttribute('aria-label', label);
  }

  private restart(version = this.target.version) {
    this.dropFrame();
    if (!version || !this.target.play) return this.failure('Build the draft to play it here.');
    this.rendered = version;
    const host = new URL(this.endpoint).origin;
    const url = new URL('/frame.html', import.meta.env.DEV ? location.href : host);
    url.searchParams.set('game', this.target.previewId);
    url.searchParams.set('server', host.replace(/^http/, 'ws'));
    url.searchParams.set('resumePreview', '1');
    url.searchParams.set('studioPreview', '1');
    const frame = this.frame = h<'iframe'>('iframe.live-game', {
      title: 'Studio game preview', sandbox: 'allow-scripts allow-pointer-lock', allow: 'gamepad; autoplay',
      referrerpolicy: 'no-referrer', src: url.href,
    });
    let loaded = false;
    frame.onload = () => {
      if (this.frame !== frame) return;
      if (loaded) this.failure('The game left its preview.');
      loaded = true;
    };
    this.message.textContent = 'Opening guest preview…';
    this.surface.replaceChildren(frame, this.message);
    // A missing or blocked frame can finish loading without a handshake.
    // Keep listening on slow devices and give the creator a way to recover.
    this.loading = window.setTimeout(() => {
      if (this.active || this.frame !== frame) return;
      this.message.replaceChildren(h('span', {}, 'Still waiting for the game.'),
        h('button.studio-button', { type:'button', onclick:()=>this.restart() }, 'Retry preview'));
    }, 15000);
  }

  private post(message: ShellToFrame) {
    this.frame?.contentWindow?.postMessage(message, '*');
  }

  private receive(m: FrameToShell) {
    switch (m.t) {
      case 'ready':
        this.post({ t: 'init', name: 'Builder', avatar: this.avatar, kept: frameSettings() });
        break;
      case 'ticket':
      case 'invite':
      case 'busy':
        if (Number.isSafeInteger(m.id)) this.post({ t: 'reply', id: m.id, value: null });
        if (m.t === 'busy') this.failure('The preview is busy. Restart to try again.');
        break;
      case 'progress':
        if (typeof m.text === 'string') this.message.textContent = m.text.slice(0, 120);
        break;
      case 'hide':
        clearTimeout(this.loading);
        this.active = true;
        this.cover.disabled = !this.target.ready;
        this.message.remove();
        this.share.disabled = false;
        if (!this.session) this.status.textContent = this.target.ready ? 'Guest preview' : 'Last passing build';
        break;
      case 'previewError':
      case 'failed':
        this.failure(typeof m.text === 'string' ? m.text : 'The preview did not start.');
        break;
      case 'studioReply':
        if (!this.active || typeof m.request !== 'string') break;
        if (m.request === 'metrics') {
          const sample = previewSample(m.sample, false);
          if (sample) this.metrics(sample.metrics);
        } else if (this.waiting?.id === m.request) this.waiting.receive(previewSample(m.sample, this.waiting.image));
        break;
    }
  }

  private metrics(data: PreviewMetrics) {
    const n = (v: number) => Number.isFinite(v) ? Math.round(v).toLocaleString() : '–';
    const values = [data.fps > 0 ? n(data.fps) + ' fps' : 'Sampling…', n(data.drawCalls) + ' draws', n(data.triangles) + ' triangles',
      n(data.width) + ' × ' + n(data.height), n(data.players) + ' playing'];
    if (data.backend) values.push({
      webgl: 'WebGL', webgpu: 'WebGPU', 'webgpu-loading': 'Starting WebGPU', 'webgl-fallback': 'WebGL fallback',
    }[data.backend]);
    if (data.position) values.push(`XYZ  ${n(data.position.x)}  ${n(data.position.y)}  ${n(data.position.z)}`);
    this.summary.replaceChildren(...values.map((s) => h('span', {}, s)));
  }

  private disconnect() {
    this.session?.close();
    this.session = undefined;
    this.waiting?.receive();
    this.share.classList.remove('connected');
    this.share.replaceChildren(icon(Camera, 14), 'Allow MCP capture');
    this.status.textContent = this.target.ready ? 'Guest preview' : 'Last passing build';
  }

  private connect() {
    if (!this.active) return;
    const stream = this.session = new EventSource(`${this.endpoint}/inspector?game=${encodeURIComponent(this.target.game)}`, { withCredentials: true });
    this.share.replaceChildren(icon(CameraOff, 14), 'Cancel');
    this.status.textContent = 'Connecting…';
    stream.onerror = () => {
      if (stream !== this.session) return;
      this.disconnect();
      this.status.textContent = 'Capture disconnected';
    };
    stream.onmessage = ({ data }) => {
      if (stream !== this.session) return;
      if (data === 'stop') return this.disconnect();
      if (data === 'connected') {
        this.share.classList.add('connected');
        this.share.replaceChildren(icon(CameraOff, 14), 'Stop MCP capture');
        this.status.textContent = 'MCP connected';
        return;
      }
      void this.capture(stream, data);
    };
  }

  private sample(image: boolean) {
    if (!this.active || this.waiting || document.hidden) return;
    return new Promise<PreviewSample | undefined>((resolve) => {
      const id = 'snapshot' + ++this.sequence;
      const receive = (result?: PreviewSample) => {
        clearTimeout(timeout);
        this.waiting = undefined;
        resolve(result);
      };
      const timeout = window.setTimeout(receive, 4500);
      this.waiting = { id,receive,image };
      this.post({ t:'studioSample',request:id,image });
    });
  }

  /** Local photography does not connect a remote capture session. */
  private async editCover() {
    const { game,revision,version,files } = this.target;
    const { openCover } = await import('./cover');
    if (this.life.signal.aborted || this.coverDialog?.open) return;
    const valid = () => this.active && this.target.ready && this.target.revision === revision && this.rendered === version;
    this.coverDialog = openCover({
      removable: !!files?.some((f) => f.path === coverFile),
      capture: async () => {
        const result = await this.sample(true);
        if (!result?.jpeg || !valid()) throw Error('Preview busy or changed. Try again on the current revision.');
        return 'data:image/jpeg;base64,' + result.jpeg;
      },
      save: async (jpeg) => {
        if (!valid()) throw Error('The draft changed. Reopen Game cover on the current revision.');
        const result = await this.request<{error?:string}>('set_game_cover',{game,revision,source:jpeg ? 'jpeg' : 'remove',jpeg});
        if (result.error) throw Error(result.error);
        this.status.textContent = jpeg ? 'Cover saved' : 'Cover removed';
      },
    });
  }

  private async capture(stream: EventSource, data: string) {
    try {
      const { request, revision, version, image } = JSON.parse(data);
      if (!/^[a-f0-9]{32}$/.test(request) || !this.frame) return;
      const valid = () => !document.hidden && this.active && this.target.revision === revision && this.target.ready && this.rendered === version;
      const sample = valid() ? await this.sample(!!image) : undefined;
      if (stream !== this.session) return;
      const payload = sample && valid() ? { sample } : { error: document.hidden ?
        'Bring the Studio Playtest tab into view and try again.' : 'The preview is loading or changed. Wait for the current build and try again.' };
      await this.request('preview_reply', { game: this.target.game, revision, request, ...payload });
      if (stream === this.session) this.status.textContent = payload.sample ? (image ? 'Canvas shared' : 'Metrics shared') : 'Waiting for preview';
    } catch {
      if (stream === this.session) this.status.textContent = 'Capture unavailable';
    }
  }
}
