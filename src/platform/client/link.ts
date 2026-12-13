import { decode, encode } from '../net/codec';
import { FrameReader } from '../net/delta';
import { initialEvents } from '../net/initial';
import { CLOSE_UNKNOWN, type ClientCommand, type HostBatch, type ServerWelcome, type TimedBatch, type WireBatch } from '../net/protocol';
import type { SimFrame } from '../sim/sim';

/**
 * The server closed the connection before its welcome: turned away (full, busy, too many from this
 * address: its close code and reason) or out of reach. Worth trying again, unless there's no such game.
 */
export class Refused extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }

  get retry(): boolean {
    return this.code !== CLOSE_UNKNOWN;
  }
}

/**
 * A client's connection to its game server (`wss://host/<game>`): the host runs there on its own
 * clock. The client sends its controls as `input` each frame, and batches arrive stamped with the
 * host's time for smooth playback.
 */
export class SocketLink {
  private lost: CloseEvent | null = null;
  private closeHandler: ((code: number, reason: string) => void) | null = null;
  private handler: ((b: HostBatch) => void) | null = null;
  private waiting: TimedBatch[] = [];
  /** Frames arrive as patches on the one before. */
  private frames = new FrameReader<SimFrame>();

  private constructor(
    private ws: WebSocket,
    readonly welcome: ServerWelcome,
    /** Where it's connected (`wss://host/<game>`). */
    readonly url: string,
  ) {}

  /** Connect and wait for the welcome: which game, which world (the player comes with `start`). */
  static connect(url: string, signal?: AbortSignal): Promise<SocketLink> {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      // Older servers ignore the hint and send the same events uncompressed.
      const address = new URL(url);
      address.searchParams.set('content', '1');
      const ws = new WebSocket(address.href);
      const cancel = () => {
        reject(signal!.reason);
        ws.close();
      };
      signal?.addEventListener('abort', cancel, { once: true });
      let link: SocketLink | null = null;
      ws.onmessage = (e: MessageEvent<string>) => {
        const m = decode<ServerWelcome | WireBatch>(e.data);
        if (link) link.deliver(m as WireBatch);
        else if ('t' in m && m.t === 'welcome') {
          signal?.removeEventListener('abort', cancel);
          resolve((link = new SocketLink(ws, m, url)));
        }
      };
      // Turned away (full, too many connections) or unreachable: the server's reason, if it gave one.
      ws.onclose = (e: CloseEvent) => {
        signal?.removeEventListener('abort', cancel);
        if (link) {
          link.lost = e;
          link.reportLoss();
        }
        else reject(new Refused(e.reason || `Can't reach the game server at ${url}`, e.code));
      };
    });
  }

  /** A room can disappear between welcome and the end of asynchronous setup.
   * Let the runtime finish wiring its HUD before reporting a buffered close. */
  set onClose(fn: ((code: number, reason: string) => void) | null) {
    this.closeHandler = fn;
    if (fn && this.lost) queueMicrotask(() => this.reportLoss());
  }

  get onClose() { return this.closeHandler; }

  private reportLoss() {
    const event = this.lost;
    if (!event || !this.closeHandler) return;
    this.lost = null;
    this.closeHandler(event.code, event.reason);
  }

  /** Batches from the host, in order. */
  get onBatch() {
    return this.handler;
  }

  /** Batches that came before anyone listened (the catch-up) are handed over first. */
  set onBatch(fn: ((b: HostBatch) => void) | null) {
    this.handler = fn;
    if (!fn) return;
    for (const b of this.waiting.splice(0)) fn(b);
  }

  send(cmd: ClientCommand) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(encode(cmd));
  }

  /** Leaving on purpose: not a lost connection. */
  close() {
    this.ws.onclose = this.ws.onmessage = null;
    this.lost = null;
    this.waiting.length = 0;
    this.onClose = null;
    this.handler = null;
    this.ws.close();
  }

  private first = true;
  private deliver(w: WireBatch) {
    let events = w.events;
    if (this.first && w.content) {
      try { events = initialEvents(w); }
      catch {
        this.ws.onmessage = null;
        this.ws.close(4002, 'Incomplete room content');
        return;
      }
    }
    this.first = false;
    const b: TimedBatch = { events, frame: w.f === undefined ? null : this.frames.read(w.f), time: w.time };
    if (this.handler) this.handler(b);
    else this.waiting.push(b);
  }
}
