import { ArrowDown, ArrowUp, ChevronRight, CornerDownRight, GitBranch, List, MessagesSquare, Search, Workflow, X } from 'lucide';
import { choiceWidget } from '../../api/logic-ui';
import { type LogicGraph, type LogicNode } from '../../api/logic';
import { coverName, templateCover } from '../../cover';
import { h } from '../../ui/dom';
import type { Project } from '../project';
import { icon, tool } from '../source';
import { catalog, detail } from './catalog';
import { followReply, isLine, matchesRule, scriptIndex, type ScriptLine } from './operations';
import { widget } from './preview';
import './script.css';

interface Actions {
  select(id: string): void;
  edit(id: string, fields: Record<string, string>): boolean;
  jump(id: string): void;
}
const caption = (n: ScriptLine) => ('title' in n ? n.title : n.type === 'mark' ? 'Waypoint · ' + n.object : 'Hint');
const lineLength = { choice: 180, toast: 120, mark: 40, banner: 96, award: 80 };
const triggerName = (n: LogicNode) => catalog[n.type].name + ('object' in n ? ' · ' + n.object : '');
const priority = (n: ScriptLine) => (n.type === 'choice' ? 0 : n.type === 'banner' ? 1 : 2);

export function firstLine(g: LogicGraph, selected?: string) {
  const lines = g.nodes.filter(isLine);
  if (lines.some((n) => n.id === selected)) return selected;
  const related = selected ? scriptIndex(g) : undefined;
  const local = related && lines.filter((n) => related.get(n.id)?.some((t) => t.id === selected));
  return (local?.length ? local : lines).sort((a, b) => priority(a) - priority(b))[0]?.id;
}

/** A second view of the very same rules. The graph owns history and validation.
 * No dialogue data is copied into a parallel format or executed here. */
export class ScriptView {
  readonly root = h('section.lg-script', { 'aria-label': 'Game script' });
  private search = h<'input'>('input', { type: 'search', 'aria-label': 'Search script', placeholder: 'Search lines or characters…' });
  private list = h('div.script-lines');
  private aside = h(
    'aside.script-list',
    {},
    h(
      'div.script-filter',
      {},
      h('label.lg-search', {}, icon(Search, 15), this.search),
      tool(X, 'Close lines', () => this.browse(false)),
    ),
    this.list,
  );
  private pane = h('div.script-scroll');
  private outcomes = h('aside.script-results');
  private screen = h('div.script-screen');
  private picture = h('div.script-backdrop');
  private card = h('div.script-card');
  private graph: LogicGraph = { nodes: [] };
  private selected = '';
  private lines: ScriptLine[] = [];
  private filter = '';
  private active?: HTMLButtonElement;
  private byEvent = new Map<string, LogicNode[]>();
  private selection = h('span.script-current');
  private back = tool(ArrowUp, 'Previous line', () => this.step(-1));
  private next = tool(ArrowDown, 'Next line', () => this.step(1));
  private collapse = tool(List, 'Browse script', () => this.browse(true), 'Lines');

  constructor(
    p: Project,
    private actions: Actions,
  ) {
    const url = p.cover ? 'data:image/jpeg;base64,' + p.cover : templateCover(coverName(p));
    if (url) this.picture.style.backgroundImage = 'url("' + url + '")';
    this.screen.append(this.picture, this.card);
    this.root.append(
      this.aside,
      h(
        'div.script-work',
        {},
        h(
          'div.script-bar',
          {},
          this.collapse,
          this.selection,
          this.back,
          this.next,
          tool(Workflow, 'Find in Logic', () => actions.jump(this.selected), 'Logic'),
        ),
        this.pane,
      ),
      this.outcomes,
    );
    this.search.oninput = () => {
      this.filter = this.search.value.trim().toLowerCase();
      this.index();
    };
    this.aside.onkeydown = (e) => {
      if (e.key === 'Escape' && this.root.classList.contains('browsing')) {
        e.preventDefault();
        e.stopPropagation();
        this.browse(false);
      }
    };
    this.search.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.list.querySelector('button')?.click();
      }
    };
  }
  private browse(open: boolean) {
    this.root.classList.toggle('browsing', open);
    this.collapse.setAttribute('aria-expanded', String(open));
    if (open) this.search.focus();
    else if (this.aside.contains(document.activeElement)) this.collapse.focus({ preventScroll: true });
  }
  private step(delta: number) {
    const i = this.lines.findIndex((n) => n.id === this.selected);
    const target = this.lines[i + delta];
    if (target) this.actions.select(target.id);
  }
  private index() {
    this.active = undefined;
    this.list.replaceChildren();
    const q = this.filter;
    for (const line of this.lines) {
      if (q && !matchesRule(line, q) && !this.byEvent.get(line.id)?.some((n) => matchesRule(n, q))) continue;
      const active = line.id === this.selected;
      const row = h<'button'>(
        'button.script-line',
        {
          type: 'button',
          'aria-pressed': String(active),
          'aria-label': caption(line) + ' · ' + line.id,
          onclick: () => {
            this.browse(false);
            this.actions.select(line.id);
          },
        },
        h('span', {}, icon(catalog[line.type].icon, 14), h('strong', {}, caption(line)), h('small', {}, line.id)),
        h('span', {}, line.text),
      );
      this.list.append(row);
      if (active) this.active = row;
    }
    if (!this.list.childElementCount) this.list.append(h('p', {}, 'No lines found.'));
  }
  show(graph: LogicGraph, selected: string, quiet = false) {
    this.graph = graph;
    this.selected = selected;
    this.lines = graph.nodes.filter(isLine);
    this.byEvent = scriptIndex(graph);
    const i = this.lines.findIndex((n) => n.id === selected);
    const current = this.lines[i];
    if (!current) return;
    this.selection.textContent = i + 1 + ' / ' + this.lines.length + '   ·   ' + current.id;
    this.back.disabled = i <= 0;
    this.next.disabled = i === this.lines.length - 1;
    if (quiet) {
      // Keep the input, scroll and click targets stable while a field commits.
      if (this.active) {
        this.active.querySelector('strong')!.textContent = caption(current);
        this.active.lastElementChild!.textContent = current.text;
        this.active.setAttribute('aria-label', caption(current) + ' · ' + current.id);
      }
      return;
    }
    this.index();
    this.active?.scrollIntoView({ block: 'nearest' });
    this.root.scrollTop = 0;
    this.render(current);
  }
  private render(line: ScriptLine) {
    const draft = { ...line };
    const field = (key: 'title' | 'text' | 'yes' | 'no', label: string, max: number) => {
      const value = () => (key in draft ? String(draft[key as keyof ScriptLine]) : '');
      const input = key === 'text' ? h<'textarea'>('textarea.lg-input', { rows: 3 }) : h<'input'>('input.lg-input', { type: 'text' });
      input.setAttribute('aria-label', label);
      input.maxLength = max;
      input.value = value();
      let committed = input.value;
      const count = h('small', {}, input.value.length + ' / ' + max);
      const type = () => {
        count.textContent = input.value.length + ' / ' + max;
        Object.assign(draft, { [key]: input.value });
        this.preview(draft);
      };
      input.oninput = type;
      input.onchange = () => {
        const text = input.value.trim();
        if (text !== committed && this.actions.edit(line.id, { [key]: text })) committed = text;
        if (input.value !== committed) {
          input.value = committed;
          type();
        }
      };
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          input.blur();
        }
      };
      return h('label.script-field', {}, h('span', {}, label, count), input);
    };
    const events = this.byEvent.get(line.id) ?? [];
    const triggers = h('div.script-events');
    if (!events.length) triggers.append(h('span', {}, 'Disconnected'));
    for (const n of events)
      triggers.append(tool(catalog[n.type].icon, 'Find ' + n.id + ' in Logic', () => this.actions.jump(n.id), triggerName(n)));
    const form = h(
      'div.script-fields',
      {},
      h('div.script-kind', {}, icon(catalog[line.type].icon, 18), catalog[line.type].name, triggers),
      'title' in line ? field('title', line.type === 'choice' ? 'Speaker' : 'Title', line.type === 'award' ? 24 : 42) : null,
      field('text', line.type === 'choice' ? 'Dialogue' : line.type === 'award' ? 'Description' : 'Text', lineLength[line.type]),
      line.type === 'choice' ? h('div.script-answers', {}, field('yes', 'First reply', 44), field('no', 'Second reply', 44)) : null,
    );
    this.pane.replaceChildren(
      form,
      h('div.script-demo', {}, h('div.script-label', {}, icon(MessagesSquare, 15), 'Layout preview'), this.screen),
    );
    this.pane.scrollTop = 0;
    this.preview(draft);
  }
  private preview(n: ScriptLine) {
    const show = (branch: 'yes' | 'no') => {
      this.outcomes.dataset.branch = branch;
      const el = this.outcomes.querySelector<HTMLElement>('[data-reply="' + branch + '"]');
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    };
    if (n.type === 'choice') {
      this.card.replaceChildren(
        widget('Question', choiceWidget, { id: 'preview', title: n.title, text: n.text, yes: n.yes, no: n.no }, (k) =>
          show(k === 'yes' ? 'yes' : 'no'),
        ),
      );
    } else {
      this.card.replaceChildren(
        h(
          'div.script-sample.' + n.type,
          {},
          'title' in n ? h('strong', {}, n.title) : icon(catalog[n.type].icon, 17),
          h('span', {}, n.text),
        ),
      );
    }
    this.outcomes.removeAttribute('data-branch');
    this.outcomes.replaceChildren(h('h3', {}, icon(GitBranch, 16), n.type === 'choice' ? 'Reply paths' : 'What follows'));
    if (n.type === 'choice') {
      this.outcomes.append(this.path(n.yes, n.next, 'yes'), this.path(n.no, n.otherwise, 'no'));
    } else this.outcomes.append(this.path('Next', n.next, 'next'));
  }
  private path(label: string, id: string | undefined, reply: string) {
    const steps = followReply(this.graph, id);
    const stack = h('section.script-path', { tabIndex: -1, 'data-reply': reply }, h('strong', {}, icon(CornerDownRight, 14), label));
    if (!steps.length) stack.append(h('p', {}, 'Sequence ends here.'));
    for (const node of steps) {
      const entry = catalog[node.type];
      const text = isLine(node) ? node.text : detail(node);
      const row = h(
        'button',
        {
          type: 'button',
          title: node.id,
          'aria-label': 'Follow ' + node.id,
          onclick: () => {
            if (isLine(node)) {
              this.search.value = this.filter = '';
              this.actions.select(node.id);
            } else this.actions.jump(node.id);
          },
        },
        icon(entry.icon, 15),
        h('span', {}, h('small', {}, entry.name), text),
        icon(ChevronRight, 14),
      );
      stack.append(row);
    }
    return stack;
  }
}
