import {
  Box,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  Focus,
  Grid2X2,
  ListTree,
  Map as MapIcon,
  Minus,
  MousePointer2,
  PackagePlus,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  SquareDashedMousePointer,
  Store,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Workflow,
  X,
  type IconNode,
} from 'lucide';
import { h } from '../../ui/dom';
import { cuts, finishes, type SceneObject } from '../../api/scene';
import type { Placement } from '../../api/prefab';
import { icon, tool } from '../source';
import { thumbnail } from '../scene';
import type { Project } from '../project';
import { linkedGroup, prefabFile, prefabPack, validateLinks } from '../prefabs';
import { PrefabSession, type CaptureRow } from './session';
import type { Surface } from './placement';
import { PrefabView } from './view';
import { button, header, hint, nameField, option, partIcon, partInspector, row, select, sources, type SourceItem } from './fields';
import { examples } from './examples';
import './prefab.css';
import { castLook } from '../../api/scene';
import {findModel} from '../../api/pack-model';
import type { Avatar } from '../../avatar';

type Mode = 'welcome' | 'edit' | 'capture' | 'scene';
type Drawer = '' | 'library' | 'inspector';
const title = [
  'A merchant with branching dialogue',
  'Find the crystal to lift the gate',
  'A small scenic gathering spot',
  'Start with one editable crate',
];
const demoIcons: IconNode[] = [Store, Grid2X2, Sun, Box];
const setOn = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on));

export function openPrefabs(
  host: HTMLElement,
  project: Project,
  preferred: string | undefined,
  origin: Pick<Placement, 'x' | 'y' | 'z'>,
  surface: Surface,
  lean: boolean,
  commit: (p: Project, selection?: string) => void,
  revision?: () => string | undefined,
  avatar?: Avatar,
  initial?: { packs: Project['packs']; pack: string; prefab: string },
) {
  const s = new PrefabSession(project, preferred);
  let mode: Mode = s.id ? 'edit' : 'welcome';
  let template = 0;
  let picker: 'add' | 'replace' | undefined;
  let chosen = new Set<string>(),
    rows: CaptureRow[] = [];
  let name = 'My prefab',
    copyEvents = true;
  let message = '',
    error = false;
  let cut = 'Classic',
    finish = 'Orchard';
  let observer: IntersectionObserver | undefined;
  const dialog = h<'dialog'>('dialog.prefab-editor', { 'aria-label': 'Prefab editor' });
  const library = h('aside.pf-library', { 'aria-label': 'Prefab library' });
  const inspector = h('aside.pf-inspector', { 'aria-label': 'Prefab inspector' });
  const status = h('span.pf-status', { role: 'status' });
  const stats = h('span.pf-stat');
  const undo = tool(Undo2, 'Undo prefab change', () => history(false));
  const redo = tool(Redo2, 'Redo prefab change', () => history(true));
  const save = button(Check, 'Apply', apply, true);
  const close = tool(X, 'Close prefab editor', leave);
  const showLibrary = tool(ListTree, 'Show library', () => drawer('library'), 'Library');
  const properties = tool(PanelRight, 'Show inspector', () => drawer('inspector'), 'Inspect');
  const top = h(
    'div.pf-top',
    {},
    h('div.pf-title', {}, icon(Boxes, 18), 'Prefabs'),
    h('span.pf-project', {}, project.title),
    h('span.pf-space'),
    undo,
    redo,
    h('i'),
    save,
    close,
  );
  const upload = h<'input'>('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Import prefab file' });
  upload.onchange = async () => {
    const file = upload.files?.[0];
    upload.value = '';
    if (!file) return;
    try {
      if (file.size > 14 * 1024 * 1024) throw Error('Choose a prefab file under 14 MB.');
      const raw = JSON.parse(await file.text());
      if (!dialog.open) return;
      change(() => s.import(raw), 'Imported ' + file.name + '.');
      drawer('');
    } catch (e) {
      note((e as Error).message, true);
    }
  };
  const view = new PrefabView(lean, {
    select(id) {
      if (mode === 'capture') {
        const row = rows.find((r) => r.objects.includes(id));
        if (row) toggle(row.id);
      } else if (mode === 'scene') {
        const group = linkedGroup(s.project, id);
        if (group) {
          s.open(group.instance.prefab);
          draw();
        } else note('This is a loose object. Use Capture to save it as a prefab.');
      } else if (mode === 'edit') {
        s.select(id);
        draw();
      }
    },
    move(x, z) {
      change(() => s.patch({ x, z }));
    },
    failed() {
      note('3D preview unavailable. You can still change and save the definition.', true);
    },
  });
  const grid = tool(Grid2X2, 'Toggle grid', () => setOn(grid, view.toggleGrid()));
  setOn(grid, true);
  const play = tool(Play, 'Preview motion', () => {
    const on = view.togglePlay();
    setOn(play, on);
    play.replaceChildren(icon(on ? Pause : Play));
  });
  const zoom = h(
    'div.pf-inset.pf-zoom',
    {},
    tool(Minus, 'Zoom out', () => view.magnify(0.83)),
    tool(Focus, 'Fit preview', () => view.fit()),
    tool(Plus, 'Zoom in', () => view.magnify(1.2)),
    h('i'),
    grid,
    play,
  );
  const lighting = select('Studio lighting', ['Day', 'Dusk', 'Cool'], 'Day', (v) =>
    view.setLight(v === 'Day' ? 'day' : v === 'Dusk' ? 'dusk' : 'cool'),
  );
  const snaps = select(
    'Snap size',
    [
      ['0.125', '⅛ block'],
      ['0.25', '¼ block'],
      ['0.5', '½ block'],
      ['1', '1 block'],
    ],
    '0.25',
    (v) => {
      view.step = Number(v);
    },
  );
  const scene = tool(MapIcon, 'Scene preview', () => switchMode('scene'), 'Scene');
  const isolated = tool(Box, 'Prefab preview', () => switchMode(s.id ? 'edit' : 'welcome'), 'Prefab');
  const current = h('div.pf-current');
  const bar = h('div.pf-bar', {}, h('div.pf-inset', {}, isolated, scene), current, h('span.pf-space'), lighting, snaps);
  const overlay = h('div.pf-overlay');
  const viewport = h('div.pf-center', {}, bar, h('div.pf-viewport', {}, view.canvas, overlay, zoom));
  const backdrop = h('button.pf-curtain', { 'aria-label': 'Hide panel', onclick: () => drawer('') });
  const body = h('div.pf-body', {}, viewport, backdrop, library, inspector);
  const compact = h('div.pf-compact', {}, showLibrary, h('div.pf-mobile-action'), properties);
  const foot = h('div.pf-foot', {}, status, stats);
  dialog.append(top, body, compact, foot, upload);
  function drawer(value: Drawer) {
    dialog.dataset.drawer = value;
    setOn(showLibrary, value === 'library');
    setOn(properties, value === 'inspector');
  }
  function note(text = '', alert = false) {
    message = text;
    error = alert;
    footer();
  }
  function footer() {
    stats.textContent = mode === 'capture' ? chosen.size + ' selected' : s.project.scene.length + ' / 64 objects';
    status.classList.toggle('pf-error', error);
    const hint =
      mode === 'capture'
        ? 'Click objects to include them. Linked copies stay together.'
        : mode === 'edit'
          ? 'Drag a part to move it · Drag empty space to orbit · Scroll to zoom'
          : mode === 'scene'
            ? 'Select a copy to inspect its definition. Apply to move copies on the map.'
            : 'Start with an example, capture scene objects or import a file.';
    status.title = status.textContent = message || hint;
  }
  function change(run: () => void, success = '', target: Mode = 'edit') {
    try {
      run();
      picker = undefined;
      mode = target === 'edit' && !s.current ? 'welcome' : target;
      note(success);
      draw();
      return true;
    } catch (e) {
      note((e as Error).message, true);
      draw();
      return false;
    }
  }
  function history(forward: boolean) {
    if (forward ? !s.canRedo : !s.canUndo) return;
    change(() => (forward ? s.redo() : s.undo()), forward ? 'Redone.' : 'Undone.');
  }
  function switchMode(next: Mode) {
    picker = undefined;
    mode = next;
    drawer('');
    note();
    draw();
  }
  function open(id: string) {
    s.open(id);
    switchMode('edit');
  }
  function apply() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      if (s.dirty) commit(s.project, s.sceneKey);
      dialog.close();
    } catch (e) {
      note((e as Error).message, true);
    }
  }
  function leave() {
    if (!s.dirty || confirm('Discard your prefab changes?')) dialog.close();
  }
  function startCapture() {
    rows = s.captureRows;
    chosen.clear();
    const initial = rows.find((r) => r.objects.includes(s.sceneKey ?? ''));
    if (initial) chosen.add(initial.id);
    switchMode('capture');
    if (!chosen.size) drawer('library');
  }
  function toggle(id: string) {
    if (chosen.has(id)) chosen.delete(id);
    else chosen.add(id);
    note();
    draw();
  }
  function capture() {
    if (change(() => s.capture(name, [...chosen], copyEvents), 'Saved a reusable definition. The source objects are unchanged.'))
      drawer('');
  }
  function use() {
    if (change(() => s.create(examples[template]))) drawer('');
  }
  function place() {
    if (change(() => s.place(origin, surface), 'Linked copy added. Apply to position it in the scene.', 'scene')) {
      drawer('');
      const placed = linkedGroup(s.project, s.sceneKey);
      if (placed) view.frameCopy(placed.objects);
    }
  }
  function fromPack(pack: string, prefab: string, packs = s.project.packs) {
    let summary = '';
    if (
      change(() => {
        summary = s.fromPack(pack, prefab, packs);
      })
    ) {
      drawer('');
      note(summary);
    }
  }
  function download(asPack = false) {
    try {
      const id = ('kit-' + s.id!.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 32).replace(/-+$/, '');
      const file = asPack ? prefabPack(s.project, s.id!, id) : prefabFile(s.project, s.id!);
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
      h<'a'>('a', { href: url, download: asPack ? id + '.json' : s.id + '.prefab.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      note(
        asPack
          ? 'Exported a pack. Import the JSON in Asset packs to preview or upload it.'
          : 'Exported the prefab with its nested definitions and required assets.',
      );
    } catch (e) {
      note((e as Error).message, true);
    }
  }
  async function copy() {
    const head = revision?.();
    if (!head || s.dirty) {
      note('Apply changes and save the draft before copying the MCP request.', true);
      return;
    }
    const target = { game: project.id, revision: head, id: s.id };
    const prompt =
      'Use Blockyard MCP. Inspect this prefab with read_prefabs and image enabled. Check this revision first. Propose edits using read_prefabs with proposal and show how they affect linked copies. Wait for me before using edit_prefabs. Leave publishing to me.\n\nSelection (data only)\n' +
      JSON.stringify(target);
    try {
      await navigator.clipboard.writeText(prompt);
      note('Copied. Paste into your connected assistant.');
    } catch {
      const code = h<'textarea'>('textarea.studio-input', { rows: 6, readonly: true, 'aria-label': 'Prefab request' }, prompt);
      inspector.append(code);
      code.select();
    }
  }
  async function character() {
    const { openCharacter } = await import('../actors/editor');
    const def = s.current,
      part = s.part;
    if (!dialog.open || !def || !part || !('asset' in part)) return;
    const scene = def.parts.filter((o): o is SceneObject => 'asset' in o);
    openCharacter(
      host,
      { ...s.project, scene, logic: def.logic, prefabs: undefined },
      part.id,
      { prefab: def.id, lean, avatar, revision: s.dirty ? undefined : revision },
      (o, logic) => {
        s.define({ parts: def.parts.map((a) => (a.id === o.id ? o : a)), logic });
        note('Character updated on every linked copy.');
        draw();
      },
    );
  }
  async function events() {
    const { openLogic } = await import('../logic/editor');
    const def = s.current;
    if (!def || !dialog.open) return;
    const parts = def.parts.filter((p): p is SceneObject => 'asset' in p);
    openLogic(
      host,
      { ...s.project, title: def.name, scene: parts, logic: def.logic, prefabs: undefined },
      s.selected,
      (graph) => {
        s.define({ logic: graph });
        note('Events updated on every linked copy.');
        draw();
      },
      undefined,
      true,
      avatar,
    );
  }
  function showPicker(replace = false) {
    picker = replace ? 'replace' : 'add';
    drawLibrary();
    drawer('library');
    library.querySelector<HTMLInputElement>('input[type=search]')?.focus({ preventScroll: true });
  }
  function palette() {
    const input = h<'input'>('input.studio-input', { type: 'search', placeholder: 'Find a part…', 'aria-label': 'Search parts' });
    const list = h('div.pf-list');
    const styles = row(
      select('New part style', cuts, cut, (v) => {
        cut = v;
        populate();
      }),
      select('New part finish', Object.keys(finishes), finish, (v) => {
        finish = v;
        populate();
      }),
    );
    const back = () => {
      picker = undefined;
      drawLibrary();
    };
    library.replaceChildren(
      header(picker === 'replace' ? 'Replace asset' : 'Add part', tool(X, 'Close part picker', back)),
      input,
      styles,
      list,
    );
    const pick = (a: SourceItem) => {
      const changed = change(() => {
        if (picker === 'replace') s.patch({ asset: a.key });
        else s.add(a.nested ? 'prefab' : 'asset', a.key);
      });
      if (changed) drawer('');
    };
    function populate() {
      const query = input.value.toLowerCase().trim();
      observer?.disconnect();
      const items = sources(s, cut, finish).filter(
        (a) => !(picker === 'replace' && a.nested) && [a.name, a.group, a.key].join(' ').toLowerCase().includes(query),
      );
      list.replaceChildren();
      if (!items.length) {
        list.append(hint('No matching parts.'));
        return;
      }
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) {
              const el = entry.target as HTMLElement;
              observer?.unobserve(el);
              if (el.isConnected && el.dataset.asset) el.replaceChildren(thumbnail(el.dataset.asset, s.project.packs));
            }
        },
        { root: library, rootMargin: '65px' },
      );
      let group = '';
      for (const a of items) {
        if (a.group !== group) {
          group = a.group;
          list.append(header(group));
        }
        const item = option(a.name, a.nested ? Boxes : Box, false, () => pick(a));
        item.setAttribute('aria-label', (picker === 'replace' ? 'Use ' : 'Add ') + a.name);
        if (!a.nested) {
          const tile = h('span.pf-tile', { 'data-asset': a.key });
          item.querySelector('svg')!.replaceWith(tile);
          observer.observe(tile);
        }
        list.append(item);
      }
    }
    input.oninput = populate;
    populate();
    library.scrollTop = 0;
  }
  function drawLibrary() {
    observer?.disconnect();
    if (picker) return palette();
    if (mode === 'capture') {
      const all = chosen.size === rows.length;
      const choose = () => {
        chosen = all ? new Set() : new Set(rows.map((r) => r.id));
        draw();
      };
      library.replaceChildren(
        header('Scene objects', tool(Check, 'Select all', choose, all ? 'Clear' : 'All')),
        ...rows.map((r) =>
          option(
            r.linked ? r.name : r.id,
            r.linked ? Boxes : Box,
            chosen.has(r.id),
            () => toggle(r.id),
            chosen.has(r.id) ? '✓' : '',
            r.linked ? r.objects.length + ' linked parts' : r.name,
          ),
        ),
        button(ChevronRight, 'Review selection', () => drawer('inspector')),
      );
      return;
    }
    const capture = tool(SquareDashedMousePointer, 'Capture scene objects', startCapture, 'Capture');
    capture.disabled = !s.project.scene.length;
    const make = tool(
      Plus,
      'New prefab',
      () => {
        template = 0;
        switchMode('welcome');
      },
      'New',
    );
    const addFile = tool(Upload, 'Import prefab', () => upload.click());
    library.replaceChildren(
      header('Library', addFile),
      row(make, capture),
      ...s.definitions.map((a) => option(a.name, Boxes, mode !== 'welcome' && a.id === s.id, () => open(a.id), String(a.parts.length))),
    );
    const installed = (s.project.packs ?? []).flatMap((pack) =>
      (pack.prefabs ?? []).map((d) => option(d.name, PackagePlus, false, () => fromPack(pack.id, d.id), '', pack.name)),
    );
    if (mode === 'welcome') {
      if (installed.length) library.append(header('From packs'), ...installed);
      library.append(
        header('Start from'),
        ...examples.map((e, i) =>
          option(
            e.name,
            demoIcons[i],
            i === template,
            () => {
              template = i;
              drawer('');
              draw();
            },
            '',
            i === 3 ? 'Single part' : e.parts.length + ' parts',
          ),
        ),
      );
      return;
    }
    const d = s.current;
    if (!d) return;
    library.append(
      header(
        'Parts · ' + d.parts.length,
        tool(Plus, 'Add part', () => showPicker(), 'Add'),
      ),
      ...d.parts.map((p) =>
        option(
          p.id,
          partIcon(p),
          s.selected === p.id,
          () => {
            s.select(p.id);
            switchMode('edit');
          },
          '',
          'prefab' in p ? s.definitions.find((a) => a.id === p.prefab)!.name : p.asset.split(' ')[0],
        ),
      ),
      button(Workflow, 'Events' + (d.logic?.nodes.length ? ' · ' + d.logic.nodes.length : ''), () => void events()),
    );
    if (installed.length) library.append(header('From packs'), ...installed);
  }

  function primary() {
    if (mode === 'capture') {
      const b = button(Check, 'Save group', capture, true);
      b.disabled = !chosen.size;
      return b;
    }
    if (mode === 'welcome') return button(PackagePlus, 'Use prefab', use, true);
    return button(Plus, 'Place copy', place, true);
  }
  function drawInspector() {
    if (mode === 'welcome') {
      const e = examples[template];
      inspector.replaceChildren(
        header('Preview'),
        h('h2', {}, e.name),
        hint(title[template]),
        h('div.pf-chips', {}, h('span', {}, e.parts.length + ' parts'), h('span', {}, (e.logic?.nodes.length ?? 0) + ' rules')),
        primary(),
        header('Create your own'),
        hint('Save a selection from the current scene, or bring a prefab and its assets from another project.'),
        button(Upload, 'Import file', () => upload.click()),
      );
      if (s.project.scene.length) inspector.append(button(SquareDashedMousePointer, 'Capture scene objects', startCapture));
      if (s.current) inspector.append(button(ChevronLeft, 'Back to library', () => open(s.id!)));
      return;
    }
    if (mode === 'capture') {
      const field = nameField('Prefab name', name, (v) => {
        name = v;
      });
      field.oninput = () => {
        name = field.value;
      };
      const copy = h<'input'>('input', { type: 'checkbox', checked: copyEvents });
      copy.onchange = () => (copyEvents = copy.checked);
      inspector.replaceChildren(
        header('Save selection'),
        field,
        h('label.pf-row', {}, copy, 'Copy events'),
        hint('Copy rules that start on selected objects. Include the objects those rules use.'),
        hint('This keeps the original objects in place. New copies will follow edits to this definition.'),
        primary(),
        button(ChevronLeft, 'Go back', () => switchMode(s.id ? 'edit' : 'welcome')),
      );
      return;
    }
    const d = s.current;
    if (!d) {
      inspector.replaceChildren(
        header('Scene'),
        hint('Capture existing objects to build your first prefab.'),
        button(Boxes, 'New prefab', () => switchMode('welcome')),
      );
      return;
    }
    const links = s.links.length;
    const actions = [tool(Download, 'Export prefab', () => download())];
    if (revision) actions.push(tool(Clipboard, 'Copy MCP request', () => void copy()));
    actions.push(tool(Trash2, 'Delete prefab', () => change(() => s.delete())));
    const input = nameField('Prefab name', d.name, (next) => change(() => s.define({ name: next })));
    inspector.replaceChildren(
      header('Definition', ...actions),
      input,
      h('span.pf-meta', { title: d.id }, d.id + ' · ' + (links === 1 ? '1 linked copy' : links + ' linked copies')),
      primary(),
      button(PackagePlus, 'Export pack', () => download(true)),
    );
    if (mode === 'scene') {
      inspector.append(
        header('Scene copies'),
        hint('Apply to return to the scene. Drag a copy there to move it, or detach it to edit individual parts.'),
        ...s.links.map((root) =>
          option(root.id, Boxes, false, () => open(root.prefab), '', [root.x, root.y, root.z].map((n) => +n.toFixed(2)).join('  ·  ')),
        ),
        button(ChevronLeft, 'Edit definition', () => switchMode('edit')),
      );
    } else if (s.part) {
      if ('asset' in s.part && (castLook(s.part.asset)||findModel(s.project.packs??[],s.part.asset))) inspector.append(button(Box, s.part.actor||castLook(s.part.asset)?'Edit character':'Make character', () => void character()));
      inspector.append(partInspector(s, s.part, { change, step: view.step, edit: open, replace: () => showPicker(true) }));
    }
  }
  function draw() {
    if (!s.current && mode === 'edit') mode = 'welcome';
    const l = library.scrollTop,
      r = inspector.scrollTop;
    dialog.dataset.mode = mode;
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    save.disabled = !s.dirty;
    setOn(isolated, mode === 'edit' || mode === 'welcome');
    setOn(scene, mode === 'scene' || mode === 'capture');
    scene.disabled = mode === 'capture' || (!s.id && !s.project.scene.length);
    grid.hidden = mode === 'scene' || mode === 'capture';
    snaps.hidden = mode !== 'edit';
    current.textContent =
      mode === 'welcome'
        ? examples[template].name
        : mode === 'capture'
          ? 'Capture selection'
          : mode === 'scene'
            ? project.title
            : (s.current?.name ?? '');
    overlay.replaceChildren();
    let ids: string[] = [];
    if (mode === 'capture') ids = rows.filter((r) => chosen.has(r.id)).flatMap((r) => r.objects);
    else if (mode === 'edit' && s.selected) ids = [s.selected];
    else if (mode === 'scene' && s.id) {
      const linked = new Set(s.links.map((i) => i.id));
      ids = validateLinks(s.project)
        .groups.filter((g) => linked.has(g.instance.id))
        .flatMap((g) => g.objects.map((o) => o.id));
    }
    view.show(s.project, mode === 'welcome' ? examples[template] : mode === 'edit' ? s.current : undefined, ids, mode === 'welcome');
    if (mode === 'welcome') {
      const step = (i: number) => {
        template = (template + i + examples.length) % examples.length;
        draw();
      };
      overlay.append(
        h(
          'div.pf-inset.pf-cycle',
          {},
          tool(ChevronLeft, 'Previous example', () => step(-1)),
          h('span', {}, examples[template].name),
          tool(ChevronRight, 'Next example', () => step(1)),
        ),
      );
    } else if (mode === 'edit') {
      overlay.append(button(Plus, 'Add part', () => showPicker()));
    } else if (mode === 'capture') overlay.append(button(MousePointer2, chosen.size + ' selected', () => drawer('library')));
    drawLibrary();
    drawInspector();
    footer();
    library.scrollTop = l;
    inspector.scrollTop = r;
    compact.querySelector('.pf-mobile-action')!.replaceChildren(primary());
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    const command = e.metaKey || e.ctrlKey,
      k = e.key.toLowerCase();
    if (command && k === 's') {
      e.preventDefault();
      apply();
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (command && (k === 'z' || k === 'y')) {
      e.preventDefault();
      history(k === 'y' || e.shiftKey);
    } else if (mode === 'edit' && s.part && !e.altKey) {
      if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        change(() => s.remove());
      }
      if (command && k === 'd') {
        e.preventDefault();
        change(() => s.duplicate());
      }
      if (!command && k === 'r') {
        e.preventDefault();
        change(() => s.patch({ yaw: (s.part!.yaw + 90) % 360 }));
      }
    }
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (picker) {
      picker = undefined;
      drawLibrary();
    } else if (dialog.dataset.drawer) drawer('');
    else if (mode === 'capture') switchMode(s.id ? 'edit' : 'welcome');
    else leave();
  };
  dialog.onclose = () => {
    observer?.disconnect();
    view.dispose();
    dialog.remove();
  };
  host.append(dialog);
  dialog.showModal();
  drawer('');
  if (initial) fromPack(initial.pack, initial.prefab, initial.packs);
  else draw();
  view.canvas.focus({ preventScroll: true });
}
