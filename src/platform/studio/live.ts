import { FilePlus, Gamepad2, History, Pencil, Plug, Radio, RefreshCw, Trash2 } from 'lucide';
import { Playtest } from './playtest';
import { connectionSetup, type StartingPoint } from './connect';
import { AssistantPanel } from './assistant';
import { sceneSave } from './scene-save';
import { reconcile } from './reconcile';
import { reviewMerge } from './review-merge';
import { EditorPeers } from './editor-peers';
import { openHistory } from './history';
import type { VersionList } from './history-model';
import './history.css';
import { icon, tool, type Entry } from './source';
import type { SourcesView } from './code-editor';
import { h } from '../ui/dom';
import { projectFiles, starter, valid, type Project } from './project';

interface Status {
  origin?: import('../remix').RemixCredit;
  previewId: string;
  studio: string;
  owner: boolean;
  ai: boolean;
  canRestore: boolean;
  canPublish: boolean;
  collaborators: number;
  game: string;
  revision: string;
  state: string;
  ready: boolean;
  version: string | null;
  published: string | null;
  play: string | null;
  problems: string[];
  issues?: { message: string }[];
  files: { path: string; bytes: number }[];
  buildMs?: number;
  error?: string;
}
interface Connection {
  id: number;
  name: string;
  expires: number;
}
type UploadTerms = { version: number; url: string };
class LiveError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly terms?: UploadTerms,
  ) {
    super(message);
  }
}
interface Projects {
  projects: Status[];
  hosted: { game: string }[];
}
type FileContents = { content: string; unavailable: string; newline: string };
type SceneCopy = { project: Project; revision: string; mapEditable?: boolean };
export interface LiveScene extends SceneCopy {
  ask(message: string, object: string, instance?: string): void;
  read(): Promise<SceneCopy>;
  commit(project: Project, revision: string, baseline: string, mapEditable?: boolean): Promise<{ revision: string; issue?: string }>;
  latest(): string | undefined;
  follow(receive: () => void): () => void;
}
const hint = (text: string) => h('p.studio-hint', {}, text);
const button = (name: string, onclick: () => void, cls = '') =>
  h<'button'>('button.studio-button' + cls, { type: 'button', onclick }, name);
const options = (values: string[], key: string) => values.map((v) => h('option', { value: v, selected: v === key }, v));

/** The website and MCP both edit the same remote copy. No credentials or remote source in localStorage. */
export class LivePanel {
  private sidebar = h('aside.studio-sidebar.live-side');
  private editor = h('main.studio-center.live-editor');
  private tools = h('aside.studio-tools.live-tools');
  private actions = h('div.studio-section');
  private files = h('div.live-files');
  private middle = h('div.live-work');
  private unavailable = '';
  private changed = false;
  private note = h('div.live-note', { role: 'status' });
  private notice = h('div.live-sync', { role: 'status' });
  private incoming?: FileContents;
  private newline = '\n';
  private pending?: { feed: EventSource; state: string };
  private syncing = false;
  private project?: Status;
  private playtest?: Playtest;
  private tests = new Map<string, import('./tests/lab').TestDraft>();
  private assistant?: AssistantPanel;
  private path = '';
  private filesView?: SourcesView;
  private get source() {
    if (!this.filesView) throw Error('Open a Live project before editing files.');
    return this.filesView;
  }
  private saved = '';
  private busy = false;
  private abort = new AbortController();
  private endpoint: string;
  private server: string;
  private list = h('div.studio-section');
  private feed?: EventSource;
  private peers?: EditorPeers;
  private sceneChanged?: () => void;
  private apps = h('div.live-apps');
  private setup?: ReturnType<typeof connectionSetup>;
  private choices: Status[] = [];
  private grants: number | null | undefined;
  get activePreview() { return this.project?.previewId ?? this.setup?.selected(); }
  get connecting() { return !!this.setup?.root.isConnected; }
  private remixPanel?: HTMLDialogElement;

  constructor(
    private root: HTMLElement,
    server: string | undefined,
    private local: Project,
    private onOpen: (name: string, position: HTMLElement) => void,
    private collapse: () => void,
    private openScene: (session: LiveScene) => void,
    private avatar: () => string,
    target?: string,
    signIn?: () => void,
    private revealTools: () => void = () => {},
    playLocal: boolean | 'postbird' = false,
    start: StartingPoint = {},
    private hasLocal = true,
  ) {
    this.server = server ?? '';
    this.endpoint = this.server + '/uploads/editor';
    root.replaceChildren(this.sidebar, this.editor, this.tools);
    this.sidebar.append(h('div.studio-panel-head', {}, h('h2', {}, 'Remote projects')), this.list, this.files);
    this.editor.append(this.middle, this.note, this.notice);
    this.tools.append(h('div.studio-panel-head', {}, icon(Plug), h('h2', {}, 'Live tools')), this.actions);
    if (!server) {
      this.middle.append(h('div.live-welcome', {}, icon(Plug, 24), h('h2', {}, 'Local workspace'),
        hint('Use Local to build and download projects. Open Studio on a site with a game server to connect an assistant and host multiplayer previews.'),
        h('a.studio-button', { href: '/Blockyard-Creator-Kit.zip', download: 'Blockyard-Creator-Kit.zip' }, 'Download creator kit')));
      this.note.textContent = 'Connect to a game server to edit online.';
      return;
    }
    const access = this.connection(server);
    const refresh = () => this.run('Checking projects…', () => load(true));
    const setup = () => {
      if (this.middle.querySelector('.live-setup')) return;
      this.address('connect');
      this.onOpen('Connect MCP', h('span'));
      this.setup ??= connectionSetup({
        ...start, server, refresh, signIn, copy: value => this.copy(value, false),
        open: (game, preview) => this.run('Opening…', async () => {
          await this.open(game, undefined, 'server.ts', preview);
          this.collapse();
        }),
        explorer: () => {
          const dialog = this.root.closest('dialog')!;
          dialog.classList.remove('show-right', 'hide-left');
          if (matchMedia('(max-width: 1000px)').matches) dialog.classList.add('show-left');
          this.list.querySelector('button')?.focus();
        },
      });
      this.setup.list(this.choices);
      if (this.grants !== undefined) this.setup.grants(this.grants);
      this.middle.replaceChildren(this.setup.root);
      this.actions.replaceChildren(
        h('h2', {}, 'Automatic hosting'),
        hint(
          'Blockyard builds and tests each save. Anyone with the play link can try the last working build even after your editor closes.',
        ),
        hint('Your Studio link opens the source for you and your collaborators. You choose when to publish.'),
      );
    };
    const unavailable = (message: string) => {
      this.middle.replaceChildren(
        h(
          'div.live-welcome',
          {},
          icon(Radio, 30),
          h('h2', {}, 'Project unavailable'),
          hint(message),
          button('Try again', () => location.reload()),
        ),
      );
    };
    const load = async (refreshing: boolean) => {
      const fromLink = !refreshing && target && target !== 'connect' && target !== 'play' ? target : undefined;
      try {
        const grants = this.loadConnections().then(() => {
          if (!this.abort.signal.aborted && !access.isConnected) this.tools.append(access);
        });
        // Settle both before enabling Refresh. A late grants response must
        // never overwrite the retry state or a newer check.
        const [projects, accessCheck] = await Promise.allSettled([this.reloadList(), grants]);
        if (this.abort.signal.aborted) return;
        if (projects.status === 'rejected') throw projects.reason;
        if (accessCheck.status === 'rejected') throw accessCheck.reason;
        const data = projects.value;
        if (playLocal && !refreshing) return await this.onlineCopy(data, playLocal === 'postbird');
        if (target === 'play' && !refreshing) {
          // A sign-in can return to this page. Require a click here before
          // sending a local draft, even if the URL was supplied by someone else.
          this.middle.replaceChildren(h('div.live-welcome', {}, icon(Gamepad2, 28),
            h('h2', {}, this.local.title),
            hint('Create a Live copy on ' + new URL(server).host + '. Anyone with its link can play.'),
            button('Playtest online', () => this.run('Opening…', () => this.onlineCopy(data)), '.gold')));
          return;
        }
        if (fromLink === 'remix') {
          const params = new URL(location.href).searchParams;
          const game = params.get('from'), snapshot = params.get('snapshot');
          this.middle.replaceChildren(h('div.live-welcome', {}, hint('Select a release to start your own project.')));
          return this.remix(game && snapshot ? { game,snapshot } : undefined);
        }
        if (fromLink) {
          const match = data.projects.find((p) => p.previewId === fromLink);
          if (!match)
            return unavailable('This draft was removed or your account does not have access. Ask the owner for an editor invitation.');
          return this.open(match.game, undefined, 'server.ts', fromLink);
        }
        if (refreshing || target === 'connect' || !data.projects.length) return setup();
        return this.open(data.projects.find((p) => p.game === local.id)?.game ?? data.projects[0].game);
      } catch (err) {
        if (this.abort.signal.aborted) return;
        if (this.connecting && (!(err instanceof LiveError) || err.status >= 500)) {
          this.setup?.offline();
          this.note.textContent = 'Could not refresh Studio. Your prompt is still here. Try Refresh when you reconnect.';
          return;
        }
        if (!(err instanceof LiveError)) {
          unavailable('Could not reach the game server. Your local project stays on this device.');
          throw err;
        }
        if (err.status === 401 && signIn) {
          this.grants = null;
          this.choices = [];
          this.setup?.list([]);
          this.setup?.grants(null);
          access.remove();
          const login = () => button('Sign in to Blockyard', signIn);
          if (playLocal || target === 'play') {
            this.address('play');
            this.middle.replaceChildren(h('div.live-welcome', {}, icon(Gamepad2, 28),
              h('h2', {}, 'Playtest ' + this.local.title),
              hint('Sign in to create your Live copy. You can keep editing in Local while signed out.'), login()));
            this.list.replaceChildren(hint('Your hosted projects will appear here after you sign in.'));
          } else {
            if (fromLink) {
              unavailable('Sign in with an account that can edit this project.');
              this.middle.firstElementChild?.append(login());
            } else setup();
            this.list.replaceChildren(hint('Sign in to see your projects. You can also sign in when you connect your editor.'), login());
          }
          return;
        }
        this.list.replaceChildren(hint(err.message));
        if (err.status === 403 && err.terms) {
          if (playLocal) this.address('play');
          this.terms(err.terms, () => load(false));
          return;
        }
        unavailable(err.message);
        if (err.status !== 403) throw err;
        if (refreshing) this.note.textContent = err.message;
      }
    };
    if (target === 'connect') setup();
    this.run('Loading projects…', () => load(false));
    // Returning from the CLI or browser consent should reveal new grants and projects without polling.
    window.addEventListener(
      'focus',
      () => {
        if (!this.project && this.middle.querySelector('.live-setup')) refresh();
      },
      { signal: this.abort.signal },
    );
  }

  private terms(terms: UploadTerms, retry: () => Promise<void>) {
    const url = new URL(terms.url, this.server);
    if (!['http:', 'https:'].includes(url.protocol)) throw Error('Could not open the upload terms.');
    const accept = button('I accept the upload terms', () => this.run('Saving your choice…', async () => {
      const response = await fetch(this.server + '/uploads/terms', {
        method: 'POST', credentials: 'include', signal: this.abort.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({version: terms.version}),
      });
      if (!response.ok) {
        accept.disabled = true;
        await retry();
        throw Error('Could not accept those terms. Review the current version.');
      }
      if (!this.abort.signal.aborted) await retry();
    }), '.gold');
    this.middle.replaceChildren(h('div.live-welcome', {}, icon(Radio, 26), h('h2', {}, 'Before your first upload'),
      hint('Share only work you have the rights to use. Read the content and safety rules before uploading.'),
      h('a', { href:url.href, target:'_blank', rel:'noopener noreferrer' }, 'Read the upload terms'),
      accept, hint('You can keep working in Local without accepting.')));
  }

  private makeSource(Editor: typeof SourcesView) {
    return new Editor(
      (path) => this.pick(path),
      (value) => {
        this.changed = this.saved !== value;
        this.source.mark(this.path, this.changed);
        this.note.textContent = this.dirty && !this.incoming ? 'Unsaved changes. Press Ctrl or ⌘ S to save and reload.' : '';
      },
      () => this.save(),
    );
  }

  entries(): Entry[] {
    const files: Entry[] = (this.project?.files ?? []).map(({ path }) => ({ name: path, run: () => this.pick(path) }));
    if (this.project) files.unshift({ name: 'Open assistant', run: () => this.ask() });
    return files;
  }

  ask() {
    this.assistant?.show();
  }

  private closeAssistant() {
    this.assistant?.dispose();
    this.assistant = undefined;
  }

  private pick(path: string) {
    if (this.busy || (this.path !== path && !this.canLeave())) return false;
    this.collapse();
    if (this.playtest && this.middle.offsetWidth === 0) this.closeTest();
    if (this.incoming && this.path !== path) {
      this.run('Opening file…', () => this.open(this.project!.game, undefined, path));
      return true;
    }
    if (this.path !== path) this.run('Opening file…', () => this.read(path));
    else this.source.focus();
    return true;
  }

  private get dirty() {
    return this.changed || !!this.incoming;
  }
  canLeave() {
    return !this.dirty || confirm('Discard the unsaved changes in this remote file?');
  }
  /** Keep a reload or a return from sign-in on the current draft. A link grants no access. */
  private address(target?: string) {
    const url = new URL(location.href);
    if (url.searchParams.get('studio') === 'connect' && target !== 'connect') url.searchParams.delete('focus');
    if (url.searchParams.get('studio') === 'remix' && target !== 'remix') {
      url.searchParams.delete('from');
      url.searchParams.delete('snapshot');
    }
    if (target) url.searchParams.set('studio', target);
    else url.searchParams.delete('studio');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  dispose() {
    this.remixPanel?.close();
    this.closeAssistant();
    this.closeTest();
    this.peers?.dispose();
    this.address();
    this.feed?.close();
    this.abort.abort();
    this.filesView?.dispose();
    this.root.removeAttribute('aria-busy');
    this.root.replaceChildren();
  }

  private async request<T>(tool: string, args: object = {}, token?: 'GET' | 'POST' | 'DELETE', id?: number): Promise<T> {
    const suffix = token ? '/token' + (id === undefined ? '' : '?connection=' + id) : '';
    const res = await fetch(this.endpoint + suffix, {
      method: token ?? 'POST',
      credentials: 'include',
      // Also close explicitly when a proxy buffers the stream after the tab leaves.
      keepalive: tool === 'chat_disconnect',
      signal: tool === 'chat_disconnect' ? AbortSignal.timeout(5000) : this.abort.signal,
      headers: token === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: token === 'GET' ? undefined : JSON.stringify(token ? args : { tool, arguments: args }),
    });
    const value = (await res.json()) as T & { error?: string; problems?: string[]; files?: unknown[]; revision?: string; terms?: UploadTerms };
    // A failed build has a saved revision. A stale write never does.
    if (!res.ok && !(value.files && value.revision))
      throw new LiveError(value.error || 'The remote editor could not complete that request.', res.status, value.terms);
    return value;
  }

  private run(label: string, task: () => Promise<void>) {
    if (this.busy || this.abort.signal.aborted) return;
    this.busy = true;
    this.note.textContent = label;
    this.root.setAttribute('aria-busy', 'true');
    this.filesView?.readOnly(true);
    void task()
      .then(() => {
        if (this.note.textContent === label) this.note.textContent = '';
      })
      .catch((err: unknown) => {
        if (!this.abort.signal.aborted) this.note.textContent = err instanceof Error ? err.message : 'Could not reach the editor.';
      })
      .finally(() => {
        this.busy = false;
        this.filesView?.readOnly(!!this.unavailable);
        if (!this.abort.signal.aborted) this.root.removeAttribute('aria-busy');
        void this.sync();
      });
  }

  private async remix(target?: { game: string; snapshot: string }) {
    const { openRemixes } = await import('./remix');
    if (this.abort.signal.aborted || this.remixPanel?.open) return;
    this.remixPanel = openRemixes({
      remote: (name,args) => this.request(name,args),target,
      created: async (game) => {
        await this.reloadList();
        await this.open(game);
        this.collapse();
      },
      closed: () => {
        if (!this.abort.signal.aborted && !this.project && new URL(location.href).searchParams.get('studio') === 'remix')
          this.address();
      },
    });
  }

  /** Only reached from the creator's explicit Playtest online action. A
   * shared URL can open an existing project but cannot start an upload. */
  private async onlineCopy(data: Projects, freshStory = false) {
    if (!valid(this.local)) throw Error('Choose a valid title and game ID in Local → Game before creating a Live copy.');
    const id = this.local.id;
    const { game } = await this.request<{game:string}>('available_game_id', { game:id });
    if (this.abort.signal.aborted) return;
    const start = async (d: Status) => {
      await this.open(d.game, d);
      if (this.abort.signal.aborted) return;
      this.collapse();
      if (d.ready) this.startTest(d);
    };
    const copy = async () => {
      this.note.textContent = 'Building the Live copy…';
      // A brand-new template also exists on the server. Avoid sending a
      // second copy of the models. Edited projects always send actual files.
      const d = await this.request<Status>('create_game', freshStory
        ? { game, title: this.local.title, template: 'postbird' }
        : { game, files: projectFiles({ ...this.local, id:game }), template:this.local.testPreset });
      if (this.abort.signal.aborted) return;
      await this.reloadList();
      await start(d);
      if (d.ready) this.note.textContent = 'Live copy · ' + d.game + ' · Local edits stay separate.';
    };
    const existing = data.projects.find(d => d.game === id);
    if (existing || data.hosted.some(d => d.game === id)) {
      this.middle.replaceChildren(h('div.live-welcome', {},
        icon(Gamepad2, 28), h('h2', {}, id + ' already exists'),
        hint('Local and Live copies save separately. A new copy keeps your existing work intact.'),
        existing ? button('Open Live draft', () => this.run('Opening…', async () =>
          start(await this.request<Status>('list_files', {game:id})))) : null,
        button('Create ' + game, () => this.run('Building…', copy), '.gold')));
      return;
    }
    await copy();
  }

  private async reloadList() {
    const data = await this.request<Projects>('list_games');
    this.choices = data.projects;
    this.setup?.list(data.projects);
    const make = button(
      'Start from local draft',
      () => {
        if (!this.canLeave()) return;
        this.run('Building live preview…', async () => {
          if (!valid(this.local)) throw new Error('Choose a valid title and game ID on the Game tab first.');
          const d = await this.request<Status>('create_game', { game: this.local.id, files: projectFiles(this.local), template:this.local.testPreset });
          await this.reloadList();
          await this.open(d.game, d);
          this.collapse();
        });
      },
      '.gold',
    );
    make.disabled = data.projects.some((p) => p.game === this.local.id) || data.hosted.some((p) => p.game === this.local.id);
    const rows = data.projects.map((p) => {
      const b = button(
        p.game,
        () => {
          if (this.canLeave())
            this.run('Opening…', async () => {
              await this.open(p.game);
              this.collapse();
            });
        },
        '.live-project',
      );
      b.dataset.game = p.game;
      b.setAttribute('aria-pressed', String(p.game === this.project?.game));
      return b;
    });
    const remix = button('Remix a game', () => {
      if (this.canLeave()) this.run('Opening shared games…', () => this.remix());
    });
    this.list.replaceChildren(...rows, ...(this.hasLocal ? [hint('Local draft · ' + this.local.title), make] : []), remix);
    const hosted = data.hosted.map((p) => p.game).filter((id) => !data.projects.some((p) => p.game === id));
    if (hosted.length) {
      const choose = h<'select'>('select.studio-input', { 'aria-label': 'Hosted game' }, ...options(hosted, ''));
      this.list.append(
        hint('Copy your hosted source into a private draft.'),
        choose,
        button('Open hosted game', () => {
          if (!this.canLeave()) return;
          this.run('Preparing a preview…', async () => {
            const d = await this.request<Status>('open_game', { game: choose.value });
            await this.reloadList();
            await this.open(d.game, d);
            this.collapse();
          });
        }),
      );
    }
    this.list.append(
      button('Join project', () => {
        if (!this.canLeave()) return;
        const code = prompt('Paste the one-time invitation from the project owner.');
        if (code)
          this.run('Joining…', async () => {
            const d = await this.request<Status>('join_project', { code: code.trim() });
            await this.reloadList();
            await this.open(d.game, d);
          });
      }),
      button('Refresh projects', () =>
        this.run('Checking projects…', async () => {
          await this.reloadList();
        }),
      ),
    );
    return data;
  }

  private async open(game: string, known?: Status, path = 'server.ts', expected?: string) {
    // Loading the project list and granting access do not require a code editor.
    const [d, { SourcesView }] = await Promise.all([
      known ?? this.request<Status>('list_files', { game }),
      import('./code-editor'),
    ]);
    if (this.abort.signal.aborted) return;
    if (expected && expected !== d.previewId) throw Error('This project was replaced. Open the new Studio link.');
    const previous = this.project;
    if (previous?.previewId !== d.previewId) {
      this.closeAssistant();
      this.closeTest();
      this.peers?.dispose();
      this.peers = undefined;
      this.filesView?.dispose();
      this.filesView = this.makeSource(SourcesView);
      this.source.readOnly(true);
      this.path = '';
      this.saved = '';
      this.changed = false;
    }
    this.project = d;
    this.setup = undefined;
    this.address(d.previewId);
    for (const b of this.list.querySelectorAll<HTMLElement>('.live-project'))
      b.setAttribute('aria-pressed', String(b.dataset.game === game));
    // Source changes and playable builds have independent streams. Never overwrite active typing.
    if (previous?.previewId !== d.previewId || this.feed?.readyState === EventSource.CLOSED || !this.feed) {
      this.feed?.close();
      this.peers?.dispose();
      const changes = (this.feed = new EventSource(this.endpoint + '/changes?presence=1&game=' + d.game, { withCredentials: true }));
      this.peers = new EditorPeers(this.source, this.endpoint, (cursor) => {
        if (this.busy || cursor.revision !== this.project?.revision) return;
        if (cursor.path !== this.path && !this.canLeave()) return;
        this.collapse();
        if (this.playtest && this.middle.offsetWidth === 0) this.closeTest();
        if (cursor.path === this.path) this.source.goTo(cursor);
        else this.run('Opening file…', async () => {
          await this.read(cursor.path);
          if (!this.abort.signal.aborted) this.source.goTo(cursor);
        });
      }, changes);
      changes.onmessage = ({ data }) => {
        if (this.feed !== changes || data === this.project?.state) return;
        if (data === 'stopped') {
          changes.close();
          this.closeAssistant();
          this.closeTest();
          this.peers?.dispose();
          this.peers = undefined;
          this.note.textContent = 'Preview stopped. Refresh projects.';
          return;
        }
        this.pending = { feed: changes, state: data };
        void this.sync();
      };
    }
    await this.read(d.files.some((f) => f.path === path) ? path : (d.files[0]?.path ?? ''));
  }

  private async contents(d: Status, path: string): Promise<FileContents> {
    const file = d.files.find((f) => f.path === path);
    let content = '';
    let unavailable = '';
    if (!file) unavailable = 'Add a source file to start editing.';
    else if (file.bytes > 2 * 1024 * 1024) unavailable = 'Use the MCP tools to read files over 2 MB.';
    else {
      let offset: number | null = 0;
      do {
        try {
          const result: { content: string; revision: string; next: number | null } = await this.request('read_file', {
            game: d.game,
            path,
            limit: 262144,
            offset,
          });
          if (result.revision !== d.revision) throw new Error('The project changed. Refresh this file.');
          content += result.content;
          offset = result.next;
        } catch (err) {
          unavailable = err instanceof Error ? err.message : 'Could not open this file.';
          break;
        }
      } while (offset !== null);
    }
    const newline = content.includes('\r\n') ? '\r\n' : '\n';
    return { content: unavailable ? '' : content.replace(/\r\n?/g, '\n'), newline, unavailable };
  }

  private async read(path: string) {
    const result = await this.contents(this.project!, path);
    if (this.abort.signal.aborted) return;
    this.clearNotice();
    this.source.mark(this.path, false);
    this.saved = result.content;
    this.newline = result.newline;
    this.unavailable = result.unavailable;
    this.changed = false;
    this.path = path;
    this.render();
  }

  /** Coalesce revision events while an edit is saving. Fetch in the background and reconcile
   * with the text present when the request finishes, including any keystrokes in flight. */
  private async sync() {
    const event = this.pending, original = this.project, path = this.path;
    if (!event || this.syncing || this.busy || this.abort.signal.aborted) return;
    this.pending = undefined;
    if (!original || event.feed !== this.feed || original.state === event.state || event.feed.readyState === EventSource.CLOSED) return;
    this.syncing = true;
    const stale = () => {
      if (this.abort.signal.aborted || event.feed !== this.feed || event.feed.readyState === EventSource.CLOSED) return true;
      if (this.busy || original !== this.project || path !== this.path) this.pending ??= event;
      return !!this.pending;
    };
    try {
      const d = await this.request<Status>('list_files', { game: original.game });
      if (stale() || d.state === original.state) return;
      if (original.previewId !== d.previewId) throw Error('This project was replaced. Open the new Studio link.');
      const missing = !d.files.some((f) => f.path === path);
      const remote = missing ? { unavailable: 'This file was removed remotely.', content: '', newline: '\n' } :
        await this.contents(d, path);
      if (stale()) return;
      if (missing && !this.dirty) {
        this.run('Receiving changes…', () => this.open(d.game, d, path));
        return;
      }
      this.project = d;
      const mine = this.source.value;
      const merged = !remote.unavailable && this.dirty ? reconcile(this.saved, mine, remote.content) : undefined;
      if (this.dirty && (remote.unavailable || merged?.conflicts.length)) {
        this.incoming = remote;
        this.render();
        if (remote.unavailable) {
          this.notice.replaceChildren(h('span', {}, remote.unavailable + ' Your edits are still here.'),
            button(missing ? 'Recreate file' : 'Save as…', () => this.recover(missing)),
            button('Use remote', () => {
              if (this.canLeave()) this.run('Receiving changes…', () => this.open(d.game, undefined, path));
            }));
        } else {
          this.notice.replaceChildren(h('span', {}, 'Someone else edited the same lines in ' + path + '.'),
            button('Review changes', () => this.review(), '.gold'));
        }
        return;
      }
      this.apply(remote, merged?.text() ?? remote.content);
    } catch (error) {
      if (stale()) return;
      this.notice.replaceChildren(h('span', {}, error instanceof Error ? error.message : 'Could not check for changes.'),
        button('Retry', () => { this.pending = event; void this.sync(); }));
    } finally {
      this.syncing = false;
      if (this.pending) void this.sync();
    }
  }

  private clearNotice() {
    this.incoming = undefined;
    this.notice.replaceChildren();
  }

  private apply(remote: FileContents, text: string, review = false) {
    const combined = text !== remote.content && this.saved !== remote.content;
    this.clearNotice();
    if (this.saved !== remote.content || this.source.value !== text) this.source.receive(remote.content, text, review);
    this.saved = remote.content;
    this.unavailable = remote.unavailable;
    this.newline = remote.newline;
    this.changed = text !== this.saved;
    this.source.mark(this.path, this.changed);
    this.source.readOnly(!!this.unavailable);
    this.render();
    if (this.changed) {
      const message = combined ? 'Merged with remote changes. Review and save your edits.' : 'Your edits are still unsaved.';
      this.note.textContent = [message, this.note.textContent].filter(Boolean).join('\n');
    }
  }

  private review() {
    const remote = this.incoming, d = this.project;
    if (this.busy || !remote || !d) return;
    if (remote.unavailable) return this.recover(!d.files.some((f) => f.path === this.path));
    const mine = this.source.value, merge = reconcile(this.saved, mine, remote.content);
    if (!merge.conflicts.length) return this.apply(remote, merge.text(), true);
    reviewMerge(this.root, {
      path: this.path, revision: d.revision, merge,
      current: () => this.incoming === remote && this.project === d && !this.pending && !this.syncing && !this.busy && this.source.value === mine,
      accept: (text) => { this.apply(remote, text, true); this.source.focus(); },
    });
  }

  private recover(missing: boolean) {
    const path = missing ? this.path : prompt('Save your changes as a new file', this.path)?.trim();
    if (!path) return;
    this.mutate('write_file', { path, content: this.source.value.replaceAll('\n', this.newline), createOnly: true }, path);
  }

  private startTest(d: Status) {
    if (this.playtest) return;
    this.playtest = new Playtest(d, this.endpoint, this.avatar(), (name, args) => this.request(name, args), () => this.closeTest(),
      (revision,savedTest,step,message) => this.assistant?.show({message,context:{revision,selection:{kind:'test',savedTest,step}}}),this.tests);
    this.middle.after(this.playtest.root);
    this.editor.querySelector('[aria-label="Playtest"]')?.setAttribute('aria-pressed', 'true');
  }

  private closeTest() {
    this.playtest?.dispose();
    this.playtest = undefined;
    this.editor.querySelector('[aria-label="Playtest"]')?.setAttribute('aria-pressed', 'false');
  }

  private render() {
    const d = this.project!;
    this.sceneChanged?.();
    const src = this.source;
    const paths = d.files.map((f) => f.path);
    if (this.incoming && !paths.includes(this.path)) paths.push(this.path);
    src.list(paths);
    this.onOpen(d.game, src.position);
    const add = tool(FilePlus, 'New file', () => {
      if (!this.canLeave()) return;
      const path = prompt('File path in this game', 'helpers.ts')?.trim();
      if (path) this.mutate('write_file', { path, content: '', createOnly: true, preview: false }, path);
    });
    const rename = tool(Pencil, 'Rename', () => {
      if (!this.path || !this.canLeave()) return;
      const to = prompt('New path', this.path)?.trim();
      if (to && to !== this.path) this.mutate('move_file', { path: this.path, to }, to);
    });
    const del = tool(Trash2, 'Delete file', () => {
      if (this.path && confirm('Delete ' + this.path + ' and any edits to it from this remote draft?'))
        this.mutate('delete_file', { path: this.path });
    });
    const save = button('Save & reload', () => this.save(), '.gold');
    save.disabled = !!this.unavailable || !this.path;
    const refresh = tool(RefreshCw, 'Refresh file', () => {
      if (this.canLeave()) this.run('Checking remote files…', () => this.open(d.game, undefined, this.path));
    });
    const link = d.play
      ? h('a.studio-button.live-link', { href: d.play, target: '_blank', rel: 'noopener noreferrer' }, 'Open preview ↗')
      : null;
    const publish = button('Publish…', () => {
      if (this.dirty) {
        this.note.textContent = 'Save your changes first.';
        return;
      }
      if (
        confirm(
          'Publish the tested version of ' +
            d.game +
            '? ' +
            (d.published ? 'New rooms will run this version.' : 'It will be playable by link.'),
        )
      )
        this.mutate('publish_game', {});
    });
    publish.disabled = !d.ready || !d.canPublish;
    publish.hidden = !d.owner;
    const remove = button('Delete draft', () => {
      if (!confirm('Permanently remove the remote draft ' + d.game + ' and stop its preview? This keeps any published game.')) return;
      this.run('Removing draft…', async () => {
        await this.request('delete_draft', { game: d.game, revision: d.revision });
        this.feed?.close();
        this.closeAssistant();
        this.closeTest();
        this.peers?.dispose();
        this.peers = undefined;
        this.clearNotice();
        this.project = undefined;
        this.address();
        this.source.dispose();
        this.filesView = undefined;
        this.path = this.saved = '';
        this.changed = false;
        this.files.replaceChildren();
        this.actions.replaceChildren();
        this.onOpen('Live projects', h('span'));
        this.editor.querySelector('.live-controls')?.remove();
        this.middle.replaceChildren(h('div.live-welcome', {}, hint('Draft removed. Choose another project.')));
        this.note.textContent = '';
        await this.reloadList();
      });
    });
    const badge = h(
      'span.live-badge' + (d.ready ? '.good' : ''),
      {},
      d.ready ? 'Live · ' + d.version?.slice(0, 7) : d.problems.length ? 'Build failed' : 'Staged',
    );
    this.note.textContent = [
      d.error,
      ...d.problems.slice(0, 3),
      ...(d.issues ?? []).slice(0, 1).map((i) => i.message),
      d.buildMs !== undefined ? 'Build took ' + d.buildMs + ' ms.' : '',
    ]
      .filter(Boolean)
      .join('\n');
    const bar = h('div.studio-panel-head', {}, h('h2', {}, 'Files'), add, rename, del);
    rename.disabled = del.disabled = !this.path;
    this.files.replaceChildren(bar, src.tree);
    if (this.middle.firstElementChild !== src.tabs) this.middle.replaceChildren(src.tabs, src.body);
    src.show(d.game, this.path, this.dirty ? src.value : this.saved);
    src.actions.replaceChildren(refresh);
    if (this.peers) {
      src.actions.prepend(this.peers.badges);
      this.peers.update(this.incoming || this.unavailable ? '' : this.path, d.revision);
    }
    if (this.unavailable) this.note.textContent = this.unavailable;
    const scene = button('Scene', () => {
      if (this.dirty) {
        this.note.textContent = 'Save your current file before editing the scene.';
        return;
      }
      this.run('Opening scene…', async () => {
        const read = async (): Promise<SceneCopy> => {
          const data = await this.request<{
            revision: string;
            editable: boolean;
            objects: Project['scene'];
            prefabs: Project['prefabs'];
            hands: Project['hands'];
            reward: Project['reward'];
            logic: Project['logic'];
            packs: Project['packs'];
            courseEditable?: boolean;
            terrainEditable?:boolean;
            title?:string;
            settings: Pick<Project, 'template' | 'testPreset' | 'theme' | 'count' | 'islands' | 'rewardArt' | 'courseVersion' | 'course' | 'landscape' | 'uniform' | 'outfitName' | 'alternatives'>;
          }>('read_scene', { game: d.game, includePacks: true,includeTerrain:true,includePrefabs:true });
          if (!data.editable) throw Error('This project contains a custom server.ts. Use the source editor to preserve your changes.');
          return { revision: data.revision, mapEditable: data.terrainEditable??data.courseEditable, project: {
            ...starter(data.settings.template), courseVersion:undefined, rewardArt:undefined, ...data.settings, id: d.game, title: data.title??d.game, scene: data.objects, packs: data.packs, hands: data.hands, logic: data.logic,prefabs:data.prefabs, reward:data.reward,
          } };
        };
        const initial = await read();
        this.openScene({
          ...initial, read,
          ask: (message, object, instance) => {
            const revision = this.project?.revision;
            if (revision && this.project?.previewId === d.previewId)
              this.assistant?.show({ message, context: { revision, selection: { kind:'scene', object, instance } } });
          },
          latest: () => this.project?.revision,
          follow: (receive) => {
            this.sceneChanged = receive;
            return () => { if (this.sceneChanged === receive) this.sceneChanged = undefined; };
          },
          commit: async (project, revision, baseline, mapEditable) => {
            const { tool, args } = sceneSave(baseline, project, mapEditable);
            const result = await this.request<Status>(tool, { game:d.game, revision, ...args });
            await this.open(d.game, result, this.path);
            return { revision: result.revision, issue: result.error ? result.problems[0] ?? result.error : undefined };
          },
        });
      });
    });
    scene.hidden = !d.files.some((f) => f.path === 'blockyard.studio.json');
    const history = d.owner ? tool(History, 'Version history', () => this.history()) : null;
    this.playtest?.update(d);
    const playtest = tool(Gamepad2, 'Playtest', () => {
      if (this.playtest) return this.closeTest();
      this.startTest(d);
    }, 'Playtest');
    playtest.setAttribute('aria-pressed', String(!!this.playtest));
    this.assistant ??= new AssistantPanel(this.tools, {
      endpoint:this.endpoint, game:d.game, reveal:this.revealTools, hide:this.collapse,
      submit:(tool,args)=>this.request(tool,args),
      revision:()=>this.dirty || this.pending || this.syncing ? undefined : this.project?.revision,
      selection:()=>this.unavailable ? undefined : this.source.selection(),
      review:d.owner ? before=>this.history(before) : undefined,
    });
    const controls = h('div.live-controls', {}, badge, history, scene, playtest, link, this.assistant.button, save);
    if (this.editor.firstElementChild === this.middle) this.editor.prepend(controls);
    else this.editor.firstElementChild!.replaceWith(controls);
    this.actions.replaceChildren(
      h('h2', {}, d.game),
      hint('Anyone with the preview link can play as a guest. Publishing updates new rooms.'),
      h(
        'div.studio-row.wrap',
        {},
        d.play ? button('Copy play link', () => void this.copy(d.play!)) : null,
        button('Copy Studio link', () => void this.copy(d.studio)),
      ),
      h(
        'div.studio-row.wrap',
        {},
        button('Download source', () =>
          this.run('Downloading…', async () => {
            if (this.dirty) throw new Error('Save your edits before downloading.');
            const res = await fetch(this.endpoint + '/export?game=' + d.game + '&revision=' + d.revision, {
              credentials: 'include',
              signal: this.abort.signal,
            });
            if (!res.ok) throw new Error('Refresh this file before downloading.');
            const url = URL.createObjectURL(await res.blob());
            h<'a'>('a', { href: url, download: d.game + '.zip' }).click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }),
        ),
        publish,
      ),
      ...(d.origin ? [hint('Remixed from ' + d.origin.title + ' by ' + d.origin.creator + ' · ' + d.origin.version)] : []),
      ...(d.owner && d.published ? [button('Remix settings', () => {
        void import('./remix').then(({ remixSettings }) => {
          if (this.root.isConnected && !this.abort.signal.aborted)
            remixSettings(this.server,d.game);
        });
      }),button('Game analytics', () => {
        void import('../ui/analytics').then(({ openAnalytics }) => {
          if (this.root.isConnected && !this.abort.signal.aborted)
            return openAnalytics(this.root, () => this.request('game_analytics', { game: d.game }));
        });
      })] : []),
      remove,
    );
    remove.classList.add('live-delete');
    remove.hidden = !d.owner;
    if (this.peers) this.actions.append(this.peers.panel);
    if (!d.owner) {
      this.actions.append(hint('Shared project · You can edit files and test this game. Only the owner can publish or delete it.'));
      return;
    }
    const args = { game: d.game, revision: d.revision };
    const invite = button('Invite editor', () =>
      this.run('Creating invitation…', async () => {
        const result = await this.request<{ code: string }>('invite_editor', { ...args, revoke: false });
        prompt('Share only with someone you trust to read and change all source. Single use, expires in 15 minutes.', result.code);
      }),
    );
    const revoke = button('Revoke all', () => {
      if (this.dirty) {
        this.note.textContent = 'Save your changes first.';
        return;
      }
      if (confirm('Remove all collaborators and cancel any open invitation?'))
        this.run('Revoking…', async () => {
          await this.request('invite_editor', { ...args, revoke: true });
          this.feed?.close();
          await this.open(d.game, undefined, this.path);
        });
    });
    const checkpoint = button('Checkpoint', () =>
      this.run('Saving checkpoint…', async () => {
        if (this.dirty) throw Error('Save your changes first.');
        if (d.canRestore && !confirm('Replace your previous checkpoint?')) return;
        await this.request('checkpoint', args);
        await this.open(d.game, undefined, this.path);
      }),
    );
    const restore = button('Restore', () => {
      if (this.dirty) {
        this.note.textContent = 'Save your changes first.';
        return;
      }
      if (confirm('Replace every file with the last checkpoint and rebuild?')) this.mutate('restore_checkpoint', {});
    });
    restore.disabled = !d.canRestore;
    const row = (...buttons: HTMLElement[]) => h('div.studio-row.wrap', {}, ...buttons);
    this.actions.append(h('h2', {}, 'Shared creation · ' + d.collaborators), row(invite, revoke), row(checkpoint, restore));
    if (!d.ai) return;
    const idea = h<'textarea'>('textarea.studio-input', {
      'aria-label': 'Agent instructions',
      placeholder: 'Describe a game change…',
      rows: 4,
      maxLength: 3000,
    });
    const send = button(
      'Edit and test',
      () => {
        if (!idea.value.trim() || this.dirty) {
          this.note.textContent = 'Save pending edits and describe a change.';
          return;
        }
        this.run('Reviewing files, editing and testing…', async () => {
          const result = await this.request<{ report: string; log: string[] }>('assist', { ...args, prompt: idea.value });
          await this.open(d.game, undefined, this.path);
          this.note.textContent = [result.report, result.log.join(' · '), this.note.textContent].filter(Boolean).join('\n');
        });
      },
      '.gold',
    );
    this.actions.prepend(
      h(
        'div.studio-section',
        {},
        h('h2', {}, 'Studio AI'),
        idea,
        hint(
          'Sends your request and relevant draft files to the configured AI provider. Edits replace your last checkpoint and update the preview.',
        ),
        send,
      ),
    );
  }

  save() {
    if (this.incoming) return this.review();
    if (!this.unavailable && this.path && !this.busy)
      this.mutate('write_file', { path: this.path, content: this.source.value.replaceAll('\n', this.newline) });
  }

  private history(before?: string) {
    const d = this.project;
    if (!d?.owner) return;
    if (this.dirty) {
      this.note.textContent = 'Save your current file before opening version history.';
      return;
    }
    this.run('Loading history…', async () => {
      const data = await this.request<VersionList>('list_versions', { game: d.game });
      if (this.abort.signal.aborted) return;
      if (data.revision !== d.revision) throw Error('The draft changed. Refresh before opening history.');
      if (before === d.revision) throw Error('Your draft already matches that revision.');
      if (before && !data.versions.some(v => v.revision === before)) throw Error('That revision has left the draft history.');
      openHistory(this.root, data, {
        before,
        current: () => this.project?.revision === d.revision && !this.dirty,
        compare: (version, path) => this.request('compare_version', { game: d.game, revision: d.revision, version, path }),
        restore: (version, path) => this.mutate('restore_version', { version, path }, path ?? this.path),
      });
    });
  }

  private mutate(tool: string, args: object, path = this.path) {
    const d = this.project!;
    this.run(tool === 'publish_game' ? 'Publishing…' : 'Saving changes…', async () => {
      const result = await this.request<Status>(tool, { ...args, game: d.game, revision: d.revision });
      // Own saves acknowledge the text already in the editor. Avoid a read and keep the caret.
      if ((tool === 'write_file' && path === this.path) || tool === 'publish_game') {
        this.clearNotice();
        this.project = result;
        this.saved = this.source.value;
        this.changed = false;
        this.source.mark(this.path, false);
        this.render();
      } else await this.open(d.game, result, path);
      if (tool === 'publish_game' && !result.error) this.note.textContent = 'Published ' + d.game + ' · ' + result.published;
    });
  }

  private async loadConnections() {
    const { connections } = await this.request<{ connections: Connection[] }>('', {}, 'GET');
    if (this.abort.signal.aborted) return;
    this.grants = connections.length;
    this.setup?.grants(this.grants);
    this.apps.replaceChildren(
      ...connections.map(({ id, name, expires }) => {
        const disconnect = button('Disconnect', () => {
          if (!confirm(`Disconnect ${name} from your drafts?`)) return;
          this.run('Disconnecting…', async () => {
            await this.request('', {}, 'DELETE', id);
            await this.loadConnections();
            this.note.textContent = name + ' disconnected.';
          });
        });
        return h(
          'div.studio-row',
          {},
          h(
            'div',
            {},
            h('span', {}, name),
            hint('Expires ' + new Date(expires).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })),
          ),
          disconnect,
        );
      }),
    );
  }

  private connection(server: string) {
    const endpoint = new URL(server).origin + '/mcp';
    const url = h<'input'>('input.studio-input', {
      readOnly: true,
      value: endpoint,
      'aria-label': 'MCP server URL',
      onclick: () => url.select(),
    });
    const release = h<'input'>('input', { type: 'checkbox' });
    const output = h('div.live-key');
    const panel = h<'details'>(
      'details.studio-section',
      {},
      h('summary', {}, 'Manual editor token'),
      hint('Use Streamable HTTP with a Bearer token. It can read and change all your drafts and copy games you own.'),
      url,
      button('Copy server URL', () => void this.copy(endpoint)),
      h('label.studio-row', {}, release, 'Also allow publishing'),
      button('Create editor token', () => {
        if (release.checked && !confirm('Let this token publish new versions of games you own?')) return;
        this.run('Creating token…', async () => {
          const { token } = await this.request<{ token: string }>('', { publish: release.checked }, 'POST');
          if (this.abort.signal.aborted) return;
          const key = h<'input'>('input.studio-input', {
            type: 'password',
            readOnly: true,
            value: token,
            autocomplete: 'off',
            'aria-label': 'Editor token',
            onclick: () => key.select(),
          });
          output.replaceChildren(
            hint('Copy this token now. Keep it out of prompts and game code.'),
            key,
            button('Copy token', () => void this.copy(token)),
          );
        });
      }),
      output,
    );
    const revoke = button('Disconnect all editors', () => {
      if (!confirm('Disconnect all MCP apps and revoke every editor token for this account?')) return;
      this.run('Revoking…', async () => {
        const { revoked } = await this.request<{ revoked: number }>('', {}, 'DELETE');
        output.replaceChildren();
        this.apps.replaceChildren();
        this.grants = 0;
        this.setup?.grants(0);
        this.note.textContent = 'Disconnected ' + revoked + ' editor connection' + (revoked === 1 ? '' : 's') + '.';
      });
    });
    return h('div.studio-section', {}, h('h2', {}, 'Editor access'), this.apps, panel, revoke);
  }

  private async copy(value: string, confirm = true) {
    try {
      await navigator.clipboard.writeText(value);
      if (confirm) this.note.textContent = 'Copied.';
      return true;
    } catch {
      this.note.textContent = 'Select the value and copy it manually.';
      return false;
    }
  }
}
