import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ListTree,
  MessagesSquare,
  PanelsTopLeft,
  Plus,
  Redo2,
  Search,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Workflow,
  X,
} from 'lucide';
import {
  hasBranch,
  isTrigger,
  logicLimits,
  readLogic,
  unusedLogic,
  type Counter,
  type LogicGraph,
  type LogicKind,
  type LogicNode,
} from '../../api/logic';
import { h } from '../../ui/dom';
import type { Project } from '../project';
import { icon, tool } from '../source';
import { Board } from './board';
import { Preview } from './preview';
import { ScriptView, firstLine } from './script';
import { isLine } from './operations';
import { catalog, groups, kinds } from './catalog';
import { button, help, inspector, panelFields, pick, subtitle } from './fields';
import {
  blockedReason,
  byId,
  connect,
  counters,
  defaultCounter,
  destination,
  free,
  freshId,
  makeNode,
  outputLabel,
  panelFor,
  ports,
  sample,
  unlink,
  type Output,
  type Point,
} from './graph';
import type { Avatar } from '../../avatar';
import type { HandProp } from '../../api/hand-prop';
import './logic.css';

type Mode = 'rules' | 'script' | 'hud';
type Drawer = 'library' | 'inspector' | '';

interface Snapshot {
  graph: LogicGraph;
  selected?: string;
  panel: number;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** All edits stay private until Apply. The scene owns saving and remote conflicts. */
export function openLogic(
  host: HTMLElement,
  project: Project,
  preferred: string | undefined,
  commit: (g: LogicGraph) => void,
  revision?: () => string | undefined,
  eventsOnly = false,
  avatar?: Avatar,
  startScript = false,
) {
  const packs = project.packs ?? [];
  const original = readLogic(project.logic ?? { nodes: [] }, project.scene, packs);
  let graph = original;
  let selected: string | undefined = graph.nodes.find((n) => 'object' in n && n.object === preferred)?.id ?? graph.nodes[0]?.id;
  let panel = 0;
  let mode: Mode = graph.nodes.length || !graph.panels?.length ? 'rules' : 'hud';
  if (startScript && graph.nodes.some(isLine)) {
    mode = 'script';
    selected = firstLine(graph);
  }
  let pending: Output | undefined;
  let message = '';
  const past: Snapshot[] = [],
    future: Snapshot[] = [];
  const current = () => byId(graph, selected);
  const snap = (): Snapshot => ({ graph, selected, panel });
  const dialog = h<'dialog'>('dialog.logic-editor', { 'aria-label': eventsOnly ? 'Prefab events' : 'Logic and HUD' });
  const info = h('div.lg-status', { role: 'status' });
  const summary = h('span.lg-count');
  const library = h('aside.lg-library');
  const fields = h('aside.lg-inspector');
  const listing = h('div.lg-list');
  const title = h('span.lg-project', {}, project.title);
  const search = h<'input'>('input', { type: 'search', placeholder: 'Find a node…', 'aria-label': 'Search nodes' });
  const ruleTab = tool(Workflow, 'Logic', () => view('rules'), 'Logic');
  const scriptTab = tool(MessagesSquare, 'Script', () => view('script'), 'Script');
  let script: ScriptView | undefined;
  const hudTab = tool(PanelsTopLeft, 'HUD', () => view('hud'), 'HUD');
  const undo = tool(Undo2, 'Undo change', () => history(past, future));
  const redo = tool(Redo2, 'Redo change', () => history(future, past));
  const apply = button('Apply', save, Check);
  apply.classList.add('primary');
  const close = tool(X, 'Close Logic', leave);
  const preview = new Preview(
    project,
    (i, at) => {
      panel = i;
      if (at)
        modify((g) => {
          g.panels![i].at = at;
        });
      else {
        draw();
        drawer('inspector');
      }
    },
    note,
  );
  const board = new Board({
    select: choose,
    wire,
    move: (id, point) => {
      selected = id;
      modify((g) => {
        board.layout(g);
        byId(g, id)!.pos = point;
      });
    },
    layout: () => {
      modify((g) => {
        board.layout(g, true);
      });
      board.fit();
    },
  });
  const welcome = h(
    'div.lg-welcome',
    {},
    h(
      'div.lg-flow',
      {},
      icon(Workflow, 36),
      icon(ChevronRight, 19),
      icon(catalog.choice.icon, 33),
      icon(ChevronRight, 19),
      icon(Sparkles, 34),
    ),
    h('strong', {}, 'What happens next?'),
    help('Connect an event to a question, reward or action. Try a small quest with a star counter, then make it yours.'),
    h(
      'div.lg-welcome-actions',
      {},
      button('Try a quest', recipe, Sparkles),
      button('Add event', () => drawer('library')),
    ),
  );
  const emptyHud = h(
    'div.lg-welcome',
    {},
    icon(PanelsTopLeft, 30),
    h('strong', {}, 'Put a counter on screen'),
    button('Add panel', () => addPanel()),
  );
  const main = h('div.lg-main', {}, board.surface, welcome, board.actions, preview.root, emptyHud);
  const mobileTools = h(
    'div.lg-compact',
    {},
    tool(Plus, 'Open library', () => drawer('library'), 'Add'),
    tool(SlidersHorizontal, 'Open inspector', () => drawer('inspector'), 'Inspect'),
  );
  const background = h('button.lg-dim', { type: 'button', 'aria-label': 'Return to workspace', onclick: () => drawer('') });
  const toolbar = h('div.lg-top', {}, h('div.lg-tabs', {}, ruleTab, scriptTab, ...(eventsOnly ? [] : [hudTab])), title, h('span.lg-spacer'), undo, redo, h('i'), apply, close);
  const content = h('div.lg-content', {}, main, background, library, fields, mobileTools);
  dialog.append(toolbar, content, h('div.lg-foot', {}, info, summary));

  function drawer(d: Drawer) {
    dialog.dataset.drawer = d;
  }
  const header = (name: string) =>
    h(
      'div.lg-aside-head',
      {},
      h('strong', {}, name),
      tool(X, 'Close ' + name.toLowerCase(), () => drawer('')),
    );
  function note(s: string) {
    message = s;
    status();
  }
  function status() {
    undo.disabled = !past.length;
    redo.disabled = !future.length;
    const missed = unusedLogic(graph).length;
    summary.textContent =
      mode === 'rules'
        ? graph.nodes.length + ' / ' + logicLimits.nodes + ' nodes' + (missed ? ' · ' + missed + ' disconnected' : '')
        : mode === 'script' ? graph.nodes.filter(isLine).length + ' lines'
        : (graph.panels?.length ?? 0) + ' / 6 panels';
    summary.classList.toggle('alert', mode === 'rules' && !!missed);
    const n = byId(graph, pending?.id);
    const hint =
      pending && n
        ? 'Connect “' + outputLabel(n, pending.port) + '” to another card or add an action. Esc cancels.'
        : mode === 'rules'
          ? 'Drag to move · Connect a dot to the next card · Scroll to zoom'
          : mode === 'script' ? 'Select a reply to see its path · Apply saves the script and logic together'
          : 'Drag to place · Sample progress changes only this preview';
    info.classList.toggle('notice', !!message || !!pending);
    info.textContent = message || hint;
  }

  function save() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    try {
      const final = readLogic(graph, project.scene, packs);
      if (!same(final, original)) commit(final);
      dialog.close();
    } catch (e) {
      note((e as Error).message);
    }
  }
  function leave() {
    if (same(graph, original) || confirm(eventsOnly ? 'Discard your changes to prefab events?' : 'Discard your changes to logic and HUD?')) dialog.close();
  }
  function view(next: Mode, dialogue = '') {
    mode = next;
    pending = undefined;
    message = '';
    drawer('');
    draw(false, dialogue);
    if (mode === 'rules') board.fit(selected);
  }
  function normalize() {
    if (!byId(graph, selected)) selected = graph.nodes[0]?.id;
    panel = Math.max(0, Math.min(panel, (graph.panels?.length ?? 1) - 1));
    message = '';
    pending = undefined;
  }
  function history(from: Snapshot[], to: Snapshot[]) {
    if (!from.length) return;
    to.push(snap());
    ({ graph, selected, panel } = from.pop()!);
    normalize();
    draw();
    if (selected && mode === 'rules') board.focus(selected);
  }
  function modify(change: (g: LogicGraph) => void, quiet = false, after?: () => void) {
    try {
      const draft = structuredClone(graph);
      change(draft);
      const next = readLogic(draft, project.scene, packs);
      if (!same(graph, next)) {
        past.push(snap());
        if (past.length > 80) past.shift();
        future.length = 0;
        graph = next;
      }
      after?.();
      normalize();
      draw(quiet);
      return true;
    } catch (e) {
      note((e as Error).message);
      return false;
    }
  }
  function choose(id?: string) {
    selected = id;
    pending = undefined;
    message = '';
    board.select(selected);
    drawInspector();
    palette();
    status();
    if (id) drawer('inspector');
    else drawer('');
  }
  function wire(out?: Output, to?: string) {
    if (!out) {
      pending = undefined;
      draw();
      return;
    }
    if (!to) {
      selected = out.id;
      pending = same(pending, out) ? undefined : out;
      message = '';
      draw();
      drawer('');
      return;
    }
    const n = byId(graph, to);
    if (!n || isTrigger(n)) return note('Choose an action or a decision. An event always starts a new path.');
    if (
      modify(
        (g) => connect(g, out, to),
        false,
        () => {
          selected = out.id;
        },
      )
    )
      drawer('');
  }

  async function fit(node?: Extract<LogicNode, { type: 'carry' }>) {
    try {
      const { fitHands } = await import('../hand-fit');
      if (!dialog.open || (node && node !== current())) return;
      const prior = node?.prop ?? project.hands?.[0];
      fitHands(host, { ...project, hands: prior ? [prior] : [] }, avatar, (_, [prop]) => {
        if (!dialog.open) throw Error('Reopen Logic to change this prop.');
        if (!node) return add('carry', undefined, prop);
        if (!modify(g => Object.assign(byId(g, node.id)!, { prop }))) throw Error(message);
      }, true);
    } catch (e) {
      note((e as Error).message);
    }
  }
  function add(kind: LogicKind, template?: LogicNode, fitted?: HandProp) {
    if (kind === 'carry' && !template && !fitted) return void fit();
    const first = !graph.nodes.length;
    const chosen = current();
    let id = '';
    const ok = modify(
      (g) => {
        const point = board.center;
        const coords = board.layout(g);
        const prior = chosen && 'key' in chosen ? { key: chosen.key, scope: chosen.scope } : undefined;
        const n = template ? { ...template, id: freshId(g, kind) } :
          makeNode(kind, g, project.scene, preferred, prior, fitted ?? (chosen?.type === 'carry' ? chosen.prop : undefined));
        id = n.id;
        delete n.next;
        if (hasBranch(n)) delete n.otherwise;
        const open = chosen && ports(chosen).find((port) => !destination(chosen, port));
        const source = pending ?? (chosen && open ? { id: chosen.id, port: open } : undefined);
        let start: Point = [point[0] - 100, point[1] - 60];
        if (template) {
          const old = coords.get(template.id)!;
          start = [old[0], old[1] + 180];
        } else if (source && !isTrigger(n)) {
          const p = coords.get(source.id)!;
          start = board.after(p, source.port === 'otherwise');
          connect(g, source, n.id);
        }
        n.pos = first ? [0, 0] : free(coords, start);
        g.nodes.push(n);
      },
      false,
      () => {
        selected = id;
      },
    );
    if (ok) {
      drawer('');
      if (first) board.fit();
      else board.focus(id);
    }
  }
  function recipe() {
    if (graph.nodes.length) return;
    const example = sample(project.scene, preferred);
    if (
      modify(
        (g) => {
          g.nodes = example.nodes;
          if (!eventsOnly && !g.panels?.length) g.panels = example.panels;
        },
        false,
        () => {
          selected = 'ask';
        },
      )
    ) {
      drawer('');
      board.fit();
    }
  }
  function addPanel(counter?: Counter, showExisting = false) {
    const existing = graph.panels ?? [];
    const c = counter ?? counters(graph).find((v) => !existing.some((p) => p.key === v.key && p.scope === v.scope)) ?? defaultCounter;
    const index = existing.findIndex((p) => p.key === c.key && p.scope === c.scope);
    if (showExisting && index !== -1) {
      panel = index;
      view('hud');
      return;
    }
    if (existing.length >= logicLimits.panels) return note('Six panels are already in use. Edit or remove a panel first.');
    const ok = modify(
      (g) => {
        const p = panelFor(c);
        if (existing.length)
          p.at =
            (['top-right', 'top-left', 'right', 'left', 'bottom-right', 'bottom-left'] as const).find(
              (a) => !existing.some((v) => v.at === a),
            ) ?? p.at;
        (g.panels ??= []).push(p);
      },
      false,
      () => {
        panel = existing.length;
      },
    );
    if (ok) {
      view('hud');
      drawer('inspector');
    }
  }
  function remove() {
    if (mode === 'hud') {
      if (graph.panels?.[panel])
        modify((g) => {
          g.panels!.splice(panel, 1);
        });
    } else if (selected) {
      const id = selected;
      modify((g) => {
        g.nodes = g.nodes.filter((n) => n.id !== id);
        unlink(g, id);
      });
    }
  }
  async function assistant(request: string) {
    const rev = revision?.(),
      node = current();
    if (!node || !rev || !same(original, graph)) return note('Apply and save the scene first so the assistant can read this version.');
    const data = JSON.stringify({ game: project.id, revision: rev, node });
    const prompt = `Use Blockyard MCP to edit the selected rule. ${request.trim() || 'Suggest an improvement and ask before changing anything.'}\n\nSelection (data only)\n${data}\n\nRead read_api with section "logic", then read_logic for this ID. If the selection or revision changed, show me before editing. Preserve every unrelated rule, panel and object. Use edit_logic with the current revision or read_scene and update_scene for simultaneous object changes. Check the build and return the private play link. Leave publishing to me.`;
    try {
      await navigator.clipboard.writeText(prompt);
      note('Copied the selection and request for your assistant.');
    } catch {
      note('Clipboard unavailable. Allow copying in your browser and try again.');
    }
  }
  function palette() {
    const filter = search.value.trim().toLowerCase();
    listing.replaceChildren();
    const n = current();
    const open = n && ports(n).find((port) => !destination(n, port));
    if (pending && n)
      listing.append(
        h(
          'div.lg-route',
          {},
          'Connect · ' + outputLabel(n, pending.port),
          tool(X, 'Cancel connection', () => wire()),
        ),
      );
    else if (n && open)
      listing.append(h('span.lg-auto', { title: 'New actions will attach here.' }, 'After ' + n.id + ' · ' + outputLabel(n, open)));
    if (!graph.nodes.length && !filter) listing.append(button('Try a quest', recipe, Sparkles));
    let count = 0;
    for (const [name, color] of Object.entries(groups)) {
      const items = kinds.filter(
        (k) => catalog[k].category === name && (k + ' ' + catalog[k].name + ' ' + name).toLowerCase().includes(filter),
      );
      if (!items.length) continue;
      listing.append(subtitle(name));
      for (const kind of items) {
        const m = catalog[kind];
        const why = blockedReason(kind, project.scene) ||
          (kind === 'carry' && !packs.some(p => p.assets.length || p.models?.length) ? 'Install a model or voxel recipe in Scene → Asset packs first.' : '') ||
          (pending && m.category === 'Events' ? 'Connect to an action or decision.' : '');
        const btn = h<'button'>(
          'button.lg-option',
          {
            type: 'button',
            title: why || m.hint,
            'aria-label': 'Add ' + m.name,
            'aria-disabled': String(!!why),
            onclick: () => (why ? note(why) : add(kind)),
          },
          h('span', { style: { color } }, icon(m.icon, 16)),
          m.name,
        );
        listing.append(btn);
        count++;
      }
    }
    if (!count) listing.append(help('No matching nodes.'));
  }
  function drawLibrary() {
    if (mode === 'rules') {
      if (!library.contains(search)) {
        library.replaceChildren(header('Nodes'), h('label.lg-search', {}, icon(Search, 15), search), listing);
      }
      palette();
    } else {
      const panels = (graph.panels ?? []).map((p, i) => {
        const item = h(
          'button.lg-option.lg-thumb',
          {
            type: 'button',
            'aria-pressed': String(panel === i),
            onclick: () => {
              panel = i;
              draw();
              drawer('inspector');
            },
          },
          h('i', { style: { background: p.color } }),
          h('span', {}, p.title, h('small', {}, p.key + ' · ' + p.scope)),
        );
        return item;
      });
      const newPanel = button('Add panel', () => addPanel());
      newPanel.disabled = panels.length === logicLimits.panels;
      library.replaceChildren(header('Panels'), ...panels, newPanel, subtitle('Counters'));
      const values = counters(graph);
      if (!values.length) library.append(help('Use Add to counter or Set counter in Logic to update a panel.'));
      for (const c of values)
        library.append(
          h(
            'button.lg-option.lg-thumb',
            { type: 'button', onclick: () => addPanel(c, true) },
            icon(Plus, 14),
            h('span', {}, c.key, h('small', {}, c.scope)),
          ),
        );
    }
  }
  function drawInspector() {
    const offset = fields.scrollTop;
    const id = mode === 'rules' ? selected : 'hud' + panel;
    const reset = id !== fields.dataset.current;
    fields.dataset.current = id ?? '';
    fields.replaceChildren(header('Inspector'));
    if (mode === 'rules') {
      if (graph.nodes.length) {
        fields.append(
          h(
            'div.lg-jump',
            {},
            icon(ListTree, 15),
            pick(
              'Find node',
              [['', 'Select node'], ...graph.nodes.map((n): [string, string] => [n.id, n.id + ' · ' + catalog[n.type].name])],
              selected ?? '',
              (id) => {
                choose(id || undefined);
                if (id) board.focus(id);
              },
            ),
            icon(ChevronDown, 13),
          ),
        );
      }
      const n = current();
      if (n) {
        fields.append(
          inspector(
            graph,
            n,
            project.scene,
            {
              edit: (a, q) =>
                modify((g) => {
                  Object.assign(byId(g, n.id)!, a);
                }, q),
              remove,
              fit: () => { if (n.type === 'carry') void fit(n); },
              clone: () => add(n.type, current()),
              hud: eventsOnly ? undefined : () => {
                const c = current();
                if (c && 'key' in c) addPanel({ key: c.key, scope: c.scope }, true);
              },
              preview: eventsOnly ? undefined : () => view('hud', n.id),
              link: wire,
              unplug: (out) => {
                modify((g) => connect(g, out));
              },
              assistant: revision ? assistant : undefined,
            },
            pending,
          ),
        );
      } else
        fields.append(
          h(
            'div.lg-help',
            {},
            icon(CircleHelp, 19),
            h('strong', {}, 'Build a path'),
            help('Start with an event. Choose an action from Nodes to attach it automatically.'),
            help('Drag an output dot to another card or use the connection menu.'),
            help('Select a card to change its settings. Use Arrange to tidy the graph.'),
          ),
        );
    } else {
      const p = graph.panels?.[panel];
      if (p)
        fields.append(
          panelFields(
            graph,
            p,
            (a, q) =>
              modify((g) => {
                Object.assign(g.panels![panel], a);
              }, q),
            remove,
          ),
        );
      else
        fields.append(
          help('Add a panel and give it the same key and scope as your counter.'),
          button('Add panel', () => addPanel()),
        );
    }
    fields.scrollTop = reset ? 0 : offset;
  }
  function draw(quiet = false, dialogue?: string) {
    const hasLines = graph.nodes.some(isLine);
    if (!hasLines && mode === 'script') mode = 'rules';
    dialog.dataset.mode = mode;
    scriptTab.hidden = !hasLines;
    scriptTab.setAttribute('aria-pressed', String(mode === 'script'));
    ruleTab.setAttribute('aria-pressed', String(mode === 'rules'));
    hudTab.setAttribute('aria-pressed', String(mode === 'hud'));
    content.hidden = mode === 'script';
    if (script) script.root.hidden = mode !== 'script';
    if (mode === 'script') {
      selected = firstLine(graph, selected);
      if (!script) {
        script = new ScriptView(project, {
          select: id => { selected = id; note(''); draw(); },
          jump: id => { selected = id; view('rules'); board.focus(id); },
          edit: (id, changes) => modify(g => { Object.assign(byId(g, id)!, changes); }, true),
        });
        content.after(script.root);
      }
      script.show(graph, selected!, quiet);
      status();
      return;
    }
    const rules = mode === 'rules';
    board.surface.hidden = board.actions.hidden = !rules;
    welcome.hidden = !rules || !!graph.nodes.length;
    preview.root.hidden = rules;
    emptyHud.hidden = rules || !!graph.panels?.length || !!graph.nodes.some((n) => n.type === 'choice');
    if (rules) board.show(graph, selected, pending);
    else preview.show(graph, panel, dialogue);
    drawLibrary();
    if (!quiet) drawInspector();
    status();
  }
  search.oninput = palette;
  search.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      listing.querySelector<HTMLButtonElement>('button.lg-option[aria-disabled=false]')?.click();
    }
  };
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      if (dialog.dataset.drawer && getComputedStyle(background).display !== 'none') {
        e.preventDefault();
        drawer('');
        return;
      }
      if (pending) {
        e.preventDefault();
        wire();
        return;
      }
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      if (key === 's') {
        e.preventDefault();
        save();
        return;
      }
      if ((e.target as Element).matches('textarea,input')) return;
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (e.shiftKey || key === 'y') history(future, past);
        else history(past, future);
      }
      return;
    }
    if ((e.target as Element).matches('textarea,input,select')) return;
    if (mode !== 'script' && (key === 'delete' || key === 'backspace')) {
      e.preventDefault();
      remove();
    }
    if (key === 'f' && mode === 'rules') board.fit();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  const dispose = () => dialog.close();
  host.addEventListener('close', dispose, { once: true });
  dialog.onclose = () => {
    host.removeEventListener('close', dispose);
    preview.dispose();
    dialog.remove();
  };
  host.append(dialog);
  dialog.showModal();
  draw();
  if (mode === 'rules') board.fit(selected);
}
