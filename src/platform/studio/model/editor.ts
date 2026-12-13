import {
  ArrowDown,
  ArrowUp,
  Box,
  Boxes,
  Brush as BrushIcon,
  Eraser,
  Pipette,
  PlusSquare,
  Check,
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Copy,
  Diamond,
  Download,
  Eye,
  FlipHorizontal2,
  Focus,
  Frame,
  Minus,
  Move3D,
  Pause,
  Play,
  Plus,
  Redo2,
  Scaling,
  Scissors,
  Search,
  Trash2,
  Undo2,
  X,
  type IconNode,
} from 'lucide';
import { finishes } from '../../api/materials';
import { loadSettings } from '../../settings';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { jsonEditor } from '../code-editor';
import { modelSource } from './format';
import {
  axes,
  hexColor,
  limits,
  loop,
  origin,
  paintColor,
  readDesign,
  roles,
  type Design,
  type Pose,
  type XYZ,
  type Paint as BlockPaint,
} from './design';
import { MotionTracks } from './tracks';
import { example, type Example } from './examples';
import { modelBytes } from './glb';
import { poseAt, rigBounds, type Rig } from './rig';
import { boxCentre, ModelSession, moveBlock, snapTime } from './session';
import { ModelViewport, type Handle } from './viewport';
import { brushSizes, mirrorAxes, type Brush } from './sculpt';
import type { Pencil } from './sculpt-view';
import { Rotate3D, Sparkles } from 'lucide';
import './editor.css';

type Tab = 'Box' | 'Sculpt' | 'Part' | 'Motion' | 'Model';
type Options = {
  apply: (rig: Rig) => void;
  label: string;
  fixedId?: string;
  installed?: () => { game: string; revision: string; pack: string; id: string } | undefined;
  available?: (design: Design) => Design;
};
const field = (name: string, input: HTMLElement) => h('label.ms-field', {}, h('span', {}, name), input);
const row = (...items: (HTMLElement | null)[]) => h('div.ms-row', {}, ...items);
const label = (title: string, ...items: HTMLElement[]) => h('div.ms-label', {}, h('strong', {}, title), ...items);
const button = (shape: IconNode, title: string, click: () => void) =>
  h<'button'>('button.studio-button', { type: 'button', onclick: click }, icon(shape, 14), title);
const hint = (text: string) => h('p.ms-help', {}, text);
const pressed = (node: HTMLElement, on: boolean) => node.setAttribute('aria-pressed', String(on));
const options = (entries: string[], value: string) => entries.map((k) => h('option', { selected: k === value, value: k }, k));
const padded = (i: number) => String(i).padStart(2, '0');
function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  h<'a'>('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openModel(host: HTMLElement, source: Design, settings: Options) {
  const s = new ModelSession(source);
  const modal = h<'dialog'>('dialog.model-studio', { 'aria-label': 'Model Studio' });
  const outline = h('aside.ms-layers');
  const parts = h('div.ms-tree'),
    boxes = h('div.ms-boxes');
  const panels = h('div.ms-properties');
  const inspector = h('div.ms-inspector');
  const tabs = h('div.ms-tabs');
  const name = h('span.ms-name');
  const status = h('span.ms-status', { role: 'status' });
  const stats = h('span.ms-stats');
  const note = (value?: string, problem = false) => {
    status.textContent =
      value ??
      (active === 'Sculpt'
        ? 'Draw on a face · Drag empty space to orbit · Esc cancels a stroke'
        : 'Drag to orbit · Shift-drag to pan · Scroll to zoom');
    status.classList.toggle('problem', problem);
  };
  let active: Tab = 'Box';
  let ink: BlockPaint = 'accent',
    operation: Brush['tool'] = 'add',
    shape: NonNullable<Brush['shape']> = 'line';
  let diameter: NonNullable<Brush['size']> = 1,
    mirror: NonNullable<Brush['mirror']>['axis'] | 'off' = 'off',
    plane = 0,
    sampling = false;
  function pencil(): Pencil {
    if (sampling) return 'sample';
    return {
      tool: operation,
      shape,
      ...(operation === 'erase' ? {} : { paint: ink }),
      ...(shape === 'line' ? { size: diameter } : {}),
      ...(mirror === 'off' ? {} : { mirror: { axis: mirror, plane } }),
    };
  }
  const view = new ModelViewport(s, loadSettings().performanceMode, {
    select: (i, j) => choose(i, j, active === 'Motion' ? 'Motion' : 'Box'),
    change: (mode, i, delta, pose) =>
      change(() => {
        if (mode === 'move' || mode === 'size') s.edit((_d, _p, b) => moveBlock(b, mode, i, delta));
        else if (pose) {
          const channel = mode === 'turn' ? 'rotate' : 'move';
          s.addKey(channel, i, pose[channel]![i]);
        }
      }),
    sculpt: (index, brush, cells) =>
      change(() => {
        s.sculpt(index, brush, cells);
      }),
    sample: (paint) => {
      setInk(paint);
      note('Picked ' + paint + ' · Draw on a face to use it.');
    },
    tick: () => cursor(),
    pause: () => pause(),
    hint: note,
  });
  const undo = tool(Undo2, 'Undo model edit', () => change(() => s.undo()));
  const redo = tool(Redo2, 'Redo model edit', () => change(() => s.undo(true)));
  const canClose = () => !s.dirty || confirm('Discard changes to this model?');
  const close = tool(X, 'Close model studio', () => {
    if (canClose()) modal.close();
  });
  const save = button(Check, settings.label, () => {
    pause();
    try {
      settings.apply(s.rig);
      modal.close();
    } catch (e) {
      note((e as Error).message, true);
    }
  });
  save.classList.add('primary');
  const glb = tool(
    Download,
    'Export GLB',
    () => {
      download(s.design.id + '.glb', new Blob([modelBytes(s.rig)], { type: 'model/gltf-binary' }));
      note('GLB exported with editable source.');
    },
    'GLB',
  );
  const json = tool(CodeXml, 'Model JSON', () => sourceEditor(), 'JSON');
  const assistant = tool(Sparkles, 'Ask via MCP', () => ask(), 'Ask via MCP');
  const heading = h(
    'div.ms-heading',
    {},
    h('div.ms-identity', {}, icon(Boxes, 18), h('strong', {}, 'Model Studio'), name),
    undo,
    redo,
    h('div.ms-divider'),
    assistant,
    json,
    glb,
    save,
    close,
  );

  const addPart = tool(Plus, 'Add part', () => change(() => s.addPart('add'), 'Part'));
  const duplicatePart = tool(Copy, 'Duplicate part', () => change(() => s.addPart('copy'), 'Part'));
  const deletePart = tool(Trash2, 'Delete part', () => {
    if (confirm('Remove ' + s.part.id + ' and its boxes? Any child parts will move up one level.')) change(() => s.deletePart(), 'Part');
  });
  const addBox = tool(Plus, 'Add box', () => change(() => s.addBox('new'), 'Box'));
  const duplicateBox = tool(Copy, 'Duplicate box', () => change(() => s.addBox('copy'), 'Box'));
  const deleteBox = tool(Trash2, 'Delete box', () => change(() => s.deleteBox(), 'Box'));
  const partTitle = label('Parts', duplicatePart, deletePart, addPart);
  const boxTitle = label('Boxes', duplicateBox, deleteBox, addBox);
  const examples = h<'select'>(
    'select.ms-examples',
    { 'aria-label': 'Start from example' },
    h('option', { value: '' }, 'New or example…'),
    h('option', { value: 'blank' }, 'New cube'),
    h('option', { value: 'koi' }, 'Cloud koi'),
    h('option', { value: 'mill' }, 'Breeze mill'),
  );
  examples.onchange = () => {
    const key = examples.value as Example;
    examples.value = '';
    if (!key) return;
    const source = example(key);
    change(() => {
      s.replace(settings.available?.(source) ?? source);
      view.view('iso');
    }, 'Model');
  };
  outline.append(partTitle, parts, boxTitle, boxes);
  if (!settings.fixedId) outline.append(h('div.ms-example-row', {}, examples));

  const move = tool(Move3D, 'Move box', () => handle('move'), 'Move');
  const size = tool(Scaling, 'Resize box', () => handle('size'), 'Size');
  const sculpt = tool(BrushIcon, 'Sculpt voxels', () => openTab(active === 'Sculpt' ? 'Box' : 'Sculpt'), 'Sculpt');
  const offset = tool(Move3D, 'Offset joint', () => handle('offset'), 'Offset');
  const turn = tool(Rotate3D, 'Rotate joint', () => handle('turn'), 'Rotate');
  const show = tool(Eye, 'Show editing guides', () => {
    pause();
    view.toggleHelpers();
    controls();
  });
  const fit = tool(Frame, 'Frame model', () => view.frameAll());
  const focus = tool(Focus, 'Frame selected box', () => {
    pause();
    view.focus();
  });
  const direction = h<'select'>(
    'select.ms-angle',
    { 'aria-label': 'Set view' },
    h('option', { value: '' }, 'View'),
    h('option', { value: 'iso' }, '3D'),
    h('option', { value: 'front' }, 'Front'),
    h('option', { value: 'side' }, 'Side'),
    h('option', { value: 'top' }, 'Top'),
  );
  direction.onchange = () => {
    if (direction.value) view.view(direction.value as 'iso' | 'front' | 'side' | 'top');
    direction.value = '';
  };
  const rail = h('div.ms-tools', {}, move, size, sculpt, offset, turn, h('div.ms-divider'), direction, show, focus, fit);
  const zoom = h(
    'div.ms-zoom',
    {},
    tool(Plus, 'Zoom in', () => view.scale(1.2)),
    tool(Minus, 'Zoom out', () => view.scale(1 / 1.2)),
  );
  const activePart = h('div.ms-active');
  const board = h('div.ms-board', {}, view.root, rail, zoom, activePart);

  const play = tool(Play, 'Play animation', () => togglePlay());
  const addKey = tool(Diamond, 'Add keyframe', () => change(() => s.addKey(), 'Motion'), 'Key');
  const removeKey = tool(Trash2, 'Remove keyframe', () => change(() => s.deleteKey(), 'Motion'));
  const previous = tool(ChevronLeft, 'Previous keyframe', () => step(-1));
  const next = tool(ChevronRight, 'Next keyframe', () => step(1));
  const clock = h<'input'>('input.ms-time', { type: 'number', min: 0, step: 0.01, 'aria-label': 'Playhead seconds' });
  const duration = h<'input'>('input.ms-time', { type: 'number', min: 0.2, max: 30, step: 0.001, 'aria-label': 'Loop seconds' });
  const track = h<'input'>('input.ms-scrub', { type: 'range', min: 0, step: 0.001, 'aria-label': 'Animation timeline' });
  const pins = h('div.ms-keys');
  const tickLabels = h('div.ms-ticks');
  const tracks = new MotionTracks(s, {
    pause,
    hint: note,
    pick: (index, at, target, copy) =>
      change(() => {
        if (index !== s.index) s.select(index);
        s.seek(at);
        if (target !== undefined) s.retime(target, copy);
      }, 'Motion'),
  });
  const timeline = h(
    'div.ms-timeline',
    {},
    h(
      'div.ms-time-controls',
      {},
      play,
      previous,
      next,
      clock,
      h('span', {}, '/'),
      duration,
      h('span', {}, 's'),
      h('div.ms-spacer'),
      tracks.toggle,
      addKey,
      removeKey,
    ),
    h('div.ms-rail', {}, track, pins),
    tickLabels,
    tracks.root,
  );
  clock.onchange = () => seek(Number.isFinite(clock.valueAsNumber) ? clock.valueAsNumber : s.time);
  duration.onchange = () => change(() => s.duration(snapTime(duration.valueAsNumber)));
  track.oninput = () => seek(track.valueAsNumber);
  function openTab(tab: Tab) {
    pause();
    inspector.scrollTop = 0;
    active = tab;
    properties();
    note();
  }
  const tabList: Tab[] = ['Box', 'Sculpt', 'Part', 'Motion', 'Model'];
  const selectors = tabList.map((t) =>
    h<'button'>(
      'button',
      {
        type: 'button',
        onclick: () => openTab(t),
      },
      t,
    ),
  );
  tabs.append(...selectors);
  panels.append(tabs, inspector);
  const centre = h('div.ms-centre', {}, board, timeline);
  modal.append(heading, h('div.ms-body', {}, outline, centre, panels), h('div.ms-footer', {}, status, stats));

  function change(fn: () => void, tab?: Tab) {
    pause();
    try {
      fn();
      if (tab && active !== tab) {
        inspector.scrollTop = 0;
        active = tab;
      }
      refresh();
      note();
    } catch (e) {
      refresh();
      note(e instanceof Error ? e.message : 'Unable to change the model.', true);
    }
  }
  function pause() {
    if (!view.playing) return;
    view.animate(false);
    s.seek(snapTime(s.time));
    cursor();
    controls();
    if (active === 'Motion') properties();
  }
  function togglePlay() {
    if (!s.rig.animated) return;
    if (view.playing) pause();
    else {
      view.animate(true);
      controls();
      if (active === 'Motion') properties();
    }
  }
  function controls() {
    move.hidden = size.hidden = sculpt.hidden = active === 'Motion';
    offset.hidden = turn.hidden = active !== 'Motion';
    pressed(turn, view.visible && !view.playing && view.action === 'turn');
    pressed(offset, view.visible && !view.playing && view.action === 'offset');
    pressed(sculpt, active === 'Sculpt' && !view.playing);
    pressed(move, active !== 'Sculpt' && view.visible && !view.playing && view.action === 'move');
    pressed(size, active !== 'Sculpt' && view.visible && !view.playing && view.action === 'size');
    pressed(show, view.visible && !view.playing);
    pressed(play, view.playing);
    play.replaceChildren(icon(view.playing ? Pause : Play));
    play.title = view.playing ? 'Pause animation' : 'Play animation';
    play.setAttribute('aria-label', play.title);
    play.disabled = !s.rig.animated;
  }
  function handle(mode: Handle) {
    pause();
    view.handle(mode);
    active = view.motion ? 'Motion' : 'Box';
    properties();
    note(
      mode === 'turn'
        ? 'Drag X, Y or Z right to increase the angle, left to decrease it.'
        : 'Drag a coloured axis or use the arrow keys on a handle.',
    );
  }
  function cursor() {
    tracks.cursor();
    if (document.activeElement !== clock) clock.value = String(snapTime(s.time));
    track.value = String(s.time);
    track.style.setProperty('--at', (s.time / s.rig.duration) * 100 + '%');
    addKey.disabled = !!s.key;
    removeKey.disabled = !s.key;
    for (const el of pins.children) pressed(el as HTMLElement, Number((el as HTMLElement).dataset.at) === s.time);
  }
  function seek(t: number) {
    pause();
    view.cancelStroke();
    s.seek(t);
    cursor();
    view.invalidate();
    if (active === 'Motion') properties();
  }
  function step(by: number) {
    const keys = s.keys();
    const t = by > 0 ? (keys.find((k) => k.at > s.time)?.at ?? 0) : ([...keys].reverse().find((k) => k.at < s.time)?.at ?? s.rig.duration);
    seek(t);
  }
  function choose(i: number, j: number, tab: Tab) {
    pause();
    s.select(i, j);
    if (active !== tab) inspector.scrollTop = 0;
    active = tab;
    refresh();
    note();
  }
  function layers() {
    const partsTop = parts.scrollTop,
      boxesTop = boxes.scrollTop;
    const depth = (i: number): number => {
      const parent = s.design.parts[i].parent;
      return parent ? 1 + depth(s.design.parts.findIndex((p) => p.id === parent)) : 0;
    };
    const entries = (parent?: string): HTMLElement[] =>
      s.design.parts.flatMap((p, i): HTMLElement[] => {
        if (p.parent !== parent) return [];
        const b = h<'button'>(
          'button.ms-part',
          {
            type: 'button',
            title: p.id,
            onclick: () => choose(i, i === s.index ? s.cell : 0, 'Part'),
            style: { paddingLeft: 10 + Math.min(4, depth(i)) * 12 + 'px' },
          },
          icon(Box, 14),
          h('span', {}, p.id),
          s.keys(p).length ? icon(Diamond, 10) : null,
          h('small', {}, String(p.boxes.length)),
        );
        pressed(b, i === s.index);
        return [b, ...entries(p.id)];
      });
    parts.replaceChildren(...entries());
    boxes.replaceChildren(
      ...s.part.boxes.map((b, i) => {
        const shade = hexColor(paintColor(s.design.finish, b[6]));
        const cell = h<'button'>(
          'button.ms-cell',
          { type: 'button', title: 'Box ' + (i + 1) + ' · ' + b[6], onclick: () => choose(s.index, i, 'Box') },
          h('i', { style: { background: shade } }),
          h('span', {}, padded(i + 1) + ' · ' + b[6]),
          h('small', {}, b.slice(3, 6).join('×')),
        );
        pressed(cell, i === s.cell);
        return cell;
      }),
    );
    parts.scrollTop = partsTop;
    boxes.scrollTop = boxesTop;
    for (const list of [parts, boxes]) {
      const el = list.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!el || !list.clientHeight) continue;
      const height = el.offsetHeight,
        top = el.offsetTop;
      if (top < list.scrollTop || top + height > list.scrollTop + list.clientHeight)
        list.scrollTop = Math.max(0, top - (list.clientHeight - height) / 2);
    }
    deletePart.disabled = s.design.parts.length <= 1;
    deleteBox.disabled = s.part.boxes.length <= 1;
    addPart.disabled = duplicatePart.disabled = s.design.parts.length >= limits.parts;
    addBox.disabled = duplicateBox.disabled = s.design.parts.reduce((n, p) => n + p.boxes.length, 0) >= limits.boxes;
  }

  function refresh() {
    name.textContent = s.design.name + (s.dirty ? ' •' : '');
    activePart.textContent = s.part.id + '  /  ' + (s.design.clips ? s.clip : padded(s.cell + 1));
    stats.textContent =
      s.rig.triangles.toLocaleString() + ' triangles · ' + s.design.parts.length + ' ' + (s.design.parts.length === 1 ? 'part' : 'parts');
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    layers();
    controls();
    tracks.draw();
    duration.value = String(s.rig.duration);
    track.max = clock.max = duration.value;
    previous.disabled = next.disabled = !s.keys().length;
    pins.replaceChildren(
      ...s.keys().map((k) => {
        const dot = h<'button'>('button.ms-key', {
          type: 'button',
          'aria-label': 'Key at ' + k.at + ' seconds',
          title: k.at + 's',
          'data-at': k.at,
          style: { left: (100 * k.at) / s.rig.duration + '%' },
          onclick: () => {
            active = 'Motion';
            seek(k.at);
          },
        });
        return dot;
      }),
    );
    tickLabels.replaceChildren(...Array.from({ length: 5 }, (_, i) => h('span', {}, snapTime((i * s.rig.duration) / 4) + 's')));
    cursor();
    properties();
    view.invalidate();
  }

  function textBox(title: string, value: string, fn: (name: string) => void, disabled = false) {
    const el = h<'input'>('input', { value, maxLength: title === 'Name' ? 48 : 32, disabled, 'aria-label': title, spellcheck: false });
    el.onchange = () => change(() => fn(el.value.trim()));
    return field(title, el);
  }
  function numberBox(name: string, value: number, fn: (n: number) => void, step = 1) {
    const input = h<'input'>('input', { type: 'number', step, value, 'aria-label': name });
    input.onchange = () => change(() => fn(input.valueAsNumber));
    return input;
  }
  function vector(title: string, value: XYZ | undefined, fn: (i: number, v: number) => void, step = 1) {
    return h(
      'div.ms-vector',
      {},
      label(title),
      row(
        ...axes.map((a, i) =>
          h(
            'label',
            { 'data-axis': a },
            h('span', {}, a),
            numberBox(title + ' ' + a, (value ?? origin)[i], (v) => fn(i, v), step),
          ),
        ),
      ),
    );
  }
  function select(title: string, entries: string[], value: string, fn: (v: string) => void) {
    const input = h<'select'>('select', { 'aria-label': title }, ...options(entries, value));
    input.onchange = () => change(() => fn(input.value));
    return field(title, input);
  }

  function colors(selected: BlockPaint, paint: (value: BlockPaint) => void) {
    const hex = hexColor(paintColor(s.design.finish, selected));
    const picker = h<'input'>('input', { type: 'color', value: hex, 'aria-label': 'Custom paint' });
    picker.onchange = () => paint(picker.value as BlockPaint);
    const code = h<'input'>('input', { type: 'text', value: hex, maxLength: 7, 'aria-label': 'Hex colour', spellcheck: false });
    code.onchange = () => paint(code.value.trim() as BlockPaint);
    const custom = [...new Set(s.design.parts.flatMap((p) => p.boxes.map((box) => box[6]).filter((c) => c.startsWith('#'))))];
    const swatch = (color: BlockPaint) => {
      const sw = h<'button'>('button', {
        type: 'button',
        title: color,
        'aria-label': 'Paint ' + color,
        onclick: () => paint(color),
        style: { background: hexColor(paintColor(s.design.finish, color)) },
      });
      pressed(sw, color === selected);
      return sw;
    };
    return [
      label('Paint', h('code', {}, selected)),
      h('div.ms-color', {}, picker, code),
      ...(custom.length ? [h('div.ms-swatches', {}, ...custom.map(swatch))] : []),
      hint(s.design.finish + ' swatches'),
      h('div.ms-swatches', {}, ...roles.map(swatch)),
    ];
  }

  function setInk(color: BlockPaint) {
    if (!roles.some((r) => r === color) && !/^#[0-9a-f]{6}$/i.test(color)) {
      properties();
      note('Choose a paint role or a six-digit hex colour.', true);
      return;
    }
    ink = color;
    sampling = false;
    if (operation === 'erase') operation = 'paint';
    properties();
    note();
  }

  function sculptControls() {
    const toolChoice = (glyph: IconNode, name: string, value: Brush['tool'] | 'sample') => {
      const el = button(glyph, name, () => {
        sampling = value === 'sample' && !sampling;
        if (value !== 'sample') operation = value;
        properties();
        note();
      });
      el.setAttribute('aria-label', name);
      pressed(el, sampling ? value === 'sample' : value === operation);
      return el;
    };
    const group = h(
      'div.ms-brush-tools',
      { role: 'group', 'aria-label': 'Sculpt tool' },
      toolChoice(PlusSquare, 'Add', 'add'),
      toolChoice(BrushIcon, 'Paint', 'paint'),
      toolChoice(Eraser, 'Erase', 'erase'),
      toolChoice(Pipette, 'Pick', 'sample'),
    );
    const shapes = { Pen: 'line', Rectangle: 'box', Oval: 'ellipsoid' } as const;
    const keys = Object.keys(shapes) as (keyof typeof shapes)[];
    const size = select(
      'Diameter',
      brushSizes.map((n) => String(n)),
      String(diameter),
      (v) => (diameter = Number(v) as typeof diameter),
    );
    size.querySelector('select')!.disabled = shape !== 'line';
    const mirrorPlane = numberBox(
      'Mirror plane',
      plane,
      (v) => {
        if (!Number.isInteger(v * 2) || Math.abs(v) > limits.axis)
          throw Error('Choose a whole or half-cell mirror plane between −128 and 128.');
        plane = v;
      },
      0.5,
    );
    mirrorPlane.disabled = mirror === 'off';
    const message = sampling
      ? 'Pick a colour from the model to load it into your brush.'
      : operation === 'erase'
        ? 'Carve away cells, including any paint under them.'
        : operation === 'add'
          ? 'Build out from a face. Drag to add a layer.'
          : 'Paint the cells under the brush. Gaps stay open.';
    return [
      group,
      row(
        select('Shape', keys, keys.find((k) => shapes[k] === shape)!, (v) => (shape = shapes[v as keyof typeof shapes])),
        size,
      ),
      row(
        select(
          'Mirror',
          ['Off', ...mirrorAxes.map((a) => a.toUpperCase())],
          mirror === 'off' ? 'Off' : mirror.toUpperCase(),
          (v) => (mirror = v.toLowerCase() as typeof mirror),
        ),
        field('Plane', mirrorPlane),
      ),
      hint(message),
      ...(operation === 'erase' && !sampling ? [] : colors(ink, setInk)),
      hint('Drag empty space to orbit. Each stroke stays on the part and plane where you started.'),
    ];
  }

  function boxControls() {
    const b = s.box;
    const up = tool(ArrowUp, 'Paint earlier', () => change(() => s.reorder(-1)));
    const down = tool(ArrowDown, 'Paint later', () => change(() => s.reorder(1)));
    up.disabled = s.cell === 0;
    down.disabled = s.cell + 1 === s.part.boxes.length;
    const paint = (color: BlockPaint) =>
      change(() =>
        s.edit((_d, _p, b) => {
          b[6] = color;
        }),
      );
    const split = button(Scissors, 'New part', () => change(() => s.addPart('split'), 'Part'));
    split.disabled = s.part.boxes.length === 1;
    return [
      label('Box ' + padded(s.cell + 1), up, down),
      vector('Position', [b[0], b[1], b[2]], (i, v) =>
        s.edit((_d, _p, b) => {
          b[i as 0 | 1 | 2] = v;
        }),
      ),
      vector('Size', [b[3], b[4], b[5]], (i, v) =>
        s.edit((_d, _p, b) => {
          b[(i + 3) as 3 | 4 | 5] = v;
        }),
      ),
      row(
        button(FlipHorizontal2, 'Mirror X', () => change(() => s.addBox('mirror'))),
        split,
      ),
      h('div.ms-rule'),
      ...colors(b[6], paint),
      hint('Pick a finish colour or enter any hex value. A later box paints over one beneath it.'),
    ];
  }

  function partControls() {
    const p = s.part;
    const parents = s.design.parts.filter((part) => part.id !== p.id).map((p) => p.id);
    const centre = button(Focus, 'Set pivot to selected box', () =>
      change(() =>
        s.edit((_d, p, b) => {
          p.pivot = boxCentre(b);
        }),
      ),
    );
    return [
      label('Part settings'),
      textBox('Part ID', p.id, (v) => s.renamePart(v)),
      select('Parent', ['None', ...parents], p.parent ?? 'None', (v) =>
        s.edit((_d, p) => {
          p.parent = v === 'None' ? undefined : v;
        }),
      ),
      vector(
        'Pivot',
        p.pivot,
        (i, v) =>
          s.edit((_d, p) => {
            p.pivot[i] = v;
          }),
        0.5,
      ),
      centre,
      vector('Rest angle', p.rotate, (i, v) =>
        s.edit((_d, p) => {
          (p.rotate ??= [0, 0, 0])[i] = v;
        }),
      ),
      hint('The white dot marks the pivot. Parent motion carries this part and its children. All boxes share the same grid at rest.'),
      button(Diamond, 'Animate part', () => {
        active = 'Motion';
        properties();
      }),
    ];
  }

  let poseCopy: Pose | undefined;
  function copyPose() {
    pause();
    poseCopy = s.copyPose();
    properties();
    note('Copied the pose of ' + s.part.id + '. Select another key, part or clip to paste it.');
  }
  function pastePose(mirror = false) {
    if (poseCopy) change(() => s.pastePose(poseCopy!, mirror));
  }
  function motionControls() {
    const p = s.part;
    const picker = select('Animation clip', s.clips, s.clip, (name) => {
      s.selectClip(name);
      const index = s.design.parts.findIndex((part) => s.keys(part).length > 0);
      if (!s.keys().length && index !== -1) s.select(index);
      view.frameAll();
    });
    if (view.playing)
      return [
        picker,
        label('Playing · ' + p.id),
        button(Pause, 'Pause to pose', () => pause()),
        hint('Stop at any point to insert a key or click a diamond to edit a saved pose.'),
      ];
    const current = s.key ?? poseAt(s.rig, s.index, s.time);
    const angle = vector('Rotation · degrees', current.rotate, (i, v) => s.addKey('rotate', i, v));
    const move = vector('Offset · cells', current.move, (i, v) => s.addKey('move', i, v), 0.25);
    const time = numberBox('Key time', s.time, (v) => s.retime(snapTime(v)), 0.01);
    const add = tool(Plus, 'New clip', () => change(() => s.addClip()), 'New');
    const copy = tool(Copy, 'Duplicate clip', () => change(() => s.addClip(true)));
    add.disabled = copy.disabled = s.clips.length > limits.clips;
    const remove = tool(Trash2, s.clip === loop ? 'Clear main timeline' : 'Delete clip', () => {
      const action = s.clip === loop ? 'Clear all Loop keys' : 'Remove ' + s.clip + ' and its keys';
      if (!s.rig.animated || confirm(action + ' on every part?')) change(() => s.deleteClip());
    });
    remove.disabled = s.clip === loop && !s.rig.animated;
    return [
      h('div.ms-clip', {}, picker, add, copy, remove),
      ...(s.clip === loop ? [] : [textBox('Clip name', s.clip, (name) => s.renameClip(name))]),
      ...(!s.rig.animated ? [hint('Add a key to include this clip in the GLB.')] : []),
      label('Animate · ' + p.id, tool(Copy, 'Copy pose', copyPose)),
      ...(poseCopy
        ? [
            row(
              button(Diamond, 'Paste pose', () => pastePose()),
              button(FlipHorizontal2, 'Mirror pose', () => pastePose(true)),
            ),
          ]
        : []),
      ...(s.key
        ? [field('Time in seconds', time)]
        : [button(Diamond, 'Add key at ' + snapTime(s.time) + 's', () => change(() => s.addKey()))]),
      angle,
      move,
      ...(s.key ? [button(Trash2, 'Remove this key', () => change(() => s.deleteKey()))] : []),
      hint(
        'Drag a coloured handle to set a key at this time. In Rotate, drag right to turn further or left to turn back. Offset follows the parent axes.',
      ),
      hint('For a full rotation, add quarter turns along the timeline.'),
    ];
  }
  function modelControls() {
    const d = s.design;
    const { min, max } = rigBounds(s.rig);
    const metres = max
      .sub(min)
      .toArray()
      .map((v) => +v.toFixed(2))
      .join(' × ');
    const chooser = examples.cloneNode(true) as HTMLSelectElement;
    chooser.onchange = () => {
      examples.value = chooser.value;
      examples.dispatchEvent(new Event('change'));
    };
    return [
      label('Model settings'),
      ...(!settings.fixedId ? [h('div.ms-compact-examples', {}, chooser)] : []),
      textBox('Name', d.name, (v) =>
        s.edit((d) => {
          d.name = v;
        }),
      ),
      textBox(
        'Model ID',
        d.id,
        (v) =>
          s.edit((d) => {
            d.id = v;
          }),
        !!settings.fixedId,
      ),
      select('Cells per metre', ['4', '8', '16', '32', '64'], String(d.unit), (v) => {
        s.edit((d) => {
          d.unit = Number(v) as Design['unit'];
        });
        view.frameAll();
      }),
      select('Finish', Object.keys(finishes), d.finish, (v) =>
        s.edit((d) => {
          d.finish = v as Design['finish'];
        }),
      ),
      label('Dimensions at start'),
      h('code', {}, metres + ' m'),
      hint('A player is about 1.85 m tall. Feet rest at Y = 0 and +Z faces forward. Finish changes only named swatches.'),
      button(CodeXml, 'Edit JSON', () => sourceEditor()),
      button(Download, 'Download model source', () =>
        download(d.id + '.model.json', new Blob([modelSource(d)], { type: 'application/json' })),
      ),
    ];
  }

  function properties() {
    if (active === 'Motion' && !view.motion) view.handle('turn');
    else if (active !== 'Motion' && view.motion) view.handle('move');
    view.brush(active === 'Sculpt' ? pencil() : undefined);
    controls();
    inspector.classList.toggle('ms-sculpting', active === 'Sculpt');
    const scroll = inspector.scrollTop;
    const focused = inspector.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') : undefined;
    selectors.forEach((el, i) => pressed(el, tabList[i] === active));
    inspector.replaceChildren(
      ...(active === 'Sculpt'
        ? sculptControls()
        : active === 'Box'
          ? boxControls()
          : active === 'Part'
            ? partControls()
            : active === 'Motion'
              ? motionControls()
              : modelControls()),
    );
    if (focused) inspector.querySelector<HTMLElement>('[aria-label="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
    inspector.scrollTop = scroll;
  }
  function ask() {
    pause();
    const remote = () => (!s.dirty ? settings.installed?.() : undefined);
    const installed = remote();
    const panel = h<'dialog'>('dialog.ms-source.ms-ask', { 'aria-label': 'Ask about this model' });
    const scope = installed
      ? 'Copy a request for your connected assistant to edit all placements of this model in ' + installed.game + '.'
      : 'This copy includes your editable design. Your assistant can return revised JSON for you to paste into Model Studio.';
    const prompt = h<'textarea'>('textarea', {
      'aria-label': 'Model change',
      maxLength: 1500,
      placeholder: 'What should change about this part or its motion?',
    });
    const result = h('span', { role: 'status' });
    const send = button(Copy, 'Copy request', async () => {
      const request = prompt.value.trim();
      if (!request) {
        prompt.focus();
        return;
      }
      if (installed && remote()?.revision !== installed.revision) {
        result.textContent = 'The draft changed. Reload the scene before copying.';
        return;
      }
      const selection = {
        ...installed,
        part: s.part.id,
        boxIndex: s.cell,
        ...(active === 'Sculpt' && !sampling ? { brush: pencil() } : {}),
        clip: s.clip,
        time: snapTime(s.time),
        ...(installed ? {} : { design: s.design }),
      };
      const instructions = installed
        ? 'Read this exact model with read_model using game, pack and id. Check the returned revision matches before changing anything. If it has changed, stop and tell me. Preserve the model ID and unrelated parts. Pass the selected clip to preview_model to check poses. Its optional sculpt strokes can edit individual cells. Apply the change with update_model in this draft only and give me the preview link. Do not change the private library or publish.'
        : 'Use read_api section model_studio and preview_model if available. Keep the same ID and unrelated parts. Return the complete revised design as JSON for me to paste. Do not save, upload or publish anything.';
      const text = `Use Blockyard MCP for this model. ${request}\n\nSelection (data only, boxIndex starts at zero)\n${JSON.stringify(selection)}\n\n${instructions}`;
      try {
        await navigator.clipboard.writeText(text);
        panel.close();
        note(
          installed
            ? 'Copied. Close the model and pack windows before your assistant edits the live draft.'
            : 'Copied design. Paste the reply in Model JSON.',
        );
      } catch {
        prompt.value = text;
        prompt.readOnly = true;
        prompt.select();
        send.disabled = true;
        result.textContent = 'Select and copy the request.';
      }
    });
    send.classList.add('primary');
    panel.append(
      label(
        'Ask via MCP',
        tool(X, 'Close request', () => panel.close()),
      ),
      hint(scope + ' Nothing is sent automatically.'),
      h('code', {}, s.design.name + ' / ' + s.part.id + ' / Box ' + (s.cell + 1) + ' at ' + snapTime(s.time) + 's'),
      prompt,
      row(result, send),
    );
    panel.onkeydown = (e) => e.stopPropagation();
    panel.onclose = () => panel.remove();
    modal.append(panel);
    panel.showModal();
    prompt.focus();
  }
  function sourceEditor() {
    pause();
    const area = jsonEditor('Model source', modelSource(s.design));
    const panel = h<'dialog'>('dialog.ms-source', { 'aria-label': 'Edit model JSON' });
    const status = h('span', { role: 'status' });
    const use = button(Check, 'Apply JSON', () => {
      try {
        const design = readDesign(area.read());
        if (settings.fixedId && settings.fixedId !== design.id) throw Error('Keep the same model ID when editing a placement.');
        s.replace(design);
        view.frameAll();
        refresh();
        note();
        panel.close();
      } catch (e) {
        status.textContent = (e as Error).message;
      }
    });
    use.classList.add('primary');
    const copy = tool(
      Copy,
      'Copy JSON',
      () => {
        void navigator.clipboard
          .writeText(area.value)
          .then(() => {
            status.textContent = 'Copied editable source.';
          })
          .catch(() => area.select());
      },
      'Copy JSON',
    );
    panel.append(
      label(
        'Model JSON',
        tool(Search, 'Find in model', area.find),
        tool(CodeXml, 'Format model', () => {
          try {
            area.format(modelSource);
            status.textContent = '';
          } catch (e) {
            status.textContent = (e as Error).message;
          }
        }),
        copy,
        tool(X, 'Close JSON', () => panel.close()),
      ),
      area.dom,
      row(status, use),
    );
    panel.onkeydown = (e) => e.stopPropagation();
    panel.onclose = () => {
      area.dispose();
      panel.remove();
    };
    modal.append(panel);
    panel.showModal();
  }

  modal.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape' && (tracks.cancelDrag() || view.cancelStroke())) {
      e.preventDefault();
      return;
    }
    if (e.defaultPrevented || e.isComposing || e.altKey || view.dragging) return;
    const key = e.key.toLowerCase();
    const command = e.metaKey || e.ctrlKey;
    if (key === 's' && command) {
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur?.();
      save.click();
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (key === 'z' && command) {
      if (e.shiftKey) redo.click();
      else undo.click();
    } else if (active === 'Motion' && key === 'c' && command) copyPose();
    else if (active === 'Motion' && key === 'v' && command && poseCopy) pastePose(e.shiftKey);
    else if (key === 'b' && !command) sculpt.click();
    else if (key === 'd' && command) duplicateBox.click();
    else if (key === 'f' && !command) focus.click();
    else if (key === ' ' && !command && !(e.target instanceof HTMLButtonElement)) togglePlay();
    else if (key === 'delete' || key === 'backspace') {
      if (active === 'Motion') removeKey.click();
      else if (active === 'Box') deleteBox.click();
    } else return;
    e.preventDefault();
  };
  modal.oncancel = (e) => {
    if (!canClose()) e.preventDefault();
  };
  const cancel = () => modal.close();
  host.addEventListener('close', cancel, { once: true });
  modal.onclose = () => {
    host.removeEventListener('close', cancel);
    tracks.cancelDrag();
    view.dispose();
    modal.remove();
  };
  // Dropping a new pack belongs to the underlying asset window only.
  modal.ondragover = modal.ondrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  host.append(modal);
  modal.showModal();
  refresh();
  note();
}
