import {
  ArrowUp,
  Box,
  Boxes,
  Check,
  ChevronDown,
  CircleCheck,
  CloudUpload,
  CodeXml,
  Copy,
  Download,
  Expand,
  Folder,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Map as MapIcon,
  MessagesSquare,
  PanelLeft,
  PanelRight,
  Plug,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Shirt,
  Sparkles,
  X,
} from 'lucide';
import { dividers, icon, quickOpen, tool, type Entry } from './source';
import type { SourcesView } from './code-editor';
import { loadSettings } from '../settings';
import { LivePanel, type LiveScene } from './live';
import { newGame, starterIdea, type NewGameInput } from './new-game';
import { storyGoal } from '../api/logic';
import { h } from '../ui/dom';
import { characterView, type ViewOptions } from '../ui/characterview';
import { avatarCode, avatarLook, type Avatar } from '../avatar';
import { PLAIN_LOOK, STYLES, type Uniform } from '../character/look';
import { gestures } from '../character/gestures';
import {
  archive,
  codingBrief,
  readArchive,
  describe,
  files,
  generate,
  sceneServer,
  lanternSquare,
  rewardFor,
  updateProps,
  updateReward,
  slug,
  starter,
  switchTemplate,
  templates,
  themes,
  uniforms,
  valid,
  type Project,
  type SourceFile,
  type Template,
} from './project';
import { inspectModel, mapModel, type Stage } from './stage';
import { Viewfinder } from './viewfinder';
import './studio.css';

import { changeIslands, islandSettings, islandPlan, landmarks } from './isles';
import { SceneEditor, type PrefabStart } from './scene';
import { changeCourse } from './course';
import { sceneContents } from './scene-save';
import { LocalDrafts, type DraftLibrary } from './local-drafts';

const visual = { Game: MapIcon, Scene: Boxes, Outfit: Shirt, Models: Box };
type Visual = keyof typeof visual;
type Tab = Visual | 'Code' | 'Live';
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const button = (text: string, onclick: () => void, cls = '') =>
  h<'button'>('button.studio-button' + cls, { type: 'button', onclick }, text);
const field = (title: string, input: HTMLElement) => h('label.studio-field', {}, h('span', {}, title), input);
const hint = (text: string) => h('p.studio-hint', {}, text);
const pretty = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ');
function select<T extends string>(
  label: string,
  items: readonly T[],
  value: T | undefined,
  set: (v: T) => void,
  name: (s: T) => string = pretty,
) {
  const s = h<'select'>(
    'select.studio-input',
    { 'aria-label': label, onchange: () => set(items[s.selectedIndex]) },
    ...items.map((item) => h('option', { value: item, selected: item === value }, name(item))),
  );
  return s;
}

/** Website creation uses declarative data only. Source text is exported or sent through the usual upload flow. */
export class Studio {
  readonly root = h<'dialog'>('dialog.studio', { 'aria-label': 'Blockyard Studio' });
  private library: DraftLibrary = { projects: [starter()], index: 0 };
  private localDrafts?: LocalDrafts;
  private choosing = false;
  private startInput?: NewGameInput;
  private readStart?: () => NewGameInput;
  private empty = false;
  private restoring?: Promise<void>;
  private get p() {
    return this.library.projects[this.library.index];
  }
  private tab: Tab = 'Code';
  private gpu?: Awaited<ReturnType<typeof import('./gpu').studioGPU>>;
  private gpuToken = 0;
  private scene?: SceneEditor;
  private live?: LivePanel;
  private server?: string;
  private file: SourceFile = 'server.ts';
  private source?: SourcesView;
  private base = '';
  private reset = tool(RotateCcw, 'Use generated file', () => this.resetFile());
  private sidebar = h('aside.studio-sidebar');
  private center = h('main.studio-center');
  private name = h('span.studio-name');
  private info = h('span.studio-file-info');
  private local = tool(HardDrive, 'Local', () => this.openLocal(), 'Local');
  private remote = tool(Radio, 'Live', () => this.open('Live'), 'Live');
  private lastLocal: Exclude<Tab, 'Live'> = 'Code';
  private side = tool(PanelLeft, 'Toggle explorer', () => this.panel('left'));
  private inspector = tool(PanelRight, 'Toggle inspector', () => this.panel('right'));
  private mobile = matchMedia('(max-width: 760px)');
  private narrow = matchMedia('(max-width: 1000px)');
  private feedback = '';
  private readonly redraw = new ResizeObserver(() => this.invalidate());
  private drafts = h('div.studio-drafts');
  private viewport = h('section.studio-view');
  private canvas = h<'canvas'>('canvas.studio-canvas', { 'aria-label': '3D preview. Drag to turn.' });
  private controls = h('div.studio-view-controls');
  private status = h('span.studio-saving', { 'aria-live': 'polite' });
  private stats = h('span.studio-stats');
  private tools = h('div.studio-tools');
  private message = h('div.studio-message', { role: 'status' });
  private content = h('div.studio-workspace');
  private host = button('Upload…', () => void this.export(true), '.primary');
  private sidebarHost = tool(CloudUpload, 'Upload…', () => void this.export(true), 'Upload…');
  private avatar!: Avatar;
  private stage?: Stage;
  private upload?: (data: Uint8Array, name: string) => void;
  private frame = 0;
  private last = 0;
  private clock = 0;
  private dirty = true;
  private tryReward = false;
  private outfitIndex = 0;
  private get outfit() {
    return this.p.alternatives[this.outfitIndex - 1]?.uniform ?? this.p.uniform;
  }
  private lean = loadSettings().performanceMode;
  private playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  private yaw = 0.52;
  private pitch = 0.53;
  private zoom = 1;
  private view: ViewOptions = { focus: 'body', light: 'day', pose: 'idle', inspect: true };
  private prompt = '';
  private request = 0;
  private modelName = '';
  private timeline?: HTMLInputElement;
  private drag?: { x: number; y: number; yaw: number; pitch: number };
  private finder: Viewfinder;
  private worldLight: 'auto' | 'day' | 'dusk' | 'cool'='auto';
  private get lighting() {
    if(!this.finder.active)return this.view.light;
    return this.worldLight==='auto'?undefined:this.worldLight;
  }

  constructor(private signIn?: () => void) {
    const close = tool(X, 'Close studio', () => {
      if (!this.live || this.live.canLeave()) this.root.close();
    });
    const quick = h(
      'button.studio-launcher',
      { title: 'Quick open', 'aria-label': 'Quick open', onclick: () => this.quick() },
      icon(Search, 14),
      this.name,
      h('kbd', {}, mod + 'P'),
    );
    const download = tool(Download, 'Download ZIP', () => void this.export(false), 'Download ZIP');
    download.classList.add('studio-download');
    const connect = tool(Plug, 'Connect MCP', () => this.open('Live', 'connect'), 'Connect MCP');
    connect.classList.add('studio-connect');
    this.host.prepend(icon(CloudUpload, 14));
    const head = h(
      'header.studio-head',
      {},
      h('div.studio-brand', {}, icon(Boxes, 21), h('span', {}, 'Blockyard Studio')),
      this.side,
      h('div.studio-switch', {}, this.local, this.remote),
      quick,
      h('div.studio-actions', {}, connect, download, this.host, this.inspector, close),
    );
    this.viewport.append(this.canvas, this.stats, this.controls);
    this.finder = new Viewfinder(this.canvas, this.viewport, ()=>this.stage?.player, ()=>this.invalidate(), ()=>this.viewControls());
    const foot = h('footer.studio-foot', {}, this.status, this.info);
    this.root.append(head, this.content, this.message, foot);
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.defaultPrevented || this.root.querySelector('.studio-quick')) return;
      if (e.key === 'Escape' && this.root.matches('.show-left, .show-right')) {
        e.preventDefault();
        this.closePanels();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
      const key = e.key.toLowerCase();
      if (this.shared) {
        if (key === 's') {
          e.preventDefault();
          this.shared.save();
        }
        return;
      }
      if (key === 'p') this.quick();
      else if (key === 'b') this.panel('left');
      else if (key === 'l' && this.choosing) this.content.querySelector<HTMLTextAreaElement>('.start-idea')?.focus();
      else if (key === 'l' && this.live) this.live.ask();
      else if (key === 'l') {
        if (this.tab !== 'Code' && this.tab !== 'Game') this.open('Code');
        this.panel('right', true);
        this.tools.querySelector('textarea')?.focus();
      } else if (key === 's') {
        if (this.live) this.live.save();
        else this.save();
      } else return;
      e.preventDefault();
    });
    this.content.addEventListener('pointerdown', (e) => {
      if (e.target === this.content) this.closePanels();
    });
    // A paused scene can be changed by a nested editor while its own draw
    // loop is suspended. Repaint once when the dialog gives it back.
    this.root.addEventListener('close', (e) => {
      if (e.target !== this.root) this.invalidate();
    }, true);
    this.root.addEventListener('cancel', (e) => {
      if (this.live && !this.live.canLeave()) e.preventDefault();
    });
    this.root.addEventListener('close', () => {
      this.startInput = this.readStart = undefined;
      this.live?.dispose();
      this.live = undefined;
      this.source?.dispose();
      this.source = undefined;
      this.redraw.disconnect();
      this.finder.stop();
      this.closePanels();
      this.content.replaceChildren();
      this.request++;
      this.save();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.stage?.dispose();
      this.stage = undefined;
      this.timeline = undefined;
      // Inspector controls reference the loaded model, including any embedded textures.
      this.tools.replaceChildren();
      this.gpuToken++;
      this.gpu?.close();
      this.gpu = undefined;
      this.scene = undefined;
      characterView().release();
    });
    this.canvas.onpointerdown = (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      if(this.finder.active) return this.finder.down(e);
      if (this.scene?.down(e)) {
        this.invalidate();
        return;
      }
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
    };
    this.canvas.onpointermove = (e) => {
      if(this.finder.active) return this.finder.move(e);
      if (!this.drag) {
        if (this.scene?.move(e)) this.invalidate();
        return;
      }
      this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012;
      this.pitch = Math.min(1.43, Math.max(-1.3, this.drag.pitch + (e.clientY - this.drag.y) * 0.009));
      this.invalidate();
    };
    this.canvas.onpointerup = e=>{
      if(this.finder.active&&this.finder.up(e)&&this.scene&&this.stage){
        this.scene.select(this.stage.pointer(e).pick()??'');
        this.invalidate();
      }
    };
    this.canvas.onlostpointercapture = e => {
      this.finder.up(e);
      this.drag = undefined;
      this.scene?.up();
    };
  }

  /** Account details can arrive after the first paint of a direct link. */
  setAvatar(avatar: Avatar) {
    Object.assign(this.avatar, avatar);
    this.invalidate();
  }

  setUpload(upload?: (data: Uint8Array, name: string) => void) {
    this.upload = upload;
    this.host.hidden = this.sidebarHost.hidden = !upload;
  }

  show(avatar: Avatar, upload?: (data: Uint8Array, name: string) => void, server?: string, target?: string) {
    this.lean = loadSettings().performanceMode;
    this.server = server;
    this.avatar = { ...avatar };
    this.setUpload(upload);
    this.root.showModal();
    // Shared scene modals get their project directly and never open the local database.
    if (!this.localDrafts) {
      this.localDrafts = new LocalDrafts();
      const loaded = this.localDrafts.load();
      this.empty = this.localDrafts.newLibrary;
      if (loaded instanceof Promise) {
        this.restoring = loaded.then((library) => {
          this.library = library;
          this.restoring = undefined;
          this.root.inert = false;
        });
      } else this.library = loaded;
    }
    const ticket = ++this.request;
    const start = () => {
      if (!this.root.open || this.request !== ticket) return;
      this.redraw.observe(this.canvas);
      if (target === 'play' && this.empty) target = undefined;
      if (target === 'market' || target === 'example') {
        const url = new URL(location.href);
        const pack = url.searchParams.get('pack') ?? '';
        url.searchParams.delete('studio');
        url.searchParams.delete('pack');
        history.replaceState(history.state, '', url);
        if (target === 'example') this.open('Code', pack, 'example');
        else this.open('Scene', /^[0-9a-f]{24}$/.test(pack) ? pack : '');
      } else if (!target && (this.choosing || (this.empty && this.tab !== 'Live'))) this.open('Code', undefined, 'new');
      else this.open(target ? 'Live' : this.tab, target);
    };
    if (this.restoring) {
      this.root.inert = true;
      this.status.textContent = 'Opening local drafts…';
      void this.restoring.then(start);
    } else start();
  }

  /** Public examples start in memory. Following a link must never select,
   * save or replace the visitor's current game, even on an empty device. */
  private async example(name: string) {
    const ticket = this.request;
    const active = () => this.root.open && ticket === this.request;
    this.name.textContent = 'Asset packs';
    this.status.textContent = 'Local example';
    this.content.replaceChildren(h('div.live-welcome', { role: 'status' }, 'Opening example…'));
    try {
      const [{ openPacks }] = await Promise.all([
        import('./packs'),
        name === 'parcel' || name === 'pocket' ? import('./hand-fit') : undefined,
      ]);
      if (!active()) return;
      const project = starter('hunt');
      const dialog = openPacks(
        this.root,
        { project, avatar: this.avatar, server: this.server, example: name },
        (packs, pack, prefab, reward, hands) => {
          if (!active() || !pack) throw Error('Reopen the example to create a draft.');
          updateProps(project, packs, hands, reward ? { ...project, reward } : project);
          project.title = pack.name;
          this.addExample(project, prefab ? { packs, pack: pack.id, prefab } : undefined);
        },
      );
      // Keep the template picker and its thumbnails off the network until
      // the visitor actually returns to it.
      dialog.addEventListener('close', () => {
        if (active()) this.startProject();
      }, { once: true });
    } catch {
      if (!active()) return;
      this.startProject();
      this.status.textContent = 'Could not open this example. Try again.';
    }
  }

  private addExample(project: Project, prefab?: PrefabStart) {
    if (this.empty) this.library.projects = [];
    const ids = new Set(this.library.projects.map((p) => p.id));
    const titles = new Set(this.library.projects.map((p) => p.title));
    const name = project.title;
    const id = slug(name);
    project.title = name.slice(0, 42);
    project.id = id;
    for (let i = 2; ids.has(project.id) || titles.has(project.title); i++) {
      // Reserve room for the suffix even when the title already fills its field.
      const suffix = String(i);
      project.title = name.slice(0, 41 - suffix.length) + ' ' + suffix;
      project.id = id.slice(0, 31 - suffix.length).replace(/-$/, '') + '-' + suffix;
    }
    this.library.index = this.library.projects.push(project) - 1;
    this.prompt = this.feedback = '';
    this.source?.dispose();
    this.source = undefined;
    this.open('Scene', prefab);
  }

  private panel(key: 'left' | 'right', on?: boolean) {
    const drawer = key === 'left' ? this.narrow.matches : this.mobile.matches && (this.tab === 'Code' || this.tab === 'Live');
    const cls = (drawer ? 'show-' : 'hide-') + key;
    const visible = on ?? (drawer ? !this.root.classList.contains(cls) : this.root.classList.contains(cls));
    this.closePanels();
    this.root.classList.toggle(cls, drawer ? visible : !visible);
  }

  private closePanels() {
    this.root.classList.remove('show-left', 'show-right');
  }

  private quick() {
    const entries: Entry[] = this.live
      ? this.live.entries()
      : [...files.map((name) => ({ name, run: () => this.openFile(name) })), ...this.views()];
    entries.push(
      { name: 'New game', shape: Plus, run: () => this.open('Code', undefined, 'new') },
      ...(!this.live?[{name:'Open ZIP',shape:FolderOpen,run:()=>this.importZip()}]:[]),
      { name: 'Connect MCP · Codex or Claude Code', shape: Plug, run: () => this.open('Live', 'connect') },
      this.live
        ? { name: 'Local draft', shape: HardDrive, run: () => this.openLocal() }
        : { name: 'Live projects', shape: Radio, run: () => this.open('Live') },
    );
    quickOpen(this.root, entries);
  }

  private views() {
    return (Object.keys(visual) as Visual[]).map((name) => ({ name, shape: visual[name], run: () => this.open(name) }));
  }

  private save() {
    if (this.shared) return this.shared.changed();
    if (this.restoring || this.tab === 'Live' || this.choosing || this.empty) return;
    this.localDrafts?.save(this.library, (state) => {
      if (this.tab === 'Live') return;
      if (state === 'saved') {
        if (this.status.textContent !== 'Saved locally') this.status.replaceChildren(icon(CircleCheck, 13), 'Saved locally');
      } else if (state === 'saving') this.status.textContent = 'Saving locally…';
      else if (state === 'unreadable') this.status.textContent = 'Couldn’t restore all drafts · download a copy';
      else this.status.textContent = 'Unsaved · download a copy';
    });
  }

  private openLocal() {
    if (this.choosing) return;
    if (this.startInput || this.empty) this.open('Code', undefined, 'new');
    else this.open(this.lastLocal);
  }

  private open(tab: Tab, target?: string | PrefabStart, action?: 'new' | 'example' | 'play' | 'postbird', expanded?: Stage) {
    if (tab === 'Live' && this.live && (!target || (target === 'connect' && this.live.connecting))) return;
    if (this.live && !this.live.canLeave()) return;
    // A creator can connect from a typed idea or an open project. Carry only
    // the local input or the stable preview id, never the project's source.
    if (this.choosing && this.readStart) this.startInput = this.readStart();
    this.readStart = undefined;
    if (tab !== 'Live' && action !== 'new') this.startInput = undefined;
    const draft = this.live?.activePreview;
    const start = { draft, idea: draft ? undefined : starterIdea(this.startInput) };
    this.live?.dispose();
    this.live = undefined;
    this.closePanels();
    this.root.classList.toggle('remote', tab === 'Live');
    this.choosing = action === 'new' || action === 'example';
    this.root.classList.toggle('choosing', this.choosing);
    this.local.setAttribute('aria-pressed', String(tab !== 'Live'));
    this.remote.setAttribute('aria-pressed', String(tab === 'Live'));
    this.tab = tab;
    this.finder.show(tab==='Game'||tab==='Scene',tab==='Code');
    this.drag=undefined;
    if (tab === 'Game') this.outfitIndex = 0;
    this.request++;
    this.message.textContent = '';
    if(this.stage!==expanded)this.stage?.dispose();
    this.stage = expanded;
    this.scene = undefined;
    this.modelName = '';
    this.timeline = undefined;
    this.tools.replaceChildren();
    this.info.replaceChildren();
    this.content.classList.toggle('source', tab === 'Code' || tab === 'Live');
    if (this.choosing) {
      if (action === 'example' && typeof target === 'string') void this.example(target);
      else this.startProject();
      return;
    }
    if (tab === 'Live') {
      this.status.replaceChildren(icon(Radio, 13), 'Live projects');
      this.name.textContent = 'Live projects';
      this.live = new LivePanel(
        this.content,
        this.server,
        this.p,
        (name, position) => {
          this.name.textContent = name;
          this.info.replaceChildren(position);
        },
        () => this.closePanels(),
        (session) => this.remoteScene(session),
        () => avatarCode(this.avatar),
        typeof target === 'string' ? target : undefined,
        this.signIn,
        () => this.panel('right', true),
        action === 'postbird' ? action : action === 'play',
        start,
        !this.empty,
      );
      dividers(this.content);
      return;
    }
    this.lastLocal = tab;
    this.empty = false;
    this.save();
    if (this.source) return this.showLocal(this.source, tab, expanded, target);
    // A new game picker or an MCP setup link can be used without opening
    // any source. Only a project workspace needs the code editor.
    const ticket = this.request;
    const notice = h('div.live-welcome', { role: 'status' }, 'Opening workspace…');
    this.content.replaceChildren(notice);
    void import('./code-editor').then(({ SourcesView }) => {
      if (!this.root.open || ticket !== this.request) return;
      const src = this.source = new SourcesView(
        (path) => this.openFile(path as SourceFile),
        (value) => this.edit(value),
        () => this.save(),
        () => this.open('Game'),
      );
      src.list([...files].sort());
      src.activate(this.file);
      this.showLocal(src, tab, expanded, target);
    }, () => {
      if (!this.root.open || ticket !== this.request) return;
      notice.replaceChildren('The workspace could not load.', button('Retry', () => this.open(tab, target)));
    });
  }

  private showLocal(src: SourcesView, tab: Exclude<Tab, 'Live'>, expanded?: Stage, pack?: string | PrefabStart) {
    this.content.replaceChildren(this.sidebar, this.center, this.tools);
    dividers(this.content);
    for (const file of files) src.mark(file, this.p.edits[file] !== undefined);
    this.draftMenu();
    const links = this.views().map(({ name, shape, run }) => {
      const link = tool(shape, name, run, name);
      link.setAttribute('aria-pressed', String(name === tab));
      return link;
    });
    const code = tool(CodeXml, 'Code', () => this.open('Code'), 'Code');
    code.setAttribute('aria-pressed', String(tab === 'Code'));
    const extras = h('div.studio-sidebar-actions', {}, tool(Download, 'Download ZIP', () => void this.export(false), 'Download ZIP'));
    extras.prepend(
      tool(
        Boxes,
        'Open example scene',
        () => this.addExample(lanternSquare()),
        'Example scene',
      ),
    );
    extras.append(this.sidebarHost);
    this.sidebar.replaceChildren(
      this.drafts,
      h('details.studio-group', { open: true }, h('summary', {}, icon(ChevronDown, 14), 'Files'), src.tree),
      h('div.studio-link-list', {}, h('h3', {}, 'Workspace'), code, ...links),
      extras,
    );
    this.center.replaceChildren(src.tabs);
    if (tab !== 'Code') {
      src.activate();
      const active = h('button', { 'aria-pressed': 'true' }, icon(visual[tab]), tab);
      src.tabs.prepend(
        h(
          'div.studio-tab',
          {},
          active,
          tool(X, 'Close ' + tab, () => this.open('Code')),
        ),
      );
      this.center.append(this.viewport);
      this.panel('right', true);
    }
    this.viewport.dataset.mode = tab === 'Code' ? 'Game' : tab;
    this.viewport.classList.remove('empty');
    this.tools.scrollTop = 0;
    this.yaw = tab === 'Game' || tab === 'Code' ? 0.65 : 0.4;
    this.pitch = tab === 'Game' || tab === 'Code' ? 0.57 : 0.18;
    this.view.focus = 'body';
    this.tryReward = false;
    this.zoom = 1;
    this.clock = 0;
    this.stats.textContent = '';
    this.dirty = true;
    this.viewport.style.removeProperty('--sky');
    if (tab === 'Game') {
      this.map(expanded);
      this.design();
    }
    if (tab === 'Scene') {
      this.editScene();
      if (typeof pack === 'string') void this.scene?.packs(pack);
      else if (pack) void this.scene?.prefabs(pack);
    }
    if (tab === 'Outfit') this.tailor();
    if (tab === 'Models') this.models();
    if (tab === 'Code') {
      this.map();
      this.builder();
      this.code();
    }
    this.viewControls();
    this.last = performance.now();
    this.invalidate();
  }

  private editScene(reuse = false) {
    if (!reuse) this.map();
    this.pitch = 0.72;
    let base = generate(this.p)['server.ts'];
    const manual = this.p.edits['server.ts'];
    if (manual !== undefined) {
      this.tools.append(
        h(
          'div.studio-alert',
          {},
          sceneServer(base, manual, base) === undefined
            ? 'Custom setup in server.ts. Scene edits stay in the project settings until you merge them into the code.'
            : 'Scene edits will preserve your custom live rules.',
        ),
      );
    }
    this.scene = new SceneEditor(
      this.p,
      this.tools,
      () => this.stage!,
      (rebuild) => {
        if (rebuild) {
          const old = this.stage!;
          this.stage = mapModel(this.p, this.lean, () => this.invalidate());
          this.stage.copyView(old);
          this.viewport.style.setProperty('--sky', themes[this.p.theme].sky);
          old.dispose();
        }
        const edited = this.p.edits['server.ts'];
        if (edited !== undefined) {
          const next = generate(this.p)['server.ts'];
          const merged = sceneServer(base, edited, next);
          if (merged !== undefined) this.p.edits['server.ts'] = merged;
          base = next;
        }
        this.save();
        this.invalidate();
      },
      (o, range) => {
        if(this.finder.active)this.finder.choose(false);
        if (o) this.zoom = this.stage!.aim(o, range);
        else {
          this.map();
        }
        this.invalidate();
      },
      this.server,
      this.avatar,
      this.shared?.revision,
      this.shared?.mapEditable!==false && this.p.edits['shared.ts']===undefined,
      this.lean,
      this.shared?.ask,
    );
    const course = this.courseButton();
    if (course) this.tools.prepend(h('div.studio-section', {}, course));
    return this.stage;
  }

  private courseButton() {
    const p = this.p;
    if (p.template === 'isles' || p.template === 'world' || p.courseVersion !== 2) return null;
    if (p.edits['shared.ts'] !== undefined || this.shared?.mapEditable === false)
      return hint('Custom map in shared.ts. Edit the course in the source editor.');
    const edit = button('Edit course', async () => {
      const tab = this.tab;
      const { openCourse } = await import('./course-editor');
      const current = () => this.root.open && this.p === p && this.tab === tab && edit.isConnected;
      if (!current()) return;
      openCourse(this.root, p, this.lean, (next) => {
        if (!current()) throw Error('This project changed. Reopen the course to edit the latest version.');
        p.theme = next.theme;
        p.count = next.count;
        p.course = next.course;
        this.save();
        this.map();
        if (tab === 'Game') this.design();
        else if (this.scene?.selection) this.stage?.highlight(this.scene.selection);
      });
    });
    edit.prepend(icon(MapIcon, 15));
    return edit;
  }

  /** A separate modal holds unsaved remote changes. It never writes the local draft library. */
  private remoteScene(session: LiveScene) {
    let { project, revision } = session;
    const workspace = new Studio();
    workspace.library = { projects: [project], index: 0 };
    workspace.tab = 'Scene';
    workspace.finder.show(true);
    workspace.avatar = this.avatar;
    workspace.server = this.server;
    const snapshot = () => sceneContents(project);
    const terrain = (p: Project) => JSON.stringify([p.template, p.courseVersion, p.theme, p.count, p.course, p.islands, p.landscape, p.packs]);
    let refreshId = 0;
    let baseline = JSON.stringify(snapshot());
    const dirty = () => baseline !== JSON.stringify(snapshot());
    const commit = button(
      'Save & reload',
      () => {
        if (commit.disabled) return;
        commit.disabled = true;
        workspace.content.inert = true;
        workspace.message.textContent = 'Testing the scene…';
        void session.commit(project, revision, baseline, workspace.shared?.mapEditable)
          .then((result) => {
            revision = result.revision;
            baseline = JSON.stringify(snapshot());
            workspace.status.textContent = 'Saved · ' + project.id;
            workspace.message.textContent = result.issue ?? 'Preview updated.';
          })
          .catch((err: unknown) => {
            workspace.message.textContent = err instanceof Error ? err.message : 'Could not save the scene.';
          })
          .finally(() => {
            commit.disabled = false;
            workspace.content.inert = false;
            if (revision !== session.latest()) void receive();
          });
      },
      '.primary',
    );
    const leave = () => !commit.disabled && (!dirty() || confirm('Discard unsaved scene changes?'));
    const back = button('Back to code', () => {
      if (leave()) workspace.root.close();
    });
    const download = button('Save copy', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' }));
      h<'a'>('a', { href: url, download: project.id + '.scene.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const refresh = button('Reload scene', () => {
      if (leave()) void receive(true);
    });
    refresh.hidden = true;
    const receive = async (manual = false) => {
      if (commit.disabled || !workspace.root.open || (!manual && session.latest() === revision)) return;
      const active = () => workspace.scene?.inUse || workspace.root.querySelector('dialog[open]') ||
        workspace.tools.contains(document.activeElement) && document.activeElement?.matches('input, textarea');
      const warn = () => {
        refresh.hidden = false;
        workspace.message.textContent = 'A newer scene is available. Save a copy before reloading if you want to keep your changes.';
      };
      if (!manual && (dirty() || active())) return warn();
      const id = ++refreshId;
      const before = JSON.stringify(snapshot());
      try {
        const next = await session.read();
        if (id !== refreshId || !workspace.root.open || commit.disabled) return;
        if (before !== JSON.stringify(snapshot()) || active()) return warn();
        refresh.hidden = true;
        revision = next.revision;
        const sameWorld = terrain(project) === terrain(next.project) && workspace.shared!.mapEditable === next.mapEditable;
        workspace.shared!.mapEditable = next.mapEditable;
        if (sameWorld && JSON.stringify([project.scene, project.hands, project.logic,project.prefabs]) === JSON.stringify([next.project.scene, next.project.hands, next.project.logic,next.project.prefabs])) {
          baseline = JSON.stringify(snapshot());
          workspace.shared?.changed();
          workspace.message.textContent = 'Scene up to date.';
          return;
        }
        const selected = workspace.scene?.selection;
        const { zoom, pitch, yaw } = workspace;
        const scroll = workspace.tools.scrollTop;
        const old = workspace.stage;
        const reuse = sameWorld && !!old?.reposition(project.scene, next.project.scene);
        if (!reuse) workspace.stage = undefined;
        project = next.project;
        workspace.library.projects[0] = project;
        workspace.tools.replaceChildren();
        const stage = workspace.editScene(reuse);
        if (old) {
          if (!reuse) {
            stage?.copyView(old);
            old.dispose();
          }
          workspace.zoom = zoom;
          workspace.pitch = pitch;
          workspace.yaw = yaw;
        }
        if (selected) workspace.scene?.select(selected);
        workspace.tools.scrollTop = scroll;
        baseline = JSON.stringify(snapshot());
        workspace.shared?.changed();
        workspace.message.textContent = 'Scene updated · ' + revision.slice(0, 7);
        workspace.invalidate();
      } catch (error) {
        refresh.hidden = false;
        workspace.message.textContent = error instanceof Error ? error.message : 'Could not reload the scene.';
      }
    };
    const unsubscribe = session.follow(() => void receive());
    workspace.shared = {
      mapEditable: session.mapEditable,
      save: () => commit.click(),
      revision: () => dirty() || revision !== session.latest() ? undefined : revision,
      ask: (message, object, instance) => {
        if (dirty() || revision !== session.latest()) return;
        workspace.root.close();
        session.ask(message, object, instance);
      },
      changed: () => {
        workspace.status.textContent = (dirty() ? 'Unsaved · ' : 'Live · ') + project.id;
      },
    };
    workspace.root.querySelector('header')!.replaceChildren(back, download, refresh, commit);
    workspace.root.addEventListener('cancel', (e) => {
      if (!leave()) e.preventDefault();
    });
    workspace.root.addEventListener('close', () => { unsubscribe(); workspace.root.remove(); }, { once: true });
    this.root.parentElement!.append(workspace.root);
    workspace.content.replaceChildren(workspace.center, workspace.tools);
    workspace.center.replaceChildren(workspace.viewport);
    workspace.viewport.dataset.mode = 'Scene';
    workspace.root.showModal();
    workspace.redraw.observe(workspace.canvas);
    workspace.editScene();
    workspace.viewControls();
    workspace.last = performance.now();
    workspace.shared.changed();
    workspace.invalidate();
  }

  private shared?: {
    save: () => void;
    changed: () => void;
    revision: () => string | undefined;
    mapEditable?: boolean;
    ask: LiveScene['ask'];
  };

  private invalidate() {
    this.dirty = true;
    if (this.root.open && !this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    this.frame = 0;
    if (!this.root.open || this.tab === 'Live') return;
    // The editor thumbnail only draws on resize, drag or a change to the visual settings.
    const animating = this.tab !== 'Code' && this.playing && (this.tab !== 'Models' || !!this.stage?.duration);
    if (animating) this.frame = requestAnimationFrame(this.draw);
    if (document.hidden || this.root.querySelector('dialog[open]')) {
      this.finder.stop();
      return;
    }
    const moving=this.finder.tick(now);
    if (moving && !this.frame) this.frame=requestAnimationFrame(this.draw);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, this.lean ? 1 : 2, (this.lean ? 900 : 1250) / Math.max(w, h));
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (!width || !height) return;
    const resized = width !== this.canvas.width || height !== this.canvas.height;
    if (!resized && !this.dirty && (!animating && !moving || now - this.last < 1000 / (moving ? this.lean ? 30 : 60 : this.lean ? 18 : 25))) return;
    if (animating) this.clock += Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.dirty = false;
    if (resized) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.tab === 'Models' && !this.stage) {
      this.canvas.getContext('2d')?.clearRect(0, 0, width, height);
      return;
    }
    const stats = this.stage
      ? this.stage.draw(
          this.canvas,
          this.yaw,
          this.pitch,
          this.zoom,
          this.lighting,
          this.clock,
          this.tab === 'Code' ? undefined : this.gpu,
          this.finder.active,
        )
      : characterView().draw(this.canvas, avatarLook(this.avatar, this.outfit), this.tryReward ? [rewardFor(this.p)] : [], {
          ...this.view,
          time: this.clock,
          yaw: this.yaw,
        });
    if (this.timeline && this.stage) this.timeline.valueAsNumber = this.stage.time;
    if (stats) {
      const summary = stats.triangles.toLocaleString() + ' triangles · ' + stats.draws + (stats.draws === 1 ? ' draw' : ' draws');
      if (this.stats.textContent !== summary) this.stats.textContent = summary;
    }
  };

  private startProject() {
    this.source?.dispose();
    this.source = undefined;
    this.name.textContent = 'New game';
    this.status.textContent = 'New project';
    const start = newGame({
      input: this.startInput,
      drafts: this.empty ? [] : this.library.projects,
      active: this.empty ? undefined : this.p,
      online: !!this.server,
      importZip:()=>this.importZip(),
      live: () => this.open('Live'),
      connect: () => this.open('Live', 'connect'),
      resume: project => {
        this.library.index = this.library.projects.indexOf(project);
        this.prompt = this.feedback = '';
        this.open('Code');
      },
      create: (project, prompt, play, preset) => {
        this.startInput = this.readStart = undefined;
        if (this.empty) this.library.projects = [];
        this.empty = this.choosing = false;
        this.library.index = this.library.projects.push(project) - 1;
        this.feedback = prompt;
        this.prompt = '';
        this.file = 'server.ts';
        if (play) {
          this.save();
          this.open('Live', undefined, preset ?? 'play');
        } else {
          this.open('Code');
          this.panel('right', true);
        }
      },
    });
    this.readStart = start.read;
    this.content.replaceChildren(start.sidebar, start.body);
  }

  private draftMenu() {
    const list = this.library.projects;
    this.name.textContent = this.p.title || 'Untitled';
    const choose = (index: number) => {
      this.library.index = index;
      this.prompt = this.feedback = '';
      this.source?.dispose();
      this.source = undefined;
      this.open('Code');
    };
    const options = list.map((_, i) => String(i));
    const pick = select(
      'Local drafts',
      options,
      String(this.library.index),
      (v) => choose(Number(v)),
      (v) => list[Number(v)].title || 'Untitled',
    );
    const add = tool(Plus, '+ New', () => this.open('Code', undefined, 'new'));
    this.drafts.replaceChildren(
      h(
        'div.studio-panel-head',
        {},
        h('h2', {}, 'Explorer'),
        add,
        tool(FolderOpen, 'Open ZIP', () => this.importZip()),
      ),
      h('div.studio-project', {}, icon(Folder, 15), pick),
    );
  }

  private importZip() {
    const load = h<'input'>('input', { type: 'file', accept: '.zip', hidden: true });
    load.onchange = async () => {
      const file = load.files?.[0];
      if (!file) return;
      if (file.size > 16 * 1024 * 1024) {
        this.message.textContent = 'Choose a Studio ZIP up to 16 MB.';
        return;
      }
      const ticket = ++this.request;
      try {
        const copy = await readArchive(new Uint8Array(await file.arrayBuffer()));
        if (ticket !== this.request || !this.root.open) return;
        if(this.empty)this.library.projects=[];
        this.library.index=this.library.projects.push(copy)-1;
        this.prompt=this.feedback='';
        this.open('Code');
        this.message.textContent = 'Opened as a new draft. Review the code and game ID before uploading.';
      } catch {
        if (ticket === this.request)
          this.message.textContent = 'Choose a Studio ZIP with the four TypeScript files and blockyard.studio.json (16 MB maximum).';
      }
    };
    load.click();
  }

  private viewControls() {
    if (this.tab === 'Code') {
      this.controls.replaceChildren();
      return;
    }
    const toggle = button(this.playing ? 'Pause' : 'Play', () => {
      this.playing = !this.playing;
      toggle.textContent = this.playing ? 'Pause' : 'Play';
      this.invalidate();
    });
    const L = this.finder.active ? select('Lighting',['auto','day','dusk','cool'] as const,this.worldLight,v=>{
      this.worldLight=v;
      this.invalidate();
    }) : select('Lighting', ['day', 'dusk', 'cool'] as const, this.view.light, (v) => {
      this.view.light = v;
      this.invalidate();
    });
    const turn = button('Turn', () => {
      if(this.finder.active&&this.stage?.player)this.stage.player.yaw -= Math.PI/2;
      else this.yaw += Math.PI / 2;
      this.invalidate();
    });
    toggle.hidden = this.tab === 'Models' && !this.stage?.clips.length;
    this.controls.replaceChildren(toggle, turn);
    if (this.tab === 'Outfit') {
      this.controls.append(
        select('View', ['body', 'face', 'hands'] as const, this.view.focus, (v) => {
          this.view.focus = v;
          this.yaw = v === 'hands' ? 1.3 : 0.3;
          this.invalidate();
        }),
      );
    } else {
      const zoom = (f: number) => {
        if(this.finder.active)return this.finder.zoom(f);
        this.zoom = Math.max(0.6, Math.min(this.zoom * f, this.p.template === 'isles' || this.p.template==='world' ? 54 : 6));
        this.invalidate();
      };
      const minus = button('−', () => zoom(0.8));
      const plus = button('+', () => zoom(1.25));
      minus.setAttribute('aria-label', 'Zoom out');
      plus.setAttribute('aria-label', 'Zoom in');
      this.controls.append(minus, plus);
    }
    this.controls.append(L);
    if (this.tab !== 'Outfit') {
      const engine = button(this.gpu ? 'WebGPU' : 'WebGL', () => {
        const token = ++this.gpuToken;
        const reset = (issue = false) => {
          if (token !== this.gpuToken) return;
          this.gpu?.close();
          this.gpu = undefined;
          this.invalidate();
          this.viewControls();
          if (issue) this.message.textContent = 'WebGPU unavailable. Using WebGL.';
        };
        if (this.gpu) return reset();
        engine.textContent = 'Loading…';
        engine.disabled = true;
        void import('./gpu')
          .then((m) => m.studioGPU(() => reset(true)))
          .then((view) => {
            if (token !== this.gpuToken) return view.close();
            this.gpu = view;
            this.invalidate();
            this.viewControls();
          })
          .catch(() => reset(true));
      });
      engine.title = 'Switch 3D renderer';
      this.controls.append(engine);
    }
  }

  private map(expanded?: Stage) {
    if(!expanded){
      this.stage?.dispose();
      this.stage = mapModel(this.p, this.lean, () => this.invalidate());
    }
    this.viewport.style.setProperty('--sky', themes[this.p.theme].sky);
    this.zoom = this.p.template === 'isles' ? 1.52 : this.p.template === 'hunt' || this.p.template === 'rover' ? 1.05 : 1.3;
    this.invalidate();
  }

  private pinned() {
    const edits = Object.keys(this.p.edits);
    return edits.length
      ? h(
          'div.studio-alert',
          {},
          'Manual files keep your changes. The preview shows the visual settings. ',
          button('View ' + edits.length + ' edited', () => this.open('Code')),
        )
      : null;
  }

  /** Give phone-sized canvases the same cover quality as the desktop. Frame
   * a wider photo with room to adjust the crop, excluding the editor UI. */
  private async coverPhoto() {
    const stage=this.stage;
    if(!stage)throw Error('Open the 3D view first.');
    const player=this.finder.active;
    const clock=this.clock;
    await stage.prepareCapture(player);
    if(stage!==this.stage || !this.root.open)throw Error('The project changed. Reopen the cover editor.');
    const canvas=document.createElement('canvas');
    canvas.width=this.lean?960:1280;
    canvas.height=player?canvas.width*.75:canvas.width*9/16;
    const result=stage.draw(canvas,this.yaw,this.pitch,this.zoom,this.lighting,clock,this.gpu,player);
    this.invalidate();
    if(!result)throw Error('The 3D renderer is unavailable. Choose an image from your device.');
    return canvas.toDataURL('image/png');
  }

  private design() {
    const p = this.p;
    const title = h<'input'>('input.studio-input', {
      maxlength: 42,
      value: p.title,
      oninput: () => {
        if (p.id === slug(p.title)) id.value = p.id = slug(title.value);
        p.title = title.value;
        this.save();
        this.draftMenu();
      },
    });
    const id = h<'input'>('input.studio-input', {
      maxlength: 32,
      value: p.id,
      spellcheck: false,
      oninput: () => {
        p.id = id.value;
        this.save();
      },
    });
    const modes = (Object.keys(templates) as Template[]).map((kind) => {
      const b = button(templates[kind].name, () => {
        this.library.projects[this.library.index] = switchTemplate(p, kind);
        this.save();
        this.open('Game');
      });
      b.setAttribute('aria-pressed', String(p.template === kind));
      return b;
    });
    const settings = p.template === 'isles' ? this.islandPanel() : undefined;
    const range = h<'input'>('input.studio-range', { type: 'range', min: p.template === 'isles' ? 1 : 4, max: 16, value: p.count, 'aria-label': 'Objective count' });
    const total = h('span', {}, p.count + ' ' + templates[p.template].target);
    range.oninput = () => {
      if (settings) {
        if (!settings.change({ count: Number(range.value) })) { range.value = String(p.count); return; }
      } else if (p.courseVersion === 2) {
        const next = changeCourse(p, { count: Number(range.value) });
        p.count = next.count;
        p.course = next.course;
      } else p.count = Number(range.value);
      total.textContent = p.count + ' ' + templates[p.template].target;
      this.map();
      this.save();
    };
    const theme = select(
      'Theme',
      Object.keys(themes) as Project['theme'][],
      p.theme,
      (v) => {
        p.theme = v;
        if(p.template==='world'&&p.landscape)p.landscape.time=themes[v].time;
        this.map();
        this.save();
      },
      (v) => themes[v].name,
    );
    const warning = this.pinned();
    this.tools.replaceChildren(
      h(
        'div.studio-section',
        {},
        h('h2', {}, 'Game settings'),
        h('div.studio-modes', {}, ...modes),
        hint(
          p.template === 'rover'
            ? p.scene.some((o) => o.components.some((c) => c.type === 'Remote'))
              ? 'Press E beside a rover, use WASD to reach the pads and R to reset.'
              : 'On-foot circuit. Add a Rover with Remote for a vehicle race.'
            : storyGoal(p.logic)?.text ?? templates[p.template].goal + '.',
        ),
        h('div.studio-twins', {}, field('Title', title), field('Game ID', id)),
        button(p.cover ? 'Edit game cover' : 'Game cover', async () => {
          const { openCover } = await import('./cover');
          if (!this.root.open || this.p !== p) return;
          openCover({
            current:p.cover,removable:!!p.cover,local:true,parent:this.root,
            capture:() => this.coverPhoto(),
            save:(jpeg) => {
              if (this.p !== p) throw Error('Switch back to the original project before saving.');
              if (jpeg) p.cover = jpeg;
              else delete p.cover;
              this.save();
              this.design();
            },
          });
        }),
        field('Theme', theme),
        p.template==='world'?button('Sculpt terrain',()=>{this.open('Scene');void this.scene?.terrain?.();}):
        p.course?.points ? hint('Custom route. Change the count in Edit course to generate a new path.') : h('label.studio-field', {}, total, range),
        this.courseButton(),
        button('Logic & HUD', () => {
          this.open('Scene');
          void this.scene?.logic();
        }),
        ...(settings ? [settings.panel] : []),
        button('Design the outfit →', () => this.open('Outfit')),
      ),
      ...(warning ? [warning] : []),
      this.composer(),
    );
  }

  private islandPanel() {
    const p = this.p;
    const s = (p.islands ??= islandSettings());
    const panel = h('div.studio-isles');
    const route = h('div.studio-isles-route');
    const apply = () => { this.save(); this.map(); };
    const text = (value: string, maxlength: number, change: (v: string) => void) => {
      const input = h<'input'>('input.studio-input', { value, maxlength });
      input.onchange = () => { change(input.value.trim()); apply(); };
      return input;
    };
    const numeric = (value: number, max: number, change: (v: number) => void) => {
      const input = h<'input'>('input.studio-input', { type: 'number', min: 0, max, step: 1, value });
      input.onchange = () => {
        input.value = String(Math.max(0, Math.min(max, Math.round(Number(input.value) || 0))));
        change(input.valueAsNumber);
        apply();
      };
      return input;
    };
    const refresh = () => {
      const plan = islandPlan(p);
      route.replaceChildren(...plan.islands.slice(1).map((island, j) => {
        const patch = (fields: typeof s.stops[number]) => {
          while (s.stops.length <= j) s.stops.push({});
          Object.assign(s.stops[j], fields);
        };
        const name = text(island.name, 36, v => patch({ name: v || undefined }));
        name.setAttribute('aria-label', 'Island ' + (j + 1) + ' name');
        const kind = select('Island ' + (j + 1) + ' landmark', landmarks, island.kind as typeof landmarks[number],
          v => { patch({ kind: v }); apply(); });
        return h('div.studio-isle-row', {}, h('span', {}, String(j + 1)), name, kind);
      }));
    };
    const follow = h<'input'>('input', { type: 'checkbox', checked: true });
    const change = (patch: { seed?: number; count?: number }) => {
      try {
        const next = changeIslands(p, { ...patch, moveObjects: follow.checked });
        // Keep the objects held by the editor inputs and history in sync.
        p.count = next.count;
        p.scene = next.scene;
        p.prefabs=next.prefabs;
        s.seed = next.islands!.seed;
        this.message.textContent = '';
        refresh();
        return true;
      } catch (err) {
        this.message.textContent = err instanceof Error ? err.message : 'Could not move the scene.';
        return false;
      }
    };
    const seed = numeric(s.seed, 2147483647, n => { change({ seed: n }); seed.value = String(s.seed); });
    const shuffle = button('New seed', () => {
      change({ seed: crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff });
      seed.value = String(s.seed);
      apply();
    });
    const challenges = h<'input'>('input', { type: 'checkbox', checked: s.challenges });
    challenges.onchange = () => { s.challenges = challenges.checked; this.save(); };
    const intro = h<'textarea'>('textarea.studio-input', { rows: 3, maxlength: 440, placeholder: 'Automatic welcome and starting objective' });
    intro.value = s.introduction;
    intro.onchange = () => { s.introduction = intro.value.trim(); this.save(); };
    panel.append(
      h('div.studio-twins.isle-seed', {}, field('Island seed', seed), shuffle),
      ...(p.scene.length ? [h('label.studio-row', {}, follow, 'Move objects with islands')] : []),
      field('Home port', text(s.home, 36, v => s.home = v || 'Sunwake Harbour')),
      h('details', { open: true }, h('summary', {}, 'Route and landmarks'), route),
      h('details', {}, h('summary', {}, 'Guide and survival'),
        h('div.studio-isles-route', {},
          field('Guide name', text(s.guide, 32, v => s.guide = v || 'Captain Sol')),
          field('Welcome', intro),
          h('div.studio-twins', {}, field('Energy · seconds', numeric(s.endurance, 3600, n => s.endurance = n)),
            field('Beacon coins', numeric(s.bounty, 5000, n => s.bounty = n))),
          hint('Set energy to 0 to turn hunger off.'),
          h('label.studio-row', {}, challenges, 'Puzzles and whirlpools'),
        )),
    );
    refresh();
    return { panel, change };
  }

  private tailor() {
    const p = this.p;
    const u = this.outfit;
    const current = p.alternatives[this.outfitIndex - 1];
    const labels = [p.outfitName, ...p.alternatives.map((a) => a.name)];
    const choose = select(
      'Game outfits',
      labels.map((_, i) => String(i)),
      String(this.outfitIndex),
      (v) => {
        this.outfitIndex = Number(v);
        this.tryReward = false;
        this.tailor();
      },
      (i) => labels[Number(i)] || 'Outfit ' + (Number(i) + 1),
    );
    const name = h<'input'>('input.studio-input', {
      maxlength: 24,
      value: current?.name ?? p.outfitName,
      'aria-label': 'Outfit name',
      oninput: () => {
        if (current) current.name = name.value;
        else p.outfitName = name.value;
        choose.options[this.outfitIndex].textContent = name.value || 'Outfit ' + (this.outfitIndex + 1);
        this.save();
      },
    });
    const add = button('+ Outfit', () => {
      if (p.alternatives.length >= 31) return;
      p.alternatives.push({ name: 'Outfit ' + (p.alternatives.length + 2), uniform: { ...u } });
      this.outfitIndex = p.alternatives.length;
      this.tryReward = false;
      this.save();
      this.tailor();
    });
    add.disabled = p.alternatives.length >= 31;
    const remove = button('Remove', () => {
      if (!current || !confirm('Remove this outfit from the game?')) return;
      p.alternatives.splice(this.outfitIndex - 1, 1);
      this.outfitIndex = 0;
      this.tryReward = false;
      this.save();
      this.tailor();
    });
    remove.hidden = !current;
    const change = (key: keyof Uniform, value: string) => {
      Object.assign(u, { [key]: value });
      this.invalidate();
      this.save();
    };
    const pieces: [keyof typeof STYLES & keyof Uniform, string][] = [
      ['top', 'Top'],
      ['emblem', 'Emblem'],
      ['outerwear', 'Outer layer'],
      ['neckwear', 'Neck'],
      ['hat', 'Hat'],
      ['gloves', 'Hands'],
      ['bottom', 'Bottoms'],
      ['shoes', 'Shoes'],
    ];
    const colours: [keyof Uniform, string][] = [
      ['topColor', 'Fabric'],
      ['accent', 'Accent'],
      ['trim', 'Trim'],
      ['gloveColor', 'Gloves'],
      ['hatColor', 'Hat'],
      ['bottomColor', 'Bottoms'],
      ['shoeColor', 'Shoes'],
    ];
    const body = avatarLook(this.avatar);
    const pickers = pieces.map(([key, label]) =>
      field(
        label,
        select(
          label,
          ['inherit', ...STYLES[key]],
          u[key] ?? 'inherit',
          (v) => {
            if (v === 'inherit') {
              delete u[key];
              this.save();
              this.invalidate();
            } else change(key, v);
            if (key === 'outerwear') this.tailor();
          },
          (v) => (v === 'inherit' ? 'Player’s own' : pretty(v)),
        ),
      ),
    );
    if (u.outerwear === 'jersey') {
      const input = h<'input'>('input.studio-input', {
        'aria-label': 'Jersey number',
        inputmode: 'numeric',
        maxlength: 2,
        placeholder: 'No number',
        value: u.jerseyNumber ?? '',
      });
      input.oninput = () => {
        input.value = input.value.replace(/\D/g, '').slice(0, 2);
        change('jerseyNumber', input.value);
      };
      pickers.push(field('Jersey number', input));
    }
    const paint = colours.map(([key, label]) => {
      const picker = h<'input'>('input', { type: 'color', value: u[key] ?? body[key] ?? PLAIN_LOOK[key], 'aria-label': label + ' colour' });
      picker.oninput = () => change(key, picker.value);
      return field(label, picker);
    });
    const presets = Object.entries(uniforms).map(([name, value]) =>
      button(name, () => {
        if (current) current.uniform = { ...value };
        else this.p.uniform = { ...value };
        this.save();
        this.invalidate();
        this.tailor();
      }),
    );
    const tryOn = button('', () => {
      this.tryReward = !this.tryReward;
      showReward();
    });
    const caption = hint('');
    const showReward = () => {
      const reward = rewardFor(this.p);
      tryOn.hidden = reward.slot === 'title';
      tryOn.textContent = this.tryReward ? 'Take off reward' : 'Try on reward';
      tryOn.setAttribute('aria-pressed', String(this.tryReward));
      caption.textContent = 'Players who earn “' + reward.name + '” can equip it across games in the Locker.';
      this.yaw = this.tryReward && reward.slot === 'back' ? Math.PI - 0.44 : 0.4;
      this.view.focus = 'body';
      this.viewControls();
      this.invalidate();
    };
    const reward = button('Choose reward', async () => {
      const { fitReward } = await import('./reward-fit');
      fitReward(this.root, this.p, this.avatar, (value) => {
        updateReward(this.p, value);
        this.tryReward = value !== 'title';
        this.save();
        this.tailor();
      });
    });
    showReward();
    const pose = select('Animation', ['idle', ...gestures.map((g) => g.name)], this.view.pose, (v) => {
      this.view.pose = v;
      this.clock = this.playing ? 0 : 0.48;
      this.invalidate();
    });
    const detail = select('Geometry', ['Near', 'Distant'], this.view.distant ? 'Distant' : 'Near', (v) => {
      this.view.distant = v === 'Distant';
      this.invalidate();
    });
    const copy = button('Copy setUniform code', () => void this.copy('player.setUniform(' + JSON.stringify(u, null, 2) + ');'));
    const warning = this.pinned();
    this.tools.replaceChildren(
      h(
        'div.studio-section',
        {},
        h('h2', {}, 'Dress the shared avatar'),
        hint(
          p.alternatives.length
            ? 'Players choose an outfit on entry or with O. Their face, hair and build stay the same.'
            : 'Players keep their face, hair and build. Add a second outfit to give them a choice in your game.',
        ),
        h('div.studio-row', {}, choose, add, remove),
        ...(p.alternatives.length ? [field('Outfit name', name)] : []),
        h('div.studio-row.wrap', {}, ...presets),
        h('div.studio-twins', {}, ...pickers),
        h('div.studio-colours', {}, ...paint),
        copy,
      ),
      h('div.studio-section', {}, h('h2', {}, 'Preview'), h('div.studio-twins', {}, field('Animation', pose), field('Geometry', detail))),
      h('div.studio-section', {}, h('h2', {}, 'Completion reward'), h('div.studio-row.wrap', {}, reward, tryOn), caption),
      ...(warning ? [warning] : []),
    );
  }

  private models() {
    const input = h<'input'>('input', { type: 'file', accept: '.glb', hidden: true });
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const ticket = ++this.request;
      this.message.textContent = 'Reading model…';
      try {
        const stage = await inspectModel(file);
        if (ticket !== this.request) {
          stage.dispose();
          return;
        }
        this.stage?.dispose();
        this.stage = stage;
        this.modelName = file.name;
        this.zoom = 1;
        this.message.textContent = '';
        this.invalidate();
        this.models();
        this.viewControls();
      } catch (err) {
        if (ticket === this.request) this.message.textContent = err instanceof Error ? err.message : 'Could not read the model.';
      }
    };
    const section = h(
      'div.studio-section',
      {},
      h('h2', {}, 'Model inspector'),
      button('Create a model', () => {
        this.open('Scene');
        void this.scene?.packs(undefined, true);
      }),
      hint('Build an animated prop, save it to an asset pack and place it in your game.'),
      hint('Open a self-contained GLB up to 16 MB. Files stay on this device and are separate from your game ZIP.'),
      input,
      button(
        'Open GLB',
        () => {
          input.value = '';
          input.click();
        },
        '.gold',
      ),
    );
    this.viewport.classList.toggle('empty', !this.stage);
    this.tools.replaceChildren(section);
    if (!this.stage) return;
    const s = this.stage;
    const list = h(
      'div.studio-section',
      {},
      h('h2', {}, this.modelName),
      hint(
        s.materials.size +
          (s.materials.size === 1 ? ' material' : ' materials') +
          ' · ' +
          s.clips.length +
          (s.clips.length === 1 ? ' clip' : ' clips'),
      ),
    );
    this.timeline = undefined;
    if (s.clips.length) {
      const timeline = h<'input'>('input.studio-range', {
        type: 'range',
        min: 0,
        max: s.duration,
        step: 'any',
        value: 0,
        'aria-label': 'Animation time in seconds',
        oninput: () => {
          if (this.playing) {
            this.playing = false;
            this.viewControls();
          }
          s.seek(timeline.valueAsNumber);
          this.invalidate();
        },
      });
      this.timeline = timeline;
      list.append(
        field(
          'Animation',
          select(
            'Animation',
            s.clips.map((_, i) => String(i)),
            '0',
            (v) => {
              s.play(Number(v));
              timeline.max = String(s.duration);
              this.invalidate();
            },
            (v) => s.clips[Number(v)].name || 'Clip ' + v,
          ),
        ),
        timeline,
      );
    }
    this.tools.append(list);
    const materials = Array.from(s.materials);
    if (materials.length)
      this.tools.append(
        materialControls(materials, () => {
          this.invalidate();
        }),
      );
  }

  private openFile(file: SourceFile) {
    this.file = file;
    this.closePanels();
    this.message.textContent = '';
    if (this.tab === 'Code' && !this.choosing && this.source) this.code();
    else this.open('Code');
    if (!this.mobile.matches) this.source?.focus();
  }

  private resetFile() {
    if (!confirm('Replace your manual edits to ' + this.file + ' with the generated file?')) return;
    delete this.p.edits[this.file];
    this.save();
    this.code();
  }

  private edit(value: string) {
    if (value === this.base) delete this.p.edits[this.file];
    else this.p.edits[this.file] = value;
    this.save();
    this.markFile();
  }

  private markFile() {
    this.reset.disabled = this.p.edits[this.file] === undefined;
    this.source?.mark(this.file, !this.reset.disabled);
    const notice = this.tools.querySelector<HTMLElement>('.studio-override');
    if (notice) notice.hidden = Object.keys(this.p.edits).length === 0;
  }

  private code() {
    const src = this.source!;
    this.base = generate(this.p)[this.file];
    if (src.body.parentElement !== this.center) this.center.append(src.body);
    src.actions.replaceChildren(
      tool(Copy, 'Copy file', () => void this.copy(src.value)),
      this.reset,
    );
    src.show(this.p.id, this.file, this.p.edits[this.file] ?? this.base);
    this.markFile();
    this.info.replaceChildren(src.position, h('span', {}, 'Spaces: 2'), h('span', {}, 'UTF-8'), h('span', {}, 'TypeScript'));
  }

  private builder() {
    const p = this.p;
    const template = templates[p.template];
    const lines = p.logic?.nodes.filter(n => 'text' in n).length ?? 0;
    const summary = p.template === 'world'
      ? [p.testPreset ? 'Story adventure' : template.name,
          lines ? lines + (lines === 1 ? ' line' : ' lines') : p.scene.length + ' objects',
          themes[p.theme].name]
      : [template.name, p.count + ' ' + template.target, themes[p.theme].name];
    const heading = h(
      'div.studio-panel-head',
      {},
      icon(Sparkles, 16),
      h('h2', {}, 'Builder'),
      tool(
        Copy,
        'Copy for AI',
        () => void this.copy(codingBrief(p), 'Copied the project and game brief for your coding assistant.'),
        'Copy for AI',
      ),
    );
    const preview = h(
      'div.studio-snapshot',
      {},
      this.viewport,
      tool(Expand, 'Expand preview', () => {
        this.open('Game',undefined,undefined,this.stage);
        this.finder.choose(true);
      }),
    );
    const warning = hint('The map follows visual settings. Your manually edited files take priority when the game runs.');
    warning.classList.add('studio-override');
    this.tools.replaceChildren(
      heading,
      h(
        'div.studio-section',
        {},
        preview,
        h(
          'div.studio-summary',
          {},
          h('h2', {}, p.title || 'Untitled'),
          hint(summary.join('  ·  ')),
        ),
        h(
          'div.studio-row',
          {},
          tool(MapIcon, 'Edit game', () => this.open('Game'), 'Edit game'),
          tool(Shirt, 'Edit outfit', () => this.open('Outfit'), 'Edit outfit'),
        ),
        lines ? h('div.studio-row', {},
          tool(MessagesSquare, 'Edit script', () => {
            this.open('Scene');
            void this.scene?.logic(true);
          }, 'Edit script'),
          tool(Boxes, 'Open scene', () => this.open('Scene'), 'Open scene'),
        ) : null,
        warning,
        this.server ? h('div.start-online', {},
          tool(Gamepad2, 'Playtest online', () => this.open('Live', undefined, 'play'), 'Playtest online'),
          hint('Creates a Live copy. Anyone with the link can play.'),
        ) : null,
      ),
      this.composer(),
    );
  }

  /** Apply the same local rules from the preview and code views. No source leaves this browser. */
  private composer() {
    const input = h<'textarea'>('textarea.studio-prompt', {
      rows: 3,
      maxlength: 600,
      'aria-label': 'Describe a game',
      placeholder: 'Describe a game or change…',
      oninput: () => {
        this.prompt = input.value;
        send.disabled = !input.value.trim();
      },
    });
    input.value = this.prompt;
    const apply = () => {
      const next = describe(this.p, input.value);
      if (!next) {
        this.message.textContent = 'Try an open world, voyage, hunt, parkour, race or rover course. Add a theme, count or clothing colour.';
        return;
      }
      this.feedback = input.value;
      this.prompt = '';
      this.library.projects[this.library.index] = next;
      const drawer = this.root.classList.contains('show-right');
      this.open(this.tab);
      if (drawer) this.panel('right', true);
    };
    const send = tool(ArrowUp, 'Apply idea', apply);
    send.disabled = !input.value.trim();
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!send.disabled) apply();
      }
    };
    const ideas = this.p.template === 'world'
      ? ['Sunset', 'Day-night cycle', 'Teal jacket', 'Crown reward']
      : ['Sunset parkour', 'Meadow hunt', '12 gates at night', 'Rover relay'];
    const suggestions = ideas.map((idea) =>
      button(idea, () => {
        this.prompt = input.value = idea;
        send.disabled = false;
        input.focus();
      }),
    );
    return h(
      'section.studio-composer',
      {},
      this.feedback ? h('div.studio-applied', {}, icon(Check, 15), h('span', {}, 'Applied “' + this.feedback + '”')) : null,
      h('div.studio-suggestions', {}, ...suggestions),
      h(
        'div.studio-compose-box',
        {},
        input,
        h('div.studio-row', {}, h('span', {}, icon(Sparkles, 13), 'Local rules'), h('kbd', {}, mod + 'L'), send),
      ),
      hint('Set the template, theme, count, outfit or reward. Ideas stay on this device.'),
    );
  }

  private async copy(text: string, done = 'Copied.') {
    try {
      await navigator.clipboard.writeText(text);
      this.message.textContent = done;
    } catch {
      this.message.textContent = 'Clipboard unavailable. Select and copy the code in the Code tab.';
    }
  }

  private async export(host: boolean) {
    const p = this.p;
    if (!valid(p)) {
      this.open('Game');
      this.message.textContent =
        'Enter a title and a 2–32 character ID beginning with a lowercase letter. Use lowercase letters, numbers and dashes.';
      return;
    }
    const name = p.id + '.zip';
    try {
      const zip = await archive(p);
      if (host && this.upload) {
        this.root.close();
        this.upload(zip, name);
        return;
      }
      const link = h<'a'>('a', { download: name });
      const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      this.message.textContent = 'Downloaded ' + name + '. Upload it from Your games to build and play.';
    } catch {
      this.message.textContent = 'Could not package this draft. Check your files and try again.';
    }
  }
}

/** Material changes live only on the inspector's copy of the scene. */
function materialControls(materials: import('three').Material[], redraw: () => void) {
  const samples = materials.map((material) => {
    const m = material as import('three').MeshStandardMaterial;
    return { m, color: m.color?.clone(), roughness: m.roughness, metalness: m.metalness };
  });
  const panel = h('div.studio-material');
  const render = (index: number) => {
    const { m, color, roughness, metalness } = samples[index];
    panel.replaceChildren();
    if (!color) {
      panel.append(hint(m.type));
      return;
    }
    const tint = h<'input'>('input.studio-sample', {
      type: 'color',
      value: '#' + m.color.getHexString(),
      oninput: () => {
        m.color.set(tint.value);
        redraw();
      },
    });
    const reset = button('Reset material', () => {
      m.color.copy(color);
      if (m.isMeshStandardMaterial) {
        m.roughness = roughness;
        m.metalness = metalness;
      }
      render(index);
      redraw();
    });
    panel.append(h('div.studio-row', {}, field('Tint', tint), reset));
    if (!m.isMeshStandardMaterial) return;
    const slider = (key: 'roughness' | 'metalness') => {
      const label = pretty(key);
      const caption = () => label + ' ' + m[key].toFixed(2);
      const input = h<'input'>('input.studio-range', {
        type: 'range',
        min: 0,
        max: 1,
        step: 0.01,
        value: m[key],
        'aria-label': label,
        oninput: () => {
          m[key] = input.valueAsNumber;
          row.firstElementChild!.textContent = caption();
          redraw();
        },
      });
      const row = field(caption(), input);
      return row;
    };
    panel.append(h('div.studio-twins', {}, slider('roughness'), slider('metalness')));
  };
  const pick = select(
    'Material',
    samples.map((_, i) => String(i)),
    '0',
    (key) => render(Number(key)),
    (key) => {
      const { m } = samples[Number(key)];
      return Number(key) + 1 + ' · ' + (m.name || m.type);
    },
  );
  render(0);
  return h('div.studio-section', {}, field('Material', pick), panel, hint('Preview only. Leaving Models clears these changes.'));
}
