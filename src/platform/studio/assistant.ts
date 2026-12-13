import {
  ArrowUp,
  CircleCheck,
  Copy,
  FileCode2,
  FlaskConical,
  FileDiff,
  History,
  MessageSquare,
  Paperclip,
  Plug,
  PlugZap,
  Square,
  Trash2,
  X,
  Box,
} from 'lucide';
import { chatInstructions, type ChatProposal, type ChatSelection, type StudioChatEvent, type ProposalReview } from '../studio-chat';
import { h } from '../ui/dom';
import { icon, tool } from './source';
import './assistant.css';

interface Options {
  game: string;
  endpoint: string;
  submit<T = { accepted: boolean }>(tool: string, args: object): Promise<T>;
  revision(): string | undefined;
  selection(): ChatSelection | undefined;
  reveal(): void;
  hide(): void;
  review?: (before: string) => void;
}
type Attached = { revision: string; selection: ChatSelection };
type Turn = { id: string; revision: string; progress: HTMLElement; delivered: boolean };
type Pending = { row: HTMLElement; dialog?: HTMLDialogElement; busy?: boolean };

const label = (s: ChatSelection) =>
  s.kind==='test'?(s.step?'Test · step '+s.step:'Test · spawn'):s.kind === 'scene' ? s.object : s.path + ' · ' + (s.from === s.to ? 'L' + s.from : `L${s.from}–${s.to}`);
const messageId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** The drawer and transcript outlive code refreshes, but stay in this tab
 * and this draft. The MCP client is in control of when it listens. */
export class AssistantPanel {
  readonly button = tool(MessageSquare, 'Assistant', () => (this.panel.offsetWidth ? this.hide() : this.show()), 'Assistant');
  private panel = h('section.studio-assistant', { 'aria-label': 'Studio assistant', hidden: true });
  private state = h('span.chat-status', { role: 'status' }, 'Offline');
  private thread = h('div.chat-thread', { role: 'log', 'aria-label': 'Conversation' });
  private notice = h('div.chat-notice', { role: 'status' });
  private starter = h('div.chat-start');
  private suggestions = h('div.chat-start.chat-suggest', { hidden: true });
  private context = h('div.chat-context');
  private input = h<'textarea'>('textarea.chat-input', {
    rows: 3,
    maxLength: 3000,
    placeholder: 'Ask about your game…',
    'aria-label': 'Message your assistant',
  });
  private submit = tool(ArrowUp, 'Send request', () => void this.send());
  private propose = tool(
    FileDiff,
    'Request a proposal',
    () => {
      const enabled = this.propose.getAttribute('aria-pressed') !== 'true';
      this.propose.setAttribute('aria-pressed', String(enabled));
      this.notice.textContent = enabled ? 'Asks your client to propose changes first. Its editor permissions stay the same.' : '';
      this.input.focus();
    },
    'Propose',
  );
  private attach = tool(Paperclip, 'Attach file selection', () => this.pick());
  private stop = tool(Square, 'Cancel request', () => void this.cancel());
  private link = tool(Copy, 'Copy pairing prompt', () => this.copyPairing(), 'Copy pairing prompt');
  private disconnectButton = tool(PlugZap, 'Disconnect chat', () => this.disconnect());
  private retry = tool(Copy, 'Copy pairing prompt again', () => this.copyPairing());
  private fallback = h<'textarea'>('textarea.chat-copy', { readonly: true, rows: 3, 'aria-label': 'Pairing prompt', hidden: true });
  private source?: EventSource;
  private session = '';
  private closing = false;
  private waiting = false;
  private linked = false;
  private turn?: Turn;
  private pending?: Pending;
  private attached?: Attached;
  private timer?: number;
  private readonly idle = 'Client idle. Ask it to listen again, or copy the pairing prompt above.';

  constructor(
    private tools: HTMLElement,
    private options: Options,
  ) {
    const url = new URL(location.href);
    url.searchParams.set('studio', 'connect');
    const help = h('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer' }, 'Set up Blockyard MCP');
    this.starter.append(
      icon(Plug, 24),
      h('h3', {}, 'Bring your own assistant'),
      h(
        'p',
        {},
        'Paste the pairing prompt into Codex or Claude Code with Blockyard MCP connected. Keep that client open to answer requests here.',
      ),
      this.link,
      help,
    );
    this.suggestions.append(
      icon(PlugZap, 22),
      h('h3', {}, 'What should we change?'),
      h('p', {}, 'Your client can edit the hosted draft. Attach selected lines or choose an object in Scene.'),
    );
    for (const [title, message] of [
      ['Review the level', 'Walk through the level and suggest three ways to make the first minute more fun.'],
      ['Test with two players', 'Playtest with two players and report any errors or issues you find.'],
      ['Design a landmark', 'Suggest a distinctive new landmark that fits the style of this world.'],
    ]) {
      const suggestion = h<'button'>('button.chat-suggestion', { type: 'button' }, title);
      suggestion.onclick = () => {
        if (this.input.value.trim()) this.input.value += '\n';
        this.input.value = (this.input.value + message).slice(0, this.input.maxLength);
        this.input.focus();
        this.controls();
      };
      this.suggestions.append(suggestion);
    }
    const head = h(
      'div.chat-head',
      {},
      icon(MessageSquare, 15),
      h('strong', {}, 'Assistant'),
      this.state,
      this.retry,
      this.disconnectButton,
      tool(Trash2, 'Clear conversation', () => this.clear()),
      tool(X, 'Hide assistant', () => this.hide()),
    );
    this.propose.setAttribute('aria-pressed', 'false');
    this.propose.title = 'Ask the assistant to send edits for review first';
    const actions = h('div.chat-actions', {}, this.attach, this.propose, h('span.chat-game', {}, options.game), this.stop, this.submit);
    this.panel.append(head, this.thread, this.fallback, this.notice, h('div.chat-composer', {}, this.context, this.input, actions));
    this.thread.append(this.starter, this.suggestions);
    this.tools.append(this.panel);
    this.input.oninput = () => this.controls();
    this.input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!this.submit.disabled) void this.send();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        this.hide();
      }
    };
    this.button.classList.add('chat-toggle');
    this.button.setAttribute('aria-pressed', 'false');
    this.link.classList.add('chat-pair');
    this.submit.classList.add('chat-send');
    this.controls();
  }

  show(draft?: { message: string; context: Attached }) {
    this.options.reveal();
    this.panel.hidden = false;
    this.tools.classList.add('chat-open');
    this.button.classList.remove('unread');
    this.button.setAttribute('aria-pressed', 'true');
    if (draft) {
      if (this.input.value.trim() && this.input.value !== draft.message && !confirm('Replace the unsent message in Assistant?')) return;
      this.input.value = draft.message;
      if(draft.context.selection.kind==='test')this.propose.setAttribute('aria-pressed','true');
      this.setContext(draft.context);
    }
    this.controls();
    this.scroll();
    if (this.session || this.input.value) this.input.focus();
    else this.link.focus();
  }

  private hide() {
    this.tools.classList.remove('chat-open');
    this.button.setAttribute('aria-pressed', 'false');
    this.panel.hidden = true;
    this.options.hide();
  }

  private controls() {
    this.link.disabled = this.closing || (!!this.source && !this.session);
    this.stop.hidden = !this.turn;
    this.stop.title = this.turn?.delivered ? 'Stop replies. Stop edits in your local client.' : 'Cancel request';
    this.stop.setAttribute('aria-label', this.turn?.delivered ? 'Stop replies' : 'Cancel request');
    this.suggestions.hidden = !this.linked || this.thread.childElementCount > 2;
    this.submit.hidden = !!this.turn;
    this.submit.disabled = !this.session || !!this.turn || !!this.pending || !this.input.value.trim();
    this.input.placeholder = this.pending ? 'Review the proposal to continue…' : 'Ask about your game…';
    this.disconnectButton.hidden = !this.source;
    this.retry.hidden = !this.session || !this.starter.hidden;
    this.state.textContent = this.closing
      ? 'Closing…'
      : this.pending
        ? 'Review'
        : this.turn?.delivered
          ? 'Working'
          : this.waiting
            ? 'Listening'
            : this.session
              ? this.linked
                ? 'Idle'
                : 'Pairing'
              : this.source
                ? 'Starting…'
                : 'Offline';
    this.state.classList.toggle('on', !!this.turn?.delivered || this.waiting);
    this.button.classList.toggle('paired', !!this.session);
  }

  private pick() {
    const revision = this.options.revision();
    const selection = this.options.selection();
    if (!revision || !selection) {
      this.notice.textContent = 'Save and select the lines you want to attach first.';
      return;
    }
    this.setContext({ selection, revision });
    this.input.focus();
  }

  private setContext(item?: Attached) {
    this.attached = item;
    this.context.replaceChildren();
    if (!item) return;
    const s = item.selection;
    this.context.append(
      icon(s.kind==='test'?FlaskConical:s.kind === 'scene' ? Box : FileCode2, 14),
      h('span', { title: label(s) }, label(s)),
      tool(X, 'Remove selection', () => this.setContext()),
    );
    this.notice.textContent = s.kind==='test'?'Studio will run this test on proposed edits.':'Only the saved location is attached.';
  }

  private scroll() {
    this.thread.scrollTop = this.thread.scrollHeight;
  }

  private copyPairing() {
    if (this.session) return void this.copy();
    if (this.source) return;
    const stream = (this.source = new EventSource(this.options.endpoint + '/chat?game=' + encodeURIComponent(this.options.game), {
      withCredentials: true,
    }));
    this.notice.textContent = 'Opening your private chat…';
    this.controls();
    stream.onerror = () => {
      if (this.source === stream) this.disconnect('Chat disconnected. Copy a new pairing prompt to reconnect.');
    };
    stream.onmessage = ({ data }) => {
      if (this.source !== stream) return;
      const event = JSON.parse(data) as StudioChatEvent;
      this.receive(event);
    };
  }

  private async copy() {
    const session = this.session;
    const text = chatInstructions(this.options.game, session);
    this.fallback.hidden = true;
    try {
      await navigator.clipboard.writeText(text);
      if (session !== this.session || this.waiting) return;
      this.notice.textContent = 'Copied. Paste into your connected client and keep it open.';
    } catch {
      if (session !== this.session || this.waiting) return;
      this.notice.textContent = 'Copy this prompt into your connected client.';
      this.fallback.value = text;
      this.fallback.hidden = false;
      this.fallback.select();
    }
  }

  private receive(event: StudioChatEvent) {
    if (event.type === 'closed') return this.disconnect('Chat ended. Pair again to continue.', true);
    if (event.type === 'open') {
      this.session = event.session;
      void this.copy();
    } else if (event.type === 'listening' || event.type === 'idle') {
      this.listening(event.type === 'listening');
    } else if (this.turn && 'request' in event && event.request === this.turn.id) {
      const turn = this.turn;
      this.listening(false);
      if (event.type === 'received') {
        turn.delivered = true;
        turn.progress.textContent = 'Request received…';
      } else if (event.type === 'reply' && event.progress) {
        turn.progress.textContent = event.message;
      } else if (event.type === 'reply' || event.type === 'proposal') {
        turn.progress.remove();
        this.turn = undefined;
        const answer = h('div.chat-answer', {}, h('strong', {}, 'Assistant'), h('p', {}, event.message));
        const before = turn.revision;
        if (event.type === 'proposal') this.proposal(event, answer);
        else if (this.options.review && event.revision !== before)
          answer.append(tool(History, 'Review changes', () => this.options.review?.(before), 'Review changes'));
        this.append(answer);
        if (this.panel.hidden || !this.panel.offsetWidth) this.button.classList.add('unread');
      }
    }
    this.controls();
  }

  private listening(waiting: boolean) {
    this.waiting = waiting;
    if (!this.linked || this.notice.textContent === this.idle) this.notice.textContent = '';
    this.linked = true;
    this.starter.hidden = true;
    this.fallback.hidden = true;
    clearTimeout(this.timer);
    if (!waiting)
      this.timer = window.setTimeout(() => {
        if (!this.turn && !this.pending && !this.waiting && this.session && !this.notice.textContent) this.notice.textContent = this.idle;
      }, 5000);
  }

  private append(item: HTMLElement) {
    this.thread.append(item);
    while (this.thread.childElementCount > 82) this.thread.children[2].remove();
    this.suggestions.hidden = true;
    this.scroll();
  }

  private async send() {
    const message = this.input.value.trim();
    const session = this.session;
    if (!session || this.turn || this.pending || !message) return;
    const revision = this.options.revision();
    if (!revision) {
      this.notice.textContent = 'Save or resolve local changes first. Your assistant sees the hosted draft.';
      return;
    }
    if (this.attached && revision !== this.attached.revision) {
      this.notice.textContent = 'This selection is from an older revision. Remove it or attach a new one.';
      return;
    }
    const selection = this.attached?.selection;
    const id = messageId();
    const progress = h('p.chat-progress', { role: 'status' }, 'Sending…');
    const propose = this.propose.getAttribute('aria-pressed') === 'true';
    const contextLabel = [propose ? 'Proposal' : '', selection ? label(selection) : ''].filter(Boolean).join(' · ');
    const row = h('div.chat-message', {}, contextLabel ? h('small', {}, contextLabel) : null, h('p', {}, message));
    this.turn = { id, revision, progress, delivered: false };
    this.append(row);
    this.append(progress);
    this.input.value = '';
    const context = this.attached;
    this.setContext();
    this.notice.textContent = '';
    this.controls();
    try {
      await this.options.submit('chat_send', {
        game: this.options.game,
        session,
        revision,
        message,
        selection,
        request: id,
        propose: propose || undefined,
      });
      if (this.turn?.id === id && !this.turn.delivered) progress.textContent = 'Waiting for your client…';
    } catch (e) {
      if (this.turn?.id !== id || this.turn.delivered) return;
      this.turn = undefined;
      progress.remove();
      if (!this.input.value && !this.attached) {
        this.input.value = message;
        row.remove();
        this.setContext(context);
      } else row.append(h('small', {}, 'Delivery unconfirmed'));
      this.notice.textContent = e instanceof Error ? e.message : 'Could not send this request.';
      this.controls();
    }
  }

  private proposal(event: ChatProposal, answer: HTMLElement) {
    const { request, revision, files } = event;
    const row = h('div.chat-proposal');
    const pending: Pending = { row };
    this.pending = pending;
    const args = { game: this.options.game, session: this.session, request, revision };
    const current = () => this.pending === pending && this.options.revision() === revision;
    const decide = async (accept: boolean) => {
      if (this.pending !== pending) throw Error('This proposal is no longer available.');
      if (accept && !current()) throw Error('Save your changes and request a new proposal.');
      const status = accept
        ? await this.options.submit<{ revision: string; ready: boolean }>('chat_apply', args)
        : await this.options.submit('chat_cancel', { game: args.game, session: args.session, request });
      if (this.pending !== pending) return;
      const applied = 'revision' in status;
      row.replaceChildren(h('span', {}, applied ? (status.ready ? 'Applied and rebuilt' : 'Saved · build needs attention') : 'Declined'));
      if (applied && this.options.review)
        row.append(tool(History, 'Review changes', () => this.options.review?.(revision), 'Review changes'));
      this.pending = undefined;
      this.notice.textContent = '';
      this.controls();
      this.scroll();
    };
    const run = async (open: boolean) => {
      if (pending.busy || this.pending !== pending) return;
      pending.busy = true;
      inspect.disabled = decline.disabled = true;
      try {
        if (!open) return await decide(false);
        if (!current()) throw Error('Save or reload your draft. If the revision changed, decline and request a new proposal.');
        const [{ openProposal }, review] = await Promise.all([
          import('./proposal'),
          this.options.submit<ProposalReview>('chat_review', args),
        ]);
        if (this.pending !== pending) return;
        if (!current() || review.revision !== revision) throw Error('The draft changed. Decline and ask for a new proposal.');
        pending.dialog = openProposal(this.panel, review, { game: args.game, current, decide, test: event.test });
      } catch (e) {
        if (this.pending === pending) this.notice.textContent = e instanceof Error ? e.message : 'Could not open the proposal.';
      } finally {
        inspect.disabled = decline.disabled = false;
        pending.busy = false;
      }
    };
    const inspect = tool(FileDiff, 'Review proposal', () => void run(true), 'Review proposal');
    const decline = tool(X, 'Decline proposal', () => void run(false), 'Decline');
    const players = event.test.distances.length;
    row.append(
      h('span', {}, files + (files === 1 ? ' file' : ' files') + ' · awaiting approval'),
      h('span.chat-test', {}, icon(CircleCheck, 14), players + '-player test · ' + event.test.ticks + ' ticks'),
      inspect,
      decline,
    );
    answer.append(row);
  }

  private async cancel() {
    const turn = this.turn;
    if (!turn) return;
    try {
      const result = await this.options.submit('chat_cancel', { session: this.session, game: this.options.game, request: turn.id });
      if (this.turn !== turn || !result.accepted) return;
      turn.progress.textContent = turn.delivered ? 'Replies stopped. Stop any work in your local client.' : 'Request withdrawn.';
      this.turn = undefined;
      this.controls();
    } catch {
      if (this.turn === turn) this.notice.textContent = 'Could not withdraw this request. Check the local client.';
    }
  }

  private disconnect(reason = 'Disconnected. Your local client keeps its normal project permissions.', ended = false) {
    const session = this.session;
    if (session && !ended) {
      this.closing = true;
      void this.options
        .submit('chat_disconnect', { game: this.options.game, session })
        .catch(() => {
          this.notice.textContent = 'Connection lost. Check the local client for any work in progress.';
        })
        .finally(() => {
          this.closing = false;
          this.controls();
        });
    }
    this.source?.close();
    this.source = undefined;
    this.session = '';
    clearTimeout(this.timer);
    this.linked = this.waiting = false;
    if (this.turn) this.turn.progress.textContent = 'Disconnected. Check your client for work in progress.';
    this.turn = undefined;
    this.pending?.dialog?.close();
    this.pending?.row.replaceChildren('Proposal expired');
    this.pending = undefined;
    this.notice.textContent = reason;
    this.fallback.value = '';
    this.fallback.hidden = true;
    this.starter.hidden = false;
    this.thread.prepend(this.starter);
    this.thread.scrollTop = 0;
    this.controls();
  }

  private clear() {
    if (
      (this.turn || this.pending) &&
      !confirm('Disconnect and clear this chat? Pending proposals will be discarded. Work already received by your client can continue.')
    )
      return;
    if (this.turn || this.pending) this.disconnect('');
    else this.notice.textContent = '';
    this.thread.replaceChildren(this.starter, this.suggestions);
    this.setContext();
    this.input.value = '';
    this.controls();
  }

  dispose() {
    this.disconnect();
    this.tools.classList.remove('chat-open');
    this.panel.remove();
    this.button.remove();
  }
}
