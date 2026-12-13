import { Box, Check, ChevronLeft, ChevronRight, Eye, Flag, Focus, Map as MapIcon, Redo2, RotateCcw, Route, Undo2, X } from 'lucide';
import { coursePoints, paintRoles, type CoursePatch, type CoursePoint, type CourseOptions } from '../art/courses/options';
import { courseColors } from '../art/courses/paint';
import { coursePlan } from '../art/courses/plan';
import { h } from '../ui/dom';
import { changeCourse } from './course';
import { templates, themes, type Project } from './project';
import { icon, tool } from './source';
import { mapModel, type Stage } from './stage';
import './course-editor.css';

const label = (text: string, field: HTMLElement) => h('label.cr-field', {}, h('span', {}, text), field);
const choice = (pairs: [string, string][]) => h<'select'>('select', {}, ...pairs.map(([value, name]) => h('option', { value }, name)));
const hex = (v: number) => '#' + v.toString(16).padStart(6, '0');
const routeLabel = { hunt: 'Heart', jumps: 'Landing', sprint: 'Gate', rover: 'Pad' } as const;
const colors = {
  paint: 'Paint',
  ink: 'Ink',
  hull: 'Base',
  light: 'Light',
  gold: 'Gold',
  edge: 'Edge',
  tile: 'Tile',
  stone: 'Stone',
  field: 'Grass',
  leaf: 'Leaf',
  bloom: 'Flower',
};

/** Isolate edits until Apply. The surrounding scene session still owns the revision
 * and the save, so a failed or stale update can never replace the remote draft. */
export function openCourse(host: HTMLDialogElement, project: Project, lean: boolean, apply: (next: Project) => void) {
  const kind = project.template;
  if (kind === 'isles' || kind === 'world' || project.courseVersion !== 2) return;
  const track = kind === 'jumps' || kind === 'sprint';
  const objective = routeLabel[kind];
  const history: Project[] = [];
  const future: Project[] = [];
  let current = project,
    selected = 0,
    angled = false,
    horizontal = false,
    focused = false;
  let stage: Stage | undefined;
  let frame = 0;
  let centre: CoursePoint = { x: 0, z: 0 };
  let points: CoursePoint[] = [];
  let drag: { id: number; target: HTMLElement; x: number; z: number; tile: CoursePoint; canDrop: boolean } | undefined;
  const dialog = h<'dialog'>('dialog.course-editor', { 'aria-label': 'Course designer' });
  const canvas = h<'canvas'>('canvas', { 'aria-hidden': 'true' });
  const pins = h('div.cr-pins');
  const start = h('div.cr-start', { title: 'Start · X 0, Z 0' }, icon(Flag, 13));
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  path.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(path.namespaceURI!, 'polyline');
  path.append(line);
  const preview = h('div.cr-preview', {}, canvas, path, pins, start);
  const note = h('div.cr-note', { role: 'status' });
  const hint = () =>
    track ? 'Drag a marker across its lane, or use the arrow keys.' : 'Drag a marker or use the arrow keys to move it one tile.';
  const message = (text = hint(), bad = false) => {
    note.textContent = text;
    note.classList.toggle('cr-error', bad);
  };
  const undo = tool(Undo2, 'Undo course change', () => recall(history, future));
  const redo = tool(Redo2, 'Redo course change', () => recall(future, history));
  const map = tool(MapIcon, 'Top down', () => view(false), 'Map');
  const iso = tool(Box, 'Angled view', () => view(true), '3D');
  const focus = tool(Focus, 'Focus on selected point', () => {
    focused = !focused;
    focus.setAttribute('aria-pressed', String(focused));
    invalidate();
  });
  focus.setAttribute('aria-pressed', 'false');
  const eye = tool(Eye, 'Show markers', () => {
    pins.hidden = !pins.hidden;
    start.hidden = pins.hidden;
    path.style.visibility = pins.hidden ? 'hidden' : '';
    eye.setAttribute('aria-pressed', String(!pins.hidden));
    message(pins.hidden ? 'Markers hidden. Turn them back on to drag objectives.' : hint());
  });
  eye.setAttribute('aria-pressed', 'true');
  const close = tool(X, 'Close course designer', () => dialog.close());
  const save = h<'button'>(
    'button.studio-button.primary',
    {
      type: 'button',
      onclick: () => {
        if (drag) return;
        try {
          apply(current);
          dialog.close();
        } catch (e) {
          message((e as Error).message, true);
        }
      },
    },
    icon(Check, 14),
    'Apply',
  );
  const title = h('div.cr-title', {}, icon(Route, 17), h('strong', {}, 'Course designer'), h('span', {}, templates[kind].name));
  const toolbar = h('div.cr-toolbar', {}, title, undo, redo, h('div.cr-divider'), close, save);

  const x = h<'input'>('input', { type: 'number', step: 1, 'aria-label': 'Tile X' });
  const z = h<'input'>('input', { type: 'number', step: 1, 'aria-label': 'Tile Z', disabled: track });
  const active = h('strong');
  const previous = tool(ChevronLeft, 'Previous point', () => pick((selected + points.length - 1) % points.length));
  const next = tool(ChevronRight, 'Next point', () => pick((selected + 1) % points.length));
  const count = choice(Array.from({ length: 13 }, (_, i) => [String(i + 4), i + 4 + ' ' + templates[kind].target]));
  const original = tool(RotateCcw, 'Reset route', () => patch({ points: null }), 'Reset route');
  const notice = h('p', {}, 'Changing the count generates a new route. Undo restores your edits.');
  const route = h(
    'div.cr-group',
    {},
    h('div.cr-group-head', {}, active, previous, next),
    h('div.cr-row', {}, label('Tile X', x), label('Tile Z', z)),
    h('div.cr-row', {}, count, original),
    notice,
  );
  count.setAttribute('aria-label', 'Course length');
  x.onchange = z.onchange = () => move({ x: x.valueAsNumber, z: z.valueAsNumber });
  count.onchange = () => patch({ count: Number(count.value) });

  const theme = choice(Object.entries(themes).map(([k, v]) => [k, v.name]));
  theme.setAttribute('aria-label', 'Theme');
  theme.onchange = () => patch({ theme: theme.value as Project['theme'] });
  const scenery = choice([
    ['full', 'Full'],
    ['course', 'Course only'],
    ['none', 'Tiles only'],
  ]);
  scenery.setAttribute('aria-label', 'Scenery');
  scenery.onchange = () => patch({ scenery: scenery.value as CourseOptions['scenery'] });
  const time = h<'input'>('input', { type: 'range', min: 0, max: 1439, step: 1, 'aria-label': 'Time of day' });
  const clock = h('output');
  const auto = tool(RotateCcw, 'Reset time of day', () => patch({ time: null }));
  const timeLabel = (minutes: number) =>
    (clock.textContent = [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':'));
  time.oninput = () => {
    timeLabel(time.valueAsNumber);
    invalidate();
  };
  time.onchange = () => patch({ time: time.valueAsNumber / 1440 });
  const look = h(
    'div.cr-group',
    {},
    h('div.cr-group-head', {}, h('strong', {}, 'Environment')),
    h('div.cr-row', {}, label('Theme', theme), label('Scenery', scenery)),
    h('div.cr-group-head.cr-time', {}, h('span', {}, 'Time of day'), clock, auto),
    time,
  );
  const clear = tool(RotateCcw, 'Reset palette', () => patch({ palette: null }), 'Reset');
  const swatches = paintRoles.map((role) => {
    const input = h<'input'>('input', { type: 'color', 'aria-label': colors[role] + ' colour' });
    input.onchange = () => patch({ palette: { ...current.course?.palette, [role]: input.value } });
    return { role, input, node: h('label', {}, input, colors[role]) };
  });
  const palette = h(
    'div.cr-group',
    {},
    h('div.cr-group-head', {}, h('strong', {}, 'Palette'), clear),
    h('div.cr-swatches', {}, ...swatches.map((s) => s.node)),
  );
  const panel = h('div.cr-panel', {}, route, look, palette);
  const views = h('div.cr-views', {}, map, iso, h('div.cr-divider'), focus, eye);
  const body = h('div.cr-body', {}, h('div.cr-map', {}, preview, views, note), panel);
  dialog.append(toolbar, body);
  const resizer = new ResizeObserver(() => invalidate());
  function view(v: boolean) {
    angled = v;
    map.setAttribute('aria-pressed', String(!v));
    iso.setAttribute('aria-pressed', String(v));
    invalidate();
  }
  function pick(i: number) {
    if (focused && !drag) invalidate();
    selected = i;
    active.textContent = objective + ' ' + (i + 1) + ' of ' + points.length;
    x.value = String(points[i].x);
    z.value = String(points[i].z);
    for (const [j, pin] of Array.from(pins.children).entries()) pin.setAttribute('aria-pressed', String(i === j));
    message();
  }
  function move(tile: CoursePoint) {
    if (tile.x === points[selected].x && tile.z === points[selected].z) {
      pick(selected);
      place();
      return;
    }
    patch({ points: points.map((p, i) => (i === selected ? tile : p)) });
  }
  function patch(p: CoursePatch) {
    if (drag) return;
    try {
      const updated = changeCourse(current, p);
      history.push(current);
      if (history.length > 80) history.shift();
      future.length = 0;
      sync(updated);
    } catch (e) {
      pick(selected);
      message((e as Error).message, true);
      place();
    }
  }
  function recall(from: Project[], to: Project[]) {
    if (!from.length || drag) return;
    to.push(current);
    sync(from.pop()!);
  }
  function sync(p: Project) {
    const rebuild =
      !stage ||
      current.count !== p.count ||
      current.theme !== p.theme ||
      JSON.stringify([current.course?.points, current.course?.palette, current.course?.scenery]) !==
        JSON.stringify([p.course?.points, p.course?.palette, p.course?.scenery]);
    current = p;
    const plan = coursePlan(kind as Exclude<Project['template'], 'isles'|'world'>, p.count, p.theme, p.course);
    points = coursePoints(plan.points);
    if (rebuild) {
      stage?.dispose();
      stage = mapModel(p, lean, invalidate);
    }
    const paints = courseColors(plan);
    for (const { input, role, node } of swatches) {
      input.value = hex(paints[role]);
      node.title = colors[role] + ' · ' + input.value;
      node.classList.toggle('custom', !!p.course?.palette?.[role]);
    }
    undo.disabled = !history.length;
    redo.disabled = !future.length;
    original.disabled = !p.course?.points;
    notice.hidden = !p.course?.points;
    clear.disabled = !p.course?.palette;
    count.value = String(p.count);
    theme.value = p.theme;
    scenery.value = p.course?.scenery ?? 'full';
    time.value = String(Math.min(1439, Math.round((p.course?.time ?? themes[p.theme].time) * 1440)));
    timeLabel(time.valueAsNumber);
    auto.disabled = p.course?.time === undefined;
    if (pins.children.length !== points.length) pins.replaceChildren(...points.map((_, i) => marker(i)));
    pick(Math.min(selected, p.count - 1));
    invalidate();
  }

  function marker(i: number) {
    const pin = h<'button'>('button.cr-pin', { type: 'button', 'aria-label': objective + ' ' + (i + 1) }, String(i + 1));
    pin.onfocus = () => {
      if (!drag) pick(i);
    };
    pin.onclick = () => {
      if (selected !== i && !drag) pick(i);
    };
    pin.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return;
      const hit = stage?.pointer(e, canvas).plane(70);
      if (!hit) return;
      pick(i);
      pin.focus({ preventScroll: true });
      pin.setPointerCapture(e.pointerId);
      const tile = points[i];
      drag = { id: e.pointerId, target: pin, x: hit.x - tile.x, z: hit.z - tile.z, tile, canDrop: true };
      pin.classList.add('dragging');
    };
    pin.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId || drag.target !== pin) return;
      const hit = stage?.pointer(e, canvas).plane(70);
      if (!hit) return;
      const tile = { x: Math.round(hit.x - drag.x), z: track ? points[i].z : Math.round(hit.z - drag.z) };
      if (tile.x === drag.tile.x && tile.z === drag.tile.z) return;
      drag.tile = tile;
      x.value = String(tile.x);
      z.value = String(tile.z);
      try {
        changeCourse(current, { points: points.map((p, j) => (j === i ? tile : p)) });
        drag.canDrop = true;
        message(objective + ' ' + (i + 1) + ' · X ' + tile.x + '  Z ' + tile.z);
      } catch (e) {
        drag.canDrop = false;
        message((e as Error).message, true);
      }
      pin.classList.toggle('cr-invalid', !drag.canDrop);
      place();
    };
    const finish = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId || drag.target !== pin) return;
      const { tile } = drag;
      drag = undefined;
      pin.classList.remove('dragging', 'cr-invalid');
      if (e.type === 'pointerup') move(tile);
      else {
        pick(i);
        place();
      }
    };
    pin.onpointerup = pin.onpointercancel = pin.onlostpointercapture = finish;
    pin.onkeydown = (e) => {
      if (drag || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dz = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      if (track && (horizontal ? dx : dz)) {
        const step = horizontal ? dx : -dz;
        const j = Math.max(0, Math.min(points.length - 1, i + step));
        (pins.children[j] as HTMLElement).focus();
        return;
      }
      move({ x: points[i].x + (horizontal ? dz : dx), z: points[i].z + (track ? 0 : dz) });
    };
    return pin;
  }

  function place() {
    if (!stage) return;
    const position = (pin: HTMLElement, point: CoursePoint) => {
      const v = stage!.projectTile(point.x, point.z);
      pin.style.left = v.left * 100 + '%';
      pin.style.top = v.top * 100 + '%';
      return v.left * canvas.clientWidth + ',' + v.top * canvas.clientHeight;
    };
    const route = [position(start, { x: 0, z: 0 })];
    points.forEach((p, i) => route.push(position(pins.children[i] as HTMLElement, drag && i === selected ? drag.tile : p)));
    line.setAttribute('points', kind === 'hunt' ? '' : route.join(' '));
  }
  function invalidate() {
    if (!frame && dialog.open) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!stage || !width || !height || !dialog.open) return;
    const scale = Math.min(devicePixelRatio, lean ? 1 : 2, (lean ? 920 : 1600) / Math.max(width, height));
    const w = Math.round(width * scale),
      ht = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== ht) {
      canvas.width = w;
      canvas.height = ht;
    }
    const ratio = w / ht;
    const length = (kind === 'jumps' ? 5 : 6) * points.length;
    const radius = kind === 'hunt' ? 12 : 14;
    horizontal = track && ratio >= 1;
    const yaw = (horizontal ? -Math.PI * 0.5 : 0) + (angled ? (track ? 0.52 : -0.52) : 0);
    const pitch = angled ? 0.83 : Math.PI / 2 - 0.0001;
    const halfWidth = track ? (horizontal ? length / 2 + 5 : kind === 'sprint' ? 11 : 8) : radius * (angled ? 1.25 : 1);
    const halfDepth = track ? (horizontal ? (kind === 'sprint' ? 12 : 8) : length / 2 + 6) : radius * (angled ? 1.22 : 1);
    const tilt = track && angled ? 0.52 : 0;
    const wide = halfWidth * Math.cos(tilt) + halfDepth * Math.sin(tilt);
    const deep = halfWidth * Math.sin(tilt) + halfDepth * Math.cos(tilt);
    const full = Math.max(wide / ratio, deep * Math.sin(pitch) + (angled ? 2.2 : 0));
    const fit = focused ? Math.min(full * 0.69, 6.2 / Math.min(ratio, 1)) : full;
    if (!drag) centre = focused ? points[selected] : { x: 0, z: track ? -length / 2 : -8 };
    const zoom = stage.frameTiles(centre.x, centre.z, fit, ratio);
    const t = time.valueAsNumber / 1440;
    const light = t < 0.22 || t > 0.79 ? 'cool' : t < 0.32 || t > 0.665 ? 'dusk' : 'day';
    preview.dataset.light = light;
    const tiles = ht / (2 * fit * scale);
    const size = Math.max(17, Math.min(31, track ? tiles * 3.65 : tiles * 1.3));
    preview.style.setProperty('--pin', Math.round(size) + 'px');
    stage.draw(canvas, yaw, pitch, zoom, light, 0.35);
    place();
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      if (e.shiftKey) redo.click();
      else undo.click();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save.click();
    }
  };
  const cancel = () => dialog.close();
  host.addEventListener('close', cancel, { once: true });
  dialog.onclose = () => {
    host.removeEventListener('close', cancel);
    resizer.disconnect();
    cancelAnimationFrame(frame);
    stage?.dispose();
    dialog.remove();
  };
  host.append(dialog);
  dialog.showModal();
  resizer.observe(preview);
  sync(project);
  view(false);
}
