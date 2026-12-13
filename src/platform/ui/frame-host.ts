// An uploaded game's screen, in a sandboxed frame (docs/PROPOSAL-OPEN-UPLOADS.md, stage 3): the
// page around it (this) keeps the home page, the account and sign-in; the frame runs the game (its
// world, its code, its HUD and pause menu) at an opaque origin, with no cookie, no storage and no
// reach into this page. They talk only by messages (client/frame-protocol.ts): the frame's home
// page calls drive the real one here; Play, a room of one's own and the name to play as go back;
// the frame asks this page for room tickets (to connect as the signed-in player), for its settings
// to be kept and for invite links. A fresh frame for each uploaded game; picking another game
// closes it (a built-in one runs in this page again, with the renderer it left).
import { isHandheld } from '../settings';
import { TouchControls } from './touch';
import { FRAME_KEPT, type FrameToShell, type ShellToFrame } from '../client/frame-protocol';
import { frameSettings } from '../client/storage';
import { PREVIEW_ID } from '../package/link';
import { packageInfo, webOrigin } from '../client/packaged';
import type { FrameOpen } from '../runtime';
import type { TitleScreen } from './home';

/**
 * The frame's page: an opaque origin by its sandbox, wherever it's from. In production the game
 * server serves it (host/frame.ts): the site's host may challenge browsers (Vercel's DDoS
 * protection), and a sandboxed frame's requests carry no cookie to pass with, so every script of a
 * frame from the site could be turned away. In development, this site's dev server has it.
 */
const framePage = (server: string) => (import.meta.env.DEV ? new URL('/frame.html', location.href) : new URL('/frame.html', webOrigin(server)));

export class FrameHost {
  private frame: HTMLIFrameElement | null = null;
  private open: FrameOpen | null = null;
  private loads = 0;
  private armed = false;
  private changes?: EventSource;
  private fault?: HTMLElement;
  private playing = false;
  private firstTicket?: { at: number; request: Promise<string | null> };

  constructor(private readonly restart: (o: FrameOpen) => Promise<void>) {
    window.addEventListener('message', (e) => {
      if (this.frame && e.source === this.frame.contentWindow) this.receive(e.data as FrameToShell);
    });
    window.addEventListener('resize', () => this.arm());
  }

  /** Run an uploaded game in a frame of its own (`Runtime.frames`). */
  start(o: FrameOpen, resume = false) {
    this.close();
    this.open = o;
    this.title.onOpeningPick = (id) => {
      if (id !== o.id) this.pick(id);
    };
    const url = framePage(o.server);
    url.searchParams.set('game', o.id);
    url.searchParams.set('server', o.server);
    // Ask the host while the frame loads. The normal ticket request from
    // this specific frame consumes the result once. Previews stay guests.
    if (!PREVIEW_ID.test(o.id)) this.firstTicket = { at: performance.now(), request: this.ticket(o.id) };
    if (PREVIEW_ID.test(o.id)) {
      this.playing = resume;
      if (resume) url.searchParams.set('resumePreview', '1');
      const changes = this.changes = new EventSource(webOrigin(o.server) + '/g/' + o.id + '/live');
      changes.onmessage = ({data}) => {
        if (this.changes !== changes || data === o.version) return;
        if (/^rules:[a-f0-9]{12}$/.test(data)) { o.version=data.slice(6);return; }
        if (data === 'stopped') return this.leave('The creator stopped this preview.');
        if (!/^[a-f0-9]{12}$/.test(data)) return;
        this.start({...o,version:data}, this.playing);
      };
    }
    if (o.room) url.searchParams.set('room', o.room);
    if (o.shard > 1) url.searchParams.set('shard', String(o.shard));
    const frame = document.createElement('iframe');
    frame.className = 'game-frame';
    frame.title = 'Game';
    // Scripts and pointer lock; not `allow-same-origin` (an opaque origin: no cookie, no storage,
    // no reach into this page), no popups, no navigating this page.
    frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    frame.setAttribute('allow', 'gamepad; fullscreen; autoplay; clipboard-write');
    this.loads = 0;
    // A frame that goes to another page (the game navigated it) is closed: only ours runs there.
    frame.addEventListener('load', () => {
      if (this.frame === frame && ++this.loads > 1) this.leave('The game left its page');
    });
    frame.src = url.href;
    o.canvas.classList.add('framed-away');
    document.body.classList.add('framed');
    o.ui.parentElement!.insertBefore(frame, o.ui);
    this.frame = frame;
  }

  private get title(): TitleScreen {
    return this.open!.carry.title as TitleScreen;
  }

  private post(m: ShellToFrame) {
    // (An opaque origin can only be addressed as '*': the message goes to this frame's window alone.)
    this.frame?.contentWindow?.postMessage(m, '*');
  }

  private receive(m: FrameToShell) {
    const o = this.open;
    if (!o) return;
    const title = this.title;
    switch (m.t) {
      case 'previewError': {
        if (!this.changes || this.fault || typeof m.text !== 'string') return;
        const box = this.fault = document.createElement('div');
        box.className = 'live-fault';
        box.setAttribute('role', 'alert');
        box.textContent = 'Preview paused · ' + m.text.slice(0,400) + '\nSave a fix in Studio or through MCP to resume.';
        document.body.append(box);
        return;
      }
      case 'ready': {
        const current = packageInfo([...o.games, ...o.hidden].find(game => game.meta.id === o.id));
        // A new live preview may have replaced the version in the catalog.
        const entry = current?.version === o.version ? current : undefined;
        this.post({ t: 'init', kept: frameSettings(), name: title.name(), avatar: title.avatar(), entry });
        title.onPlayBounds = () => this.arm();
        this.post({ t: 'cover', covered: title.covered });
        return;
      }
      case 'show': {
        const g = m.game;
        title.show({
          ...g,
          online: g.online ? {
            server: g.online.server, game: g.online.game, room: g.online.room,
            onRoom: g.online.rooms ? (own) => this.post({ t: 'room', own }) : undefined,
            onVisit: (to) => this.pick(to.game, to.room, to.shard),
          } : null,
          onPlay: () => this.post({ t: 'play', name: title.name(), avatar: title.avatar() }),
          onPick: (id) => this.pick(id),
        });
        this.arm();
        return;
      }
      case 'select':
        return title.select(m.id, m.title, m.quiet === true);
      case 'progress':
        return title.progress(m.fraction, m.text);
      case 'setReady':
        title.setReady();
        return this.arm();
      case 'present':
        return title.present(m.names);
      case 'failed':
        return title.failed(m.text, (id) => this.pick(id));
      case 'busy':
        void title.busy(m.text, m.seconds).then((value) => this.post({ t: 'reply', id: m.id, value }));
        return;
      case 'hide':
        this.playing = true;
        title.hide();
        this.arm();
        // The game has the keys now.
        this.frame?.focus();
        return;
      case 'press':
        // (Only while the button may be pressed: a frame can't press it at will.)
        if (!this.armed) return;
        // The join dialog held focus. Return it before the frame requests pointer lock.
        this.frame?.focus({ preventScroll: true });
        // A phone: the whole screen, sideways (the tap in the frame lets this page ask too).
        if (isHandheld()) void TouchControls.fill();
        title.press();
        return;
      case 'address': {
        const at = new URL(location.href);
        at.searchParams.set('game', m.game);
        if (m.room) at.searchParams.set('room', m.room);
        else at.searchParams.delete('room');
        if (m.shard && m.shard > 1) at.searchParams.set('shard', String(m.shard));
        else at.searchParams.delete('shard');
        history.replaceState(null, '', at);
        return;
      }
      case 'keep':
        if (FRAME_KEPT.includes(m.key)) {
          try {
            localStorage.setItem(m.key, m.value);
          } catch {
            // (no storage: not kept)
          }
        }
        return;
      case 'ticket': {
        const frame = this.frame;
        const ready = m.game === o.id ? this.firstTicket : undefined;
        if (ready) this.firstTicket = undefined;
        // Tickets expire in one minute. Leave time for a slow connection.
        const request = ready && performance.now() - ready.at < 30000 ? ready.request : this.ticket(m.game);
        void request.then((value) => {
          if (this.frame === frame) this.post({ t: 'reply', id: m.id, value });
        });
        return;
      }
      case 'invite':
        return this.post({ t: 'reply', id: m.id, value: location.href });
    }
  }

  /** A room ticket for the signed-in player (null: a guest, or none to be had). */
  private async ticket(game: string): Promise<string | null> {
    if (!this.open || game !== this.open.id || PREVIEW_ID.test(game)) return null;
    const r = await fetch(`${webOrigin(this.open.server)}/tickets`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game }) }).catch(() => null);
    if (!r?.ok) return null;
    const body = await r.json().catch(() => null);
    return typeof body?.ticket === 'string' ? body.ticket : null;
  }

  /**
   * Tell the frame where the Play button is while it may be pressed (the click falls through the
   * button to the frame, which needs a click of its own to lock the pointer), and nothing when not.
   */
  private arm() {
    if (!this.open) return;
    const r = this.title.playRect();
    this.armed = !!r;
    this.post({ t: 'playButton', rect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null });
  }

  /** Another game picked: this frame goes; the game runs in this page (built in) or a frame of its own (uploaded). */
  private pick(id: string, room?: string, shard?: number) {
    const o = this.open;
    if (!o) return;
    this.close();
    const url = new URL(location.href);
    url.searchParams.set('game', id);
    for (const p of ['room', 'shard']) url.searchParams.delete(p);
    if (room) url.searchParams.set('room', room);
    else if (shard && shard > 1) url.searchParams.set('shard', String(shard));
    history.replaceState(null, '', url);
    o.carry.title.select(id);
    this.restart(o).catch((err: unknown) => {
      console.error(err);
      o.carry.title.failed(err instanceof Error ? err.message : String(err), (next) => {
        this.open = o;
        this.pick(next);
      });
    });
  }

  /** The frame went wrong (left its page): it goes, and the home page says so. */
  private leave(why: string) {
    const o = this.open;
    this.close();
    if (o) o.carry.title.failed(why, (id) => ((this.open = o), this.pick(id)));
  }

  close() {
    if (!this.frame || !this.open) return;
    this.title.onPlayBounds = undefined;
    this.title.onOpeningPick = null;
    this.fault?.remove();
    this.fault = undefined;
    this.changes?.close();
    this.changes = undefined;
    this.firstTicket = undefined;
    this.playing = false;
    this.frame.remove();
    this.frame = null;
    this.open.canvas.classList.remove('framed-away');
    document.body.classList.remove('framed');
    this.armed = false;
    this.open = null;
  }
}
