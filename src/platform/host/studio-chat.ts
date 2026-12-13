import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { ProposedFile, ProposalTest, StudioChatEvent, StudioMessage } from '../studio-chat';

type Next = { status: 'closed' | 'busy' | 'idle' } | ({ status: 'request' } & StudioMessage);
interface Chat {
  account: string;
  preview: string;
  valid: () => boolean;
  send: (event: StudioChatEvent) => boolean;
  end: () => void;
  queued?: StudioMessage;
  received?: Pick<StudioMessage, 'request' | 'revision' | 'selection'>;
  proposal?: { request: string; revision: string; files: ProposedFile[]; savedTest?: ProposalTest['savedTest'] };
  wake?: () => void;
  lastProgress: number;
}

/** An explicit, temporary link between one signed-in tab and a local MCP
 * client of the same editor. No transcript, log or remote model invocation.
 * Chat IDs are per connection and never sent to other project members. */
export class StudioChats {
  private chats = new Map<string, Chat>();

  attach(account: string, preview: string, res: ServerResponse, valid: () => boolean) {
    if (this.chats.size >= 128 || [...this.chats.values()].filter((c) => c.account === account).length >= 4) {
      res.writeHead(429).end();
      return;
    }
    const session = randomBytes(12).toString('hex');
    const expires = Date.now() + 3600000;
    const chat: Chat = {
      account,
      preview,
      lastProgress: 0,
      valid: () => !res.destroyed && !res.writableEnded && Date.now() < expires && valid(),
      send: (event) => {
        if (chat.valid() && res.write('data: ' + JSON.stringify(event) + '\n\n')) return true;
        chat.end();
        return false;
      },
      end: () => {
        if (!this.chats.delete(session)) return;
        clearInterval(alive);
        chat.queued = undefined;
        chat.wake?.();
        if (!res.destroyed && !res.writableEnded) res.end('data: {"type":"closed"}\n\n');
      },
    };
    const alive = setInterval(() => {
      if (!chat.valid() || !res.write(': connected\n\n')) chat.end();
    }, 20_000);
    this.chats.set(session, chat);
    res.once('close', chat.end);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    chat.send({ type: 'open', session });
  }

  close(preview?: string, account?: string) {
    for (const c of this.chats.values()) if ((!preview || c.preview === preview) && (!account || c.account === account)) c.end();
  }

  private get(account: string, preview: string, session: string) {
    const chat = this.chats.get(session);
    if (!chat || chat.account !== account || chat.preview !== preview) return;
    if (!chat.valid()) {
      chat.end();
      return;
    }
    return chat;
  }

  /** The website is the only sender. One outstanding turn per chat. */
  send(account: string, preview: string, session: string, message: StudioMessage) {
    const chat = this.get(account, preview, session);
    if (!chat || chat.queued || chat.received || chat.proposal) return false;
    chat.queued = message;
    chat.wake?.();
    return true;
  }

  disconnect(account: string, preview: string, session: string) {
    this.get(account, preview, session)?.end();
  }

  cancel(account: string, preview: string, session: string, request: string) {
    const chat = this.get(account, preview, session);
    if (!chat || (chat.queued?.request !== request && chat.received?.request !== request && chat.proposal?.request !== request))
      return false;
    chat.queued = undefined;
    chat.received = undefined;
    chat.proposal = undefined;
    return true;
  }

  /** Only the originating editor can see or apply these exact file contents.
   * The client cannot amend a proposal after it has appeared in Studio. */
  async propose(
    account: string,
    preview: string,
    session: string,
    request: string,
    revision: string,
    message: string,
    prepare: (current: () => boolean, selection?: StudioMessage['selection']) => Promise<{ files: ProposedFile[]; test: ProposalTest }>,
  ) {
    const chat = this.get(account, preview, session);
    if (!chat || chat.received?.request !== request || chat.received.revision !== revision) return;
    const turn = chat.received;
    const current = () => this.get(account, preview, session) === chat && chat.received === turn;
    const { files, test } = await prepare(current, turn.selection);
    if (!current() || !chat.send({ type: 'proposal', request, revision, message, files: files.length, test })) return;
    chat.proposal = { request, revision, files, savedTest: test.savedTest };
    chat.received = undefined;
    return { files: files.length, test };
  }

  review(account: string, preview: string, session: string, request: string) {
    const pending = this.get(account, preview, session)?.proposal;
    return pending?.request === request ? pending : undefined;
  }

  /** Single-consumer long poll. Recheck the website session and the MCP
   * grant after the wait, before consuming anything. Disconnected clients
   * must leave an undelivered request available to the next call. */
  async next(
    account: string,
    preview: string,
    session: string,
    seconds: number,
    allowed: () => boolean,
    signal: AbortSignal,
  ): Promise<Next> {
    const chat = this.get(account, preview, session);
    if (!chat || signal.aborted || !allowed()) return { status: 'closed' };
    if (chat.wake || chat.received) return { status: 'busy' };
    if (!chat.queued && seconds) {
      if (!chat.send({ type: 'listening' })) return { status: 'closed' };
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', wake);
          resolve();
        };
        const timer = setTimeout(wake, seconds * 1000);
        chat.wake = wake;
        signal.addEventListener('abort', wake, { once: true });
      });
      chat.wake = undefined;
    }
    if (this.get(account, preview, session) !== chat) return { status: 'closed' };
    if (signal.aborted || !allowed()) {
      chat.send({ type: 'idle' });
      return { status: 'closed' };
    }
    if (!chat.queued) {
      if (seconds) chat.send({ type: 'idle' });
      return { status: 'idle' };
    }
    const message = chat.queued;
    if (!chat.send({ type: 'received', request: message.request })) return { status: 'closed' };
    chat.queued = undefined;
    chat.received = { request: message.request, revision: message.revision, selection:message.selection };
    chat.lastProgress = 0;
    return { status: 'request', ...message };
  }

  reply(account: string, preview: string, session: string, request: string, message: string, revision: string, progress: boolean) {
    const chat = this.get(account, preview, session);
    if (!chat || chat.received?.request !== request) return false;
    if (progress && Date.now() - chat.lastProgress < 500) return false;
    if (!chat.send({ type: 'reply', request, message, revision, progress })) return false;
    if (progress) chat.lastProgress = Date.now();
    else chat.received = undefined;
    return true;
  }
}
