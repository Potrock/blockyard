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
  HardDrive,
  Map as MapIcon,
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
import { dividers, icon, quickOpen, SourcesView, tool, type Entry } from './source';
import { loadSettings } from '../settings';
import { LivePanel } from './live';
import { h } from '../ui/dom';
import { characterView, type ViewOptions } from '../ui/characterview';
import { avatarLook, type Avatar } from '../avatar';
import { PLAIN_LOOK, STYLES, type Uniform } from '../character/look';
import { gestures } from '../client/gestures';
import {
  archive,
  codingBrief,
  readArchive,
  describe,
  files,
  generate,
  sceneServer,
  restore,
  lanternSquare,
  rewardFor,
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
import './studio.css';

import { SceneEditor } from './scene';

const visual = { Game: MapIcon, Scene: Boxes, Outfit: Shirt, Models: Box };
type Visual = keyof typeof visual;
type Tab = Visual | 'Code' | 'Live';
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const KEY = 'blockyard.studio.v1';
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

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { projects?: unknown[]; index?: number } | null;
    if (Array.isArray(data?.projects)) {
      const projects = data.projects.map(restore).filter((p): p is Project => p !== null);
      if (projects.length) return { projects, index: projects[data.index ?? 0] ? (data.index ?? 0) : 0 };
    }
  } catch {
    /* Private window, disabled storage or a broken draft. */
  }
  return { projects: [starter()], index: 0 };
}

/** Website creation uses declarative data only. Source text is exported or sent through the usual upload flow. */
export class Studio {
  readonly root = h<'dialog'>('dialog.studio', { 'aria-label': 'Blockyard Studio' });
  private library = load();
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
  private local = tool(HardDrive, 'Local', () => this.open(this.lastLocal), 'Local');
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
      else if (key === 'l' && !this.live) {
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
    this.root.addEventListener('cancel', (e) => {
      if (this.live && !this.live.canLeave()) e.preventDefault();
    });
    this.root.addEventListener('close', () => {
      this.live?.dispose();
      this.live = undefined;
      this.source?.dispose();
      this.source = undefined;
      this.redraw.disconnect();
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
      if (this.scene?.down(e)) {
        this.invalidate();
        return;
      }
      this.drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
    };
    this.canvas.onpointermove = (e) => {
      if (!this.drag) {
        if (this.scene?.move(e)) this.invalidate();
        return;
      }
      this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012;
      this.pitch = Math.min(1.43, Math.max(-1.3, this.drag.pitch + (e.clientY - this.drag.y) * 0.009));
      this.invalidate();
    };
    this.canvas.onlostpointercapture = () => {
      this.drag = undefined;
      this.scene?.up();
    };
  }

  show(avatar: Avatar, upload?: (data: Uint8Array, name: string) => void, server?: string, target?: string) {
    this.lean = loadSettings().performanceMode;
    this.server = server;
    this.avatar = avatar;
    this.upload = upload;
    this.host.hidden = !upload;
    this.root.showModal();
    this.redraw.observe(this.canvas);
    this.open(target ? 'Live' : this.tab, target);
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
      { name: 'Connect MCP · Codex or Claude Code', shape: Plug, run: () => this.open('Live', 'connect') },
      this.live
        ? { name: 'Local draft', shape: HardDrive, run: () => this.open(this.lastLocal) }
        : { name: 'Live projects', shape: Radio, run: () => this.open('Live') },
    );
    quickOpen(this.root, entries);
  }

  private views() {
    return (Object.keys(visual) as Visual[]).map((name) => ({ name, shape: visual[name], run: () => this.open(name) }));
  }

  private save() {
    if (this.shared) return this.shared.changed();
    try {
      localStorage.setItem(KEY, JSON.stringify(this.library));
      if (!this.live && this.status.textContent !== 'Saved locally') this.status.replaceChildren(icon(CircleCheck, 13), 'Saved locally');
    } catch {
      this.status.textContent = 'Unsaved · download a copy';
    }
  }

  private open(tab: Tab, target?: string) {
    if (tab === 'Live' && this.live && !target) return;
    if (this.live && !this.live.canLeave()) return;
    this.live?.dispose();
    this.live = undefined;
    this.closePanels();
    this.root.classList.toggle('remote', tab === 'Live');
    this.local.setAttribute('aria-pressed', String(tab !== 'Live'));
    this.remote.setAttribute('aria-pressed', String(tab === 'Live'));
    this.tab = tab;
    if (tab === 'Game') this.outfitIndex = 0;
    this.request++;
    this.message.textContent = '';
    this.stage?.dispose();
    this.stage = undefined;
    this.scene = undefined;
    this.modelName = '';
    this.timeline = undefined;
    this.tools.replaceChildren();
    this.info.replaceChildren();
    this.content.classList.toggle('source', tab === 'Code' || tab === 'Live');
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
        (project, save) => this.remoteScene(project, save),
        target,
        this.signIn,
      );
      dividers(this.content);
      return;
    }
    this.lastLocal = tab;
    this.save();
    this.content.replaceChildren(this.sidebar, this.center, this.tools);
    dividers(this.content);
    if (!this.source) {
      this.source = new SourcesView(
        (path) => this.openFile(path as SourceFile),
        (value) => this.edit(value),
        () => this.save(),
        () => this.open('Game'),
      );
      this.source.list([...files].sort());
      this.source.activate(this.file);
    }
    const src = this.source;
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
        () => {
          const example = lanternSquare();
          let n = 1;
          while (this.library.projects.some((p) => p.id === example.id)) {
            example.title = 'Lantern Square ' + ++n;
            example.id = slug(example.title);
          }
          this.library.index = this.library.projects.push(example) - 1;
          this.prompt = this.feedback = '';
          this.source?.dispose();
          this.source = undefined;
          this.open('Scene');
        },
        'Example scene',
      ),
    );
    if (this.upload) extras.append(tool(CloudUpload, 'Upload…', () => void this.export(true), 'Upload…'));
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
      this.map();
      this.design();
    }
    if (tab === 'Scene') this.editScene();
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

  private editScene() {
    this.map();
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
          this.stage = mapModel(this.p, this.lean);
          this.stage.copyView(old);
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
      (o) => {
        if (o) this.zoom = this.stage!.aim(o);
        else {
          this.map();
        }
        this.invalidate();
      },
    );
  }

  /** A separate modal holds unsaved remote changes. It never writes the local draft library. */
  private remoteScene(project: Project, save: (project: Project) => Promise<void>) {
    const workspace = new Studio();
    workspace.library = { projects: [project], index: 0 };
    workspace.tab = 'Scene';
    let baseline = JSON.stringify(project.scene);
    const dirty = () => baseline !== JSON.stringify(project.scene);
    const commit = button(
      'Save & reload',
      () => {
        if (commit.disabled) return;
        commit.disabled = true;
        workspace.content.inert = true;
        workspace.message.textContent = 'Testing the scene…';
        void save(project)
          .then(() => {
            baseline = JSON.stringify(project.scene);
            workspace.status.textContent = 'Saved · ' + project.id;
            workspace.message.textContent = 'Preview updated.';
          })
          .catch((err: unknown) => {
            workspace.message.textContent = err instanceof Error ? err.message : 'Could not save the scene.';
          })
          .finally(() => {
            commit.disabled = false;
            workspace.content.inert = false;
          });
      },
      '.primary',
    );
    const leave = () => !commit.disabled && (!dirty() || confirm('Discard unsaved scene changes?'));
    const back = button('Back to code', () => {
      if (leave()) workspace.root.close();
    });
    const download = button('Save copy', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(project.scene, null, 2)], { type: 'application/json' }));
      h<'a'>('a', { href: url, download: project.id + '.scene.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    workspace.shared = {
      save: () => commit.click(),
      changed: () => {
        workspace.status.textContent = (dirty() ? 'Unsaved · ' : 'Live · ') + project.id;
      },
    };
    workspace.root.querySelector('header')!.replaceChildren(back, download, commit);
    workspace.root.addEventListener('cancel', (e) => {
      if (!leave()) e.preventDefault();
    });
    workspace.root.addEventListener('close', () => workspace.root.remove(), { once: true });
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

  private shared?: { save: () => void; changed: () => void };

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
    if (document.hidden) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, this.lean ? 1 : 2, (this.lean ? 900 : 1250) / Math.max(w, h));
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (!width || !height) return;
    const resized = width !== this.canvas.width || height !== this.canvas.height;
    if (!resized && !this.dirty && (!animating || now - this.last < 1000 / (this.lean ? 18 : 25))) return;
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
          this.view.light,
          this.clock,
          this.tab === 'Code' ? undefined : this.gpu,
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
    const add = tool(Plus, '+ New', () => {
      const p = starter();
      let i = 1;
      while (list.some((a) => a.id === p.id)) {
        p.title = 'Cloud Steps ' + ++i;
        p.id = slug(p.title);
      }
      list.push(p);
      choose(list.length - 1);
    });
    const load = h<'input'>('input', { type: 'file', accept: '.zip', hidden: true });
    load.onchange = async () => {
      const file = load.files?.[0];
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) {
        this.message.textContent = 'Choose a Studio ZIP up to 4 MB.';
        return;
      }
      const ticket = ++this.request;
      try {
        const copy = await readArchive(new Uint8Array(await file.arrayBuffer()));
        if (ticket !== this.request || !this.root.open) return;
        list.push(copy);
        choose(list.length - 1);
        this.message.textContent = 'Opened as a new draft. Review the code and game ID before uploading.';
      } catch {
        if (ticket === this.request)
          this.message.textContent = 'Choose a Studio ZIP with the four TypeScript files and blockyard.studio.json (4 MB maximum).';
      }
    };
    this.drafts.replaceChildren(
      h(
        'div.studio-panel-head',
        {},
        h('h2', {}, 'Explorer'),
        add,
        tool(FolderOpen, 'Open ZIP', () => load.click()),
      ),
      h('div.studio-project', {}, icon(Folder, 15), pick),
      load,
    );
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
    const L = select('Lighting', ['day', 'dusk', 'cool'] as const, this.view.light, (v) => {
      this.view.light = v;
      this.invalidate();
    });
    const turn = button('Turn', () => {
      this.yaw += Math.PI / 2;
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
        this.zoom = Math.max(0.6, Math.min(this.zoom * f, 6));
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

  private map() {
    this.stage?.dispose();
    this.stage = mapModel(this.p, this.lean);
    this.viewport.style.setProperty('--sky', themes[this.p.theme].sky);
    this.zoom = this.p.template === 'hunt' || this.p.template === 'rover' ? 1.05 : 1.3;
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
    const range = h<'input'>('input.studio-range', { type: 'range', min: 4, max: 16, value: p.count, 'aria-label': 'Objective count' });
    const total = h('span', {}, p.count + ' ' + templates[p.template].target);
    range.oninput = () => {
      p.count = Number(range.value);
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
            : templates[p.template].goal + '.',
        ),
        h('div.studio-twins', {}, field('Title', title), field('Game ID', id)),
        field('Theme', theme),
        h('label.studio-field', {}, total, range),
        button('Design the outfit →', () => this.open('Outfit')),
      ),
      ...(warning ? [warning] : []),
      this.composer(),
    );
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
          },
          (v) => (v === 'inherit' ? 'Player’s own' : pretty(v)),
        ),
      ),
    );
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
    const reward = select(
      'Reward',
      ['title', 'crown', 'pack'] as const,
      this.p.reward,
      (v) => {
        this.p.reward = v;
        this.tryReward = v !== 'title';
        this.save();
        showReward();
      },
      (v) => (v === 'pack' ? 'Backpack' : pretty(v)),
    );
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
    if (this.tab === 'Code') this.code();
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
      tool(Expand, 'Expand preview', () => this.open('Game')),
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
          hint(template.name + '  ·  ' + p.count + ' ' + template.target + '  ·  ' + themes[p.theme].name),
        ),
        h(
          'div.studio-row',
          {},
          tool(MapIcon, 'Edit game', () => this.open('Game'), 'Edit game'),
          tool(Shirt, 'Edit outfit', () => this.open('Outfit'), 'Edit outfit'),
        ),
        warning,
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
        this.message.textContent = 'Try a hunt, parkour, race or rover course. Add a theme, count or clothing colour.';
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
    const suggestions = ['Sunset parkour', 'Meadow hunt', '12 gates at night', 'Rover relay'].map((idea) =>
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
