import { FilePlus, Pencil, Plug, Radio, RefreshCw, Trash2 } from 'lucide';
import { icon, SourcesView, tool, type Entry } from './source';
import { h } from '../ui/dom';
import { projectFiles, starter, valid, type Project } from './project';

interface Status {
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
class LiveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
interface Projects {
  projects: Status[];
  hosted: { game: string }[];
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
  private project?: Status;
  private path = '';
  private source = this.makeSource();
  private saved = '';
  private busy = false;
  private abort = new AbortController();
  private endpoint: string;
  private list = h('div.studio-section');
  private feed?: EventSource;
  private apps = h('div.live-apps');

  constructor(
    private root: HTMLElement,
    server: string | undefined,
    private local: Project,
    private onOpen: (name: string, position: HTMLElement) => void,
    private collapse: () => void,
    private openScene: (project: Project, save: (p: Project) => Promise<void>) => void,
    target?: string,
    signIn?: () => void,
  ) {
    this.endpoint = (server ?? '') + '/uploads/editor';
    root.replaceChildren(this.sidebar, this.editor, this.tools);
    this.sidebar.append(h('div.studio-panel-head', {}, h('h2', {}, 'Remote projects')), this.list, this.files);
    this.editor.append(this.middle, this.note);
    this.tools.append(h('div.studio-panel-head', {}, icon(Plug), h('h2', {}, 'Live tools')), this.actions);
    if (!server) {
      this.note.textContent = 'Connect to a game server to edit online.';
      return;
    }
    const access = this.connection(server);
    const refresh = () => this.run('Checking projects…', () => load(true));
    const setup = () => {
      if (this.middle.querySelector('.live-setup')) return;
      this.address('connect');
      this.onOpen('Connect MCP', h('span'));
      this.middle.replaceChildren(this.setup(server, refresh));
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
      const fromLink = !refreshing && target && target !== 'connect' ? target : undefined;
      try {
        const grants = this.loadConnections().then(() => {
          if (!this.abort.signal.aborted && !access.isConnected) this.tools.append(access);
        });
        const [data] = await Promise.all([this.reloadList(), grants]);
        if (this.abort.signal.aborted) return;
        if (fromLink) {
          const match = data.projects.find((p) => p.previewId === fromLink);
          if (!match)
            return unavailable('This draft was removed or your account does not have access. Ask the owner for an editor invitation.');
          return this.open(match.game, undefined, 'server.ts', fromLink);
        }
        if (refreshing) {
          const count = this.apps.childElementCount;
          this.note.textContent =
            (count ? count + ' connected editor' + (count === 1 ? '' : 's') : 'No connected editors') +
            ' · ' +
            data.projects.length +
            ' remote project' +
            (data.projects.length === 1 ? '' : 's');
        }
        if (refreshing || target === 'connect' || !data.projects.length) return setup();
        return this.open(data.projects.find((p) => p.game === local.id)?.game ?? data.projects[0].game);
      } catch (err) {
        if (this.abort.signal.aborted) return;
        if (fromLink) unavailable('Sign in with an account that can edit this project.');
        else setup();
        if (!(err instanceof LiveError)) throw err;
        if (err.status === 401 && signIn) {
          access.remove();
          if (refreshing) this.note.textContent = 'Finish signing in to Blockyard in your browser, then check again.';
          const login = () => button('Sign in to Blockyard', signIn);
          this.list.replaceChildren(hint('Sign in to see your projects. You can also sign in when you connect your editor.'), login());
          if (fromLink) this.middle.firstElementChild?.append(login());
          return;
        }
        this.list.replaceChildren(hint(err.message));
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

  private setup(server: string, refresh: () => void) {
    // A shared URL may name a custom server. Keep the command limited to a plain host and port.
    const origin = new URL(server).origin;
    if (!/^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(origin))
      return hint('Use a valid game server URL to connect your editor.');
    const endpoint = origin + '/mcp';
    const command = h('code', { 'aria-label': 'Setup command' });
    const next = hint('');
    const clients = ['Codex', 'Claude Code'];
    const tabs = clients.map((name, i) => button(name, () => select(i)));
    const select = (i: number) => {
      tabs.forEach((b, index) => b.setAttribute('aria-pressed', String(index === i)));
      command.textContent =
        i === 0 ? `codex mcp add blockyard --url ${endpoint}` : `claude mcp add --transport http --scope user blockyard ${endpoint}`;
      next.textContent =
        i === 0
          ? 'Sign in to Codex with ChatGPT. Run the command in your terminal and approve Blockyard in the browser. If needed, run codex mcp login blockyard.'
          : 'Sign in to Claude Code with your Claude account. Run the command in your terminal, then run claude mcp login blockyard or use /mcp in Claude Code.';
    };
    select(0);
    const prompt =
      'Use Blockyard to make Lantern Dash, a timed scavenger hunt. Check my games first. Add a combo bonus for quick pickups, test it and give me the play and Studio links.';
    const snippet = (node: HTMLElement, label: string) =>
      h(
        'div.live-snippet',
        {},
        node,
        button(label, () => void this.copy(node.textContent ?? '')),
      );
    return h(
      'div.live-setup-scroll',
      {},
      h(
        'div.live-setup',
        {},
        h('span.live-kicker', {}, icon(Plug, 15), 'MCP CONNECTION'),
        h('h2', {}, 'Build with your assistant'),
        hint('Use your own AI plan. Blockyard hosts the game and keeps your project in Studio. No API key or local checkout needed.'),
        h('div.studio-modes', { role: 'group', 'aria-label': 'Coding assistant' }, ...tabs),
        h('h3', {}, '1. Connect your editor'),
        next,
        snippet(command, 'Copy command'),
        h('h3', {}, '2. Describe your game'),
        hint('Start a new chat in your editor. Try this prompt or write your own.'),
        snippet(h('p', {}, prompt), 'Copy prompt'),
        h(
          'div.studio-row.wrap',
          {},
          button('Check connection', refresh),
          button('Show explorer', () => {
            const dialog = this.root.closest('dialog')!;
            dialog.classList.remove('show-right', 'hide-left');
            if (matchMedia('(max-width: 1000px)').matches) dialog.classList.add('show-left');
            this.list.querySelector('button')?.focus();
          }),
        ),
      ),
    );
  }

  private makeSource() {
    return new SourcesView(
      (path) => this.pick(path),
      (value) => {
        this.changed = this.saved !== value;
        this.source.mark(this.path, this.changed);
        this.note.textContent = this.dirty ? 'Unsaved changes. Press Ctrl or ⌘ S to save and reload.' : '';
      },
      () => this.save(),
    );
  }

  entries(): Entry[] {
    return (this.project?.files ?? []).map(({ path }) => ({ name: path, run: () => this.pick(path) }));
  }

  private pick(path: string) {
    if (this.busy || (this.path !== path && !this.canLeave())) return false;
    this.collapse();
    if (this.path !== path) this.run('Opening file…', () => this.read(path));
    else this.source.focus();
    return true;
  }

  private get dirty() {
    return this.changed;
  }
  canLeave() {
    return !this.dirty || confirm('Discard the unsaved changes in this remote file?');
  }
  /** Keep a reload or a return from sign-in on the current draft. A link grants no access. */
  private address(target?: string) {
    const url = new URL(location.href);
    if (target) url.searchParams.set('studio', target);
    else url.searchParams.delete('studio');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  dispose() {
    this.address();
    this.feed?.close();
    this.abort.abort();
    this.source.dispose();
    this.root.removeAttribute('aria-busy');
    this.root.replaceChildren();
  }

  private async request<T>(tool: string, args: object = {}, token?: 'GET' | 'POST' | 'DELETE', id?: number): Promise<T> {
    const suffix = token ? '/token' + (id === undefined ? '' : '?connection=' + id) : '';
    const res = await fetch(this.endpoint + suffix, {
      method: token ?? 'POST',
      credentials: 'include',
      signal: this.abort.signal,
      headers: token === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: token === 'GET' ? undefined : JSON.stringify(token ? args : { tool, arguments: args }),
    });
    const value = (await res.json()) as T & { error?: string; problems?: string[]; files?: unknown[]; revision?: string };
    // A failed build has a saved revision. A stale write never does.
    if (!res.ok && !(value.files && value.revision))
      throw new LiveError(value.error || 'The remote editor could not complete that request.', res.status);
    return value;
  }

  private run(label: string, task: () => Promise<void>) {
    if (this.busy || this.abort.signal.aborted) return;
    this.busy = true;
    this.note.textContent = label;
    this.root.setAttribute('aria-busy', 'true');
    this.source.readOnly(true);
    void task()
      .then(() => {
        if (this.note.textContent === label) this.note.textContent = '';
      })
      .catch((err: unknown) => {
        if (!this.abort.signal.aborted) this.note.textContent = err instanceof Error ? err.message : 'Could not reach the editor.';
      })
      .finally(() => {
        this.busy = false;
        this.source.readOnly(!!this.unavailable);
        if (!this.abort.signal.aborted) this.root.removeAttribute('aria-busy');
      });
  }

  private async reloadList() {
    const data = await this.request<Projects>('list_games');
    const make = button(
      'Start from local draft',
      () => {
        if (!this.canLeave()) return;
        this.run('Building live preview…', async () => {
          if (!valid(this.local)) throw new Error('Choose a valid title and game ID on the Game tab first.');
          const d = await this.request<Status>('create_game', { game: this.local.id, files: projectFiles(this.local) });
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
    this.list.replaceChildren(...rows, hint('Local draft · ' + this.local.title), make);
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
    const d = known ?? (await this.request<Status>('list_files', { game }));
    if (this.abort.signal.aborted) return;
    if (expected && expected !== d.previewId) throw Error('This project was replaced. Open the new Studio link.');
    const previous = this.project;
    if (previous?.game !== game) {
      this.source.dispose();
      this.source = this.makeSource();
      this.source.readOnly(true);
      this.path = '';
      this.saved = '';
      this.changed = false;
    }
    this.project = d;
    this.address(d.previewId);
    for (const b of this.list.querySelectorAll<HTMLElement>('.live-project'))
      b.setAttribute('aria-pressed', String(b.dataset.game === game));
    // Source changes and playable builds have independent streams. Never overwrite active typing.
    if (previous?.game !== game || this.feed?.readyState === EventSource.CLOSED || !this.feed) {
      this.feed?.close();
      const changes = (this.feed = new EventSource(this.endpoint + '/changes?game=' + d.game, { withCredentials: true }));
      changes.onmessage = ({ data }) => {
        if (this.feed !== changes || data === this.project?.state) return;
        if (data === 'stopped') {
          changes.close();
          this.note.textContent = 'Preview stopped. Refresh projects.';
          return;
        }
        if (this.busy || this.dirty) {
          this.note.textContent = 'Remote changes available. Copy any unsaved text and refresh this file.';
          return;
        }
        this.run('Receiving changes…', () => this.open(game, undefined, this.path));
      };
    }
    await this.read(d.files.some((f) => f.path === path) ? path : (d.files[0]?.path ?? ''));
  }

  private async read(path: string) {
    const d = this.project!;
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
    if (this.abort.signal.aborted) return;
    this.source.mark(this.path, false);
    this.saved = unavailable ? '' : content;
    this.unavailable = unavailable;
    this.changed = false;
    this.path = path;
    this.render();
  }

  private render() {
    const d = this.project!;
    const src = this.source;
    src.list(d.files.map((f) => f.path));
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
        this.project = undefined;
        this.address();
        this.source.dispose();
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
    src.show(d.game, this.path, this.saved);
    src.actions.replaceChildren(refresh);
    if (this.unavailable) this.note.textContent = this.unavailable;
    const scene = button('Scene', () => {
      if (this.dirty) {
        this.note.textContent = 'Save your current file before editing the scene.';
        return;
      }
      this.run('Opening scene…', async () => {
        const initial = await this.request<{
          revision: string;
          editable: boolean;
          objects: Project['scene'];
          settings: Pick<Project, 'template' | 'theme' | 'count'>;
        }>('read_scene', { game: d.game });
        if (!initial.editable) throw Error('This project contains a custom server.ts. Use the source editor to preserve your changes.');
        let revision = initial.revision;
        this.openScene(
          { ...starter(initial.settings.template), ...initial.settings, id: d.game, title: d.game, scene: initial.objects },
          async (project) => {
            const result = await this.request<Status>('update_scene', { game: d.game, revision, objects: project.scene });
            revision = result.revision;
            await this.open(d.game, result, this.path);
            if (result.error) throw Error(result.problems[0] ?? result.error);
          },
        );
      });
    });
    scene.hidden = !d.files.some((f) => f.path === 'blockyard.studio.json');
    const controls = h('div.live-controls', {}, badge, scene, link, save);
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
      remove,
    );
    remove.classList.add('live-delete');
    remove.hidden = !d.owner;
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
    if (!this.unavailable && this.path && !this.busy) this.mutate('write_file', { path: this.path, content: this.source.value });
  }

  private mutate(tool: string, args: object, path = this.path) {
    const d = this.project!;
    this.run(tool === 'publish_game' ? 'Publishing…' : 'Saving changes…', async () => {
      const result = await this.request<Status>(tool, { ...args, game: d.game, revision: d.revision });
      // Own saves acknowledge the text already in the editor. Avoid a read and keep the caret.
      if ((tool === 'write_file' && path === this.path) || tool === 'publish_game') {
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
        this.note.textContent = 'Disconnected ' + revoked + ' editor connection' + (revoked === 1 ? '' : 's') + '.';
      });
    });
    return h('div.studio-section', {}, h('h2', {}, 'Editor access'), this.apps, panel, revoke);
  }

  private async copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      this.note.textContent = 'Copied.';
    } catch {
      this.note.textContent = 'Select the value and copy it manually.';
    }
  }
}
