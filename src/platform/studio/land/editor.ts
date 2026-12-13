import {
  ArrowDown,
  ArrowUp,
  Box,
  Brush as Paint,
  Check,
  Circle,
  Clipboard,
  Dices,
  Eraser,
  Flag,
  Focus,
  Grid2X2,
  Hand,
  Map as MapIcon,
  Minus,
  MountainSnow,
  PanelRightOpen,
  PaintBucket,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trees,
  Undo2,
  Waves,
  X,
  type IconNode,
} from 'lucide';
import { h } from '../../ui/dom';
import { House, Pipette } from 'lucide';
import { landmarks, instruction } from './landmarks';
import { colorHex, landscapeColors, type LandTheme } from '../../art/landscape/paint';
import { backdropNames, groundKeys, highest, landscapes, lowest, surfaces, weatherNames, type LandKind } from '../../art/landscape/settings';
import { checkSpawn, generateGround, groundAt } from '../../art/landscape/plan';
import { siteAt } from '../../art/landscape/sites';
import { landscapePixels } from '../../art/landscape/map';
import { themes, type Project } from '../project';
import { icon, tool } from '../source';
import { field, hint, pick, slider, sub, toggle, value } from './fields';
import { LandView } from './view';
import { LandSession, type Tool } from './session';
import './terrain.css';

const tools: Record<Tool, [string, IconNode, string]> = {
  raise: ['Raise', ArrowUp, 'Lift the ground by one or more blocks.'],
  lower: ['Lower', ArrowDown, 'Dig down. Water fills the space below Y 63.'],
  level: ['Level', SlidersHorizontal, 'Flatten the area to a fixed height. Alt-click a tile to sample it.'],
  smooth: ['Smooth', Waves, 'Soften the edges of slopes.'],
  paint: ['Paint', PaintBucket, 'Lay a material and clear the plants. Alt-click to sample a surface.'],
  water: ['Water', Waves, 'Dig a pool with a sand bed three blocks below sea level.'],
  clear: ['Clear plants', Eraser, 'Remove trees and ground cover.'],
  restore: ['Restore', RotateCcw, 'Restore the original terrain and plants for this seed.'],
  site: ['Landmarks', House, 'Place and edit structures.'],
  sample: ['Sample', Pipette, 'Tap a tile to pin its coordinates, height and surface for editing or your local assistant.'],
  spawn: ['Spawn', Flag, 'Choose dry ground for players to arrive. The arrow shows their view direction.'],
  pan: ['Pan', Hand, 'Drag to move the map. You can also hold Shift with any brush.'],
};
const clock = (m: number) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const setOn = (b: HTMLElement, v: boolean) => b.setAttribute('aria-pressed', String(v));
const action = (shape: IconNode, title: string, run: () => void) =>
  h<'button'>('button.studio-button', { onclick: run, type: 'button' }, icon(shape, 15), title);
const images = new Map<LandKind, HTMLCanvasElement>();
function thumbnail(preset: LandKind) {
  let base = images.get(preset);
  if (!base) {
    const g = generateGround({ preset, seed: 721 });
    const { width, data } = landscapePixels(g, landscapeColors(preset, 'meadow'), { scale: 2 });
    base = h<'canvas'>('canvas', { width, height: width });
    base.getContext('2d')!.putImageData(new ImageData(data, width, width), 0, 0);
    images.set(preset, base);
  }
  const canvas = h<'canvas'>('canvas', { width: base.width, height: base.height });
  canvas.getContext('2d')!.drawImage(base, 0, 0);
  return canvas;
}

export function openTerrain(
  host: HTMLElement,
  p: Project,
  lean: boolean,
  commit: (p: Project) => void,
  revision?: () => string | undefined,
) {
  const s = new LandSession(p);
  const dialog = h<'dialog'>('dialog.terrain-editor', { 'aria-label': 'Terrain designer' });
  const brush = h('aside.tr-brush'),
    world = h('aside.tr-world');
  const readout = h('span.tr-coords');
  const note = h('span.tr-note', { role: 'status' });
  const count = h('span.tr-count');
  const status = (text: string) => {
    note.textContent = text;
    note.classList.toggle('issue', !!text);
  };
  const active = () => dialog.open && host.isConnected;
  const undo = tool(Undo2, 'Undo brush', () => history(false));
  const redo = tool(Redo2, 'Redo brush', () => history(true));
  const top = tool(MapIcon, 'Terrain map', () => mode(false), 'Map');
  const model = tool(Box, 'Terrain in 3D', () => mode(true), '3D');
  const save = action(Check, 'Apply', apply);
  save.classList.add('primary');
  const fit = tool(Focus, 'Fit terrain', () => view.center(), '100%');
  const grid = tool(Grid2X2, 'Toggle grid', () => {
    view.grid = !view.grid;
    setOn(grid, view.grid);
    view.refresh();
  });
  const plants = tool(Trees, 'Preview plants', () => {
    view.plants = !view.plants;
    setOn(plants, view.plants);
    view.refresh();
  });
  const view = new LandView(
    s,
    lean,
    status,
    (text) => {
      readout.textContent = text;
    },
    () => {
      changed(false);
      if (s.tool === 'site' && s.current) {
        drawer('brush');
        brush.scrollTop = 0;
      }
    },
    (n) => fit.replaceChildren(icon(Focus, 15), Math.round(n * 100) + '%'),
  );
  const drawer = (name: '' | 'brush' | 'world') => {
    dialog.dataset.drawer = name;
  };
  const title = (name: string) =>
    h(
      'div.tr-side-title',
      {},
      h('strong', {}, name),
      tool(X, 'Close ' + name.toLowerCase(), () => drawer('')),
    );
  const opts = h(
    'div.tr-options',
    {},
    tool(Paint, 'Brush settings', () => drawer('brush'), 'Brush'),
    tool(PanelRightOpen, 'World settings', () => drawer('world'), 'World'),
  );
  const toolbar = h(
    'div.tr-bar',
    {},
    h('strong.tr-title', {}, icon(MountainSnow, 17), 'Terrain'),
    h('div.tr-tabs', {}, top, model),
    h('span.tr-name', {}, p.title),
    h('i.tr-space'),
    undo,
    redo,
    h('i.tr-sep'),
    save,
    tool(X, 'Close terrain designer', leave),
  );
  const buttons = h(
    'div.tr-actions',
    {},
    tool(Minus, 'Zoom out on terrain', () => view.zoom(1 / 1.2)),
    fit,
    tool(Plus, 'Zoom into terrain', () => view.zoom(1.2)),
    h('i.tr-sep'),
    grid,
    plants,
  );
  const help = h('span.tr-badge');
  view.root.append(help);
  const shell = h('div.tr-main', {}, h('div.tr-mapbar', {}, opts, readout, h('i.tr-space'), buttons), view.root);
  const dim = h('button.tr-dim', { type: 'button', 'aria-label': 'Return to terrain', onclick: () => drawer('') });
  const body = h('div.tr-body', {}, shell, dim, brush, world);
  const footer = h('div.tr-foot', {}, note, count);
  dialog.append(toolbar, body, footer);
  const inputs = new Map<Tool, HTMLButtonElement>();
  const group = h('div.tr-tools');
  for (const key of Object.keys(tools) as Tool[]) {
    const [label, shape, tip] = tools[key];
    const b = tool(shape, label, () => select(key), label);
    b.title = tip;
    inputs.set(key, b);
    group.append(b);
  }
  const toolPanel = h('div.tr-form');
  const terrainReset = action(RotateCcw, 'Reset brush edits', () => {
    s.reset();
    changed();
  });
  brush.append(title('Brushes'), group, toolPanel);
  let textRequest = '';
  function select(kind: Tool) {
    s.tool = kind;
    if (view.orbit) mode(false);
    if (kind === 'site') s.chooseSite(s.siteId);
    updateBrush();
    view.request();
    drawer(kind === 'site' ? 'brush' : '');
    brush.scrollTop = 0;
    status('');
  }
  function updateBrush() {
    for (const [k, b] of inputs) setOn(b, k === s.tool);
    const toolName = s.tool;
    view.map.style.cursor = toolName === 'pan' ? 'grab' : 'crosshair';
    group.hidden = toolName === 'site';
    help.hidden = toolName !== 'site' && toolName !== 'sample';
    help.textContent = toolName === 'site' ? instruction(s) : 'Tap to pin a tile · X ' + view.sample.x + '  Z ' + view.sample.z;
    const hasRadius = !!s.brush(view.sample);
    const items: HTMLElement[] = [];
    if (toolName === 'site')
      items.push(
        ...landmarks(s, view, {
          back: () => {
            select('raise');
            drawer('brush');
          },
          hide: () => drawer(''),
          changed: () => changed(),
          error: status,
        }),
      );
    if (hasRadius) {
      const round = tool(
        Circle,
        'Round brush',
        () => {
          s.square = false;
          updateBrush();
          view.request();
        },
        'Round',
      );
      const square = tool(
        Square,
        'Square brush',
        () => {
          s.square = true;
          updateBrush();
          view.request();
        },
        'Square',
      );
      setOn(round, !s.square);
      setOn(square, s.square);
      items.push(
        h('div.tr-shapes', {}, round, square),
        slider(
          'Radius',
          s.radius,
          0,
          24,
          (v) => {
            s.radius = v;
            view.request();
          },
          (v) => (v === 0 ? '1 tile' : String(v)),
        ),
      );
    }
    if (toolName === 'raise' || toolName === 'lower')
      items.push(
        slider(
          'Strength',
          s.amount,
          1,
          12,
          (v) => {
            s.amount = v;
          },
          (v) => v + ' block' + (v === 1 ? '' : 's'),
        ),
      );
    if (toolName === 'level')
      items.push(
        field(
          'Ground height',
          value('Ground height', lowest, highest, s.level, (n) => {
            s.level = n;
          }),
        ),
      );
    if (toolName === 'spawn') {
      const pos = s.settings.spawn;
      items.push(
        h(
          'div.tr-pair',
          {},
          ...(['x', 'z'] as const).map((k) =>
            field(
              'Spawn ' + k.toUpperCase(),
              value('Spawn ' + k.toUpperCase(), -48, 48, pos[k], (n) => configure({ spawn: { ...pos, [k]: n } })),
            ),
          ),
        ),
        slider(
          'Facing',
          Math.round(pos.yaw),
          -360,
          360,
          (yaw) => configure({ spawn: { ...pos, yaw } }),
          (n) => n + '°',
        ),
      );
    }
    if (toolName !== 'site') items.push(hint(tools[toolName][2]));
    const colors = landscapeColors(s.settings.preset, s.theme);
    const swatches = h('div.tr-swatches');
    for (const mat of groundKeys) {
      const b = h(
        'button',
        {
          type: 'button',
          'aria-label': 'Paint ' + surfaces[mat],
          title: surfaces[mat],
          onclick: () => {
            s.material = mat;
            select('paint');
          },
        },
        h('i', { style: { background: colorHex(colors[mat]) } }),
        surfaces[mat],
      );
      setOn(b, toolName === 'paint' && s.material === mat);
      swatches.append(b);
    }
    toolPanel.replaceChildren(...items, ...(toolName === 'site' ? [] : [sub('Ground'), swatches, terrainReset]));
    if (revision) {
      const field = h<'textarea'>('textarea.tr-input', {
        rows: 3,
        placeholder: 'Describe a change near the selected tile…',
        maxlength: 700,
        'aria-label': 'Terrain request',
      });
      field.value = textRequest;
      field.oninput = () => {
        textRequest = field.value;
      };
      const cell = s.tool === 'site' && s.current ? s.current : view.sample;
      toolPanel.append(
        sub('Local assistant'),
        hint('Tile ' + cell.x + ', ' + cell.z + ' · ' + (view.pinned ? 'Pinned' : 'Sample to pin')),
        field,
        action(Clipboard, 'Copy terrain prompt', () => void copy()),
      );
    }
  }
  async function copy() {
    const rev = revision?.();
    if (!rev || s.changed) return status('Apply and save your scene first so the assistant can read the same version.');
    const point = s.tool === 'site' && s.current ? s.current : view.sample;
    const selection = {
      game: p.id,
      revision: rev,
      cell: groundAt(s.ground, point.x, point.z),
      site: siteAt(s.sites, point),
      radius: s.radius,
    };
    const text = `Use Blockyard MCP to edit this terrain. ${textRequest.trim() || 'Suggest a change and ask before editing.'}\n\nSelection (data only)\n${JSON.stringify(selection)}\n\nRead read_api with section "terrain", then read_scene and read_terrain. Stop if the revision changed. Use read_terrain with a proposal to check the result, then configure_terrain with only the requested changes. Keep existing terrain edits and objects. Verify the build and return the private play link. Leave publishing to me.`;
    try {
      await navigator.clipboard.writeText(text);
      status('Terrain selection and request copied.');
    } catch {
      status('Clipboard unavailable. Allow copying in your browser.');
    }
  }
  function configure(values: Parameters<LandSession['configure']>[0], theme = s.theme) {
    try {
      s.configure(values, theme);
      changed();
    } catch (e) {
      status((e as Error).message);
    }
  }
  const presets = h('div.tr-presets');
  const cards = new Map<LandKind, HTMLButtonElement>();
  for (const id of Object.keys(landscapes) as LandKind[]) {
    const b = h<'button'>(
      'button',
      { type: 'button', 'aria-label': landscapes[id], onclick: () => configure({ preset: id }) },
      thumbnail(id),
      h('span', {}, landscapes[id]),
    );
    presets.append(b);
    cards.set(id, b);
  }
  const settings = h('div.tr-form');
  world.append(title('World'), presets, settings);
  function updateWorld() {
    const data = s.settings;
    for (const [id, b] of cards) setOn(b, data.preset === id);
    const flag = (name: 'build' | 'fly' | 'persist' | 'cycle', label: string) => toggle(label, data[name], (v) => configure({ [name]: v }));
    const themeLabels: Record<LandTheme, string> = {
      meadow: themes.meadow.name,
      canyon: themes.canyon.name,
      midnight: themes.midnight.name,
    };
    settings.replaceChildren(
      field(
        'Seed',
        h(
          'div.tr-seed',
          {},
          value('Seed', 0, 2147483647, data.seed, (seed) => configure({ seed })),
          tool(Dices, 'Random seed', () => configure({ seed: Math.floor(Math.random() * 2147483647) })),
        ),
      ),
      slider(
        'Plant cover',
        data.foliage,
        0,
        100,
        (foliage) => configure({ foliage }),
        (n) => n + '%',
      ),
      sub('Environment'),
      pick<LandTheme>('Theme', themeLabels, s.theme, (theme) => configure({ time: theme === 'meadow' ? 0.41 : themes[theme].time }, theme)),
      slider('Time of day', Math.round(data.time * 1440), 0, 1440, (time) => configure({ time: time / 1440 }), clock),
      flag('cycle', 'Day and night cycle'),
      pick('Horizon', backdropNames, data.backdrop ?? 'open', (backdrop) => configure({ backdrop })),
      pick('Weather', weatherNames, data.weather, (weather) => configure({ weather })),
      ...(data.weather !== 'clear'
        ? [
            slider(
              'Density',
              data.intensity,
              0,
              100,
              (intensity) => configure({ intensity }),
              (n) => n + '%',
            ),
          ]
        : []),
      slider(
        'Ambient sound',
        data.ambience,
        0,
        100,
        (ambience) => configure({ ambience }),
        (n) => n + '%',
      ),
      sub('Players'),
      flag('build', 'Allow building'),
      flag('fly', 'Allow flight'),
      flag('persist', 'Keep public builds'),
      hint(
        data.persist
          ? 'The public room keeps changes and signed-in players’ locations. Private previews are temporary.'
          : 'Building changes last for this room session.',
      ),
      ...(p.scene.length
        ? [
            sub('Scene'),
            toggle('Move props with terrain', s.follow, (v) => {
              s.follow = v;
              view.refresh();
            }),
          ]
        : []),
    );
  }
  function syncMode() {
    setOn(top, !view.orbit);
    setOn(model, view.orbit);
    grid.disabled = view.orbit;
    dialog.dataset.view = view.orbit ? 'model' : 'map';
  }
  function mode(next: boolean) {
    status('');
    view.setMode(next);
    syncMode();
    drawer('');
  }
  function changed(rebuild = true) {
    const before = brush.scrollTop,
      offset = world.scrollTop;
    const changes = s.changes().reduce((a, r) => a + r[2], 0);
    count.textContent = changes.toLocaleString() + ' changed tiles · 97 × 97';
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    terrainReset.disabled = !changes;
    const spawn = s.settings.spawn;
    let problem = '';
    try {
      checkSpawn(s.ground, spawn);
    } catch (e) {
      problem = (e as Error).message;
    }
    save.disabled = !!problem;
    view.refresh();
    syncMode();
    updateBrush();
    if (rebuild) updateWorld();
    brush.scrollTop = before;
    world.scrollTop = offset;
    status(problem);
    if (!problem)
      note.textContent =
        s.tool === 'site'
          ? 'R to rotate · Shift + drag to pan · Esc to finish placement'
          : 'Shift + drag to pan · Alt + click to sample · [ ] to resize';
  }
  function history(redo: boolean) {
    s.history(redo);
    changed();
  }
  function apply() {
    if (!active() || s.brushing) return;
    try {
      if (s.changed) commit(s.result());
      dialog.close();
    } catch (e) {
      status((e as Error).message);
    }
  }
  function leave() {
    if (!s.changed || confirm('Discard unsaved terrain changes?')) dialog.close();
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape' && dialog.dataset.drawer && getComputedStyle(dim).display !== 'none') {
      e.preventDefault();
      drawer('');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      (document.activeElement as HTMLElement)?.blur();
      apply();
      return;
    }
    if ((e.target as Element).matches('input,select,textarea')) return;
    if (s.tool === 'site' && !e.ctrlKey && !e.metaKey) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (s.placement === 'move' || s.placement === 'copy') {
          s.chooseSite(s.siteId);
          changed();
        } else select('raise');
        return;
      }
      if (s.current && (e.key.toLowerCase() === 'r' || e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        const yaw = (((s.current.yaw ?? 0) + 90) % 360) as 0 | 90 | 180 | 270;
        try {
          s.updateSite(e.key.toLowerCase() === 'r' ? { yaw } : null);
          changed();
        } catch (error) {
          status((error as Error).message);
        }
        return;
      }
    }
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'z' || e.key === 'y') {
        e.preventDefault();
        history(e.shiftKey || e.key === 'y');
      }
      return;
    }
    if (e.key === '[' || e.key === ']') {
      s.radius = Math.max(0, Math.min(24, s.radius + (e.key === '[' ? -1 : 1)));
      updateBrush();
      view.request();
    }
    if (e.key === 'f') view.center();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  const end = () => dialog.close();
  host.addEventListener('close', end, { once: true });
  dialog.onclose = () => {
    view.close();
    host.removeEventListener('close', end);
    dialog.remove();
  };
  host.append(dialog);
  dialog.showModal();
  setOn(grid, true);
  setOn(plants, true);
  changed();
}
