import { Monitor, Smartphone } from 'lucide';
import { panelPlaces, type CounterPanel, type LogicGraph, type LogicNode } from '../../api/logic';
import { choiceWidget, counterData, counterWidget } from '../../api/logic-ui';
import { h } from '../../ui/dom';
import type { PlainData, WidgetWire } from '../../ui/markup';
import { compileWidget, WidgetView } from '../../ui/widgets';
import type { Project } from '../project';
import { tool } from '../source';

type Anchor = CounterPanel['at'];
type Choice = Extract<LogicNode, { type: 'choice' }>;
const anchors: Anchor[] = ['top-left', 'top-right', 'left', 'right', 'bottom-left', 'bottom-right'];
export const labelAt = (at: Anchor) => at[0].toUpperCase() + at.slice(1).replace('-', ' ');
export function locationPicker(anchor: Anchor, click: (place: Anchor) => void) {
  return h(
    'div.lg-places',
    { 'aria-label': 'Panel position' },
    ...anchors.map((place) =>
      h(
        'button',
        {
          type: 'button',
          title: labelAt(place),
          'aria-label': labelAt(place),
          'aria-pressed': String(anchor === place),
          onclick: () => click(place),
        },
        h('i'),
      ),
    ),
  );
}

/** Render the same scoped widget definitions as gameplay. The preview never sends
 * actions to a game and cannot mutate the project when a dialogue is clicked. */
export function widget(id: string, definition: WidgetWire, data: PlainData, action: (key: string) => void = () => {}) {
  // Match the simulated display size even when editing a phone HUD from a desktop.
  const css = definition.css
    ?.replaceAll('@media', '@container')
    .replaceAll(/(\d+)vw/g, '$1cqw')
    .replaceAll('),(max-width:', ') or (max-width:');
  const def = compileWidget('lgPreview' + id, { ...definition, css })!;
  const view = new WidgetView(def, data, action);
  view.root.prepend(h('style', {}, def.css));
  return view.root;
}

export class Preview {
  readonly root = h('div.lg-preview');
  private host = h('div.lg-monitor');
  private frame = h('div.lg-screen');
  private game = h('div.gw-layer');
  private prompt = h('div.lg-prompt.widget-dialogue');
  private demo = h<'select'>('select.lg-dropdown', { 'aria-label': 'Dialogue preview' });
  private amount = h<'input'>('input', { type: 'range', min: 0, max: 100, value: '60', 'aria-label': 'Sample progress' });
  private stats = h('span');
  private size = h('span');
  private phone = false;
  private graph: LogicGraph = { nodes: [] };
  private active = 0;
  private desktop = tool(Monitor, 'Desktop preview', () => this.screen(false));
  private mobile = tool(Smartphone, 'Phone preview', () => this.screen(true));
  private ro = new ResizeObserver(() => this.fit());
  constructor(
    p: Project,
    private select: (i: number, at?: Anchor) => void,
    private note: (text: string) => void,
  ) {
    const photo = h('img', { src: p.cover || '/studio/templates/' + p.template + '.webp', alt: '', draggable: false });
    this.frame.append(photo, this.game, this.prompt);
    this.host.append(this.frame);
    this.root.append(
      h('div.lg-presentation', {}, this.desktop, this.mobile, this.size, this.demo),
      this.host,
      h('label.lg-progress', {}, h('span', {}, 'Sample progress'), this.amount, this.stats),
    );
    this.amount.oninput = () => this.paint();
    this.demo.onchange = () => this.paint();
    this.ro.observe(this.host);
    this.screen(matchMedia('(max-width:640px)').matches);
  }
  dispose() {
    this.ro.disconnect();
  }
  private screen(phone: boolean) {
    this.phone = phone;
    this.desktop.setAttribute('aria-pressed', String(!phone));
    this.mobile.setAttribute('aria-pressed', String(phone));
    this.fit();
  }
  private fit() {
    const w = this.phone ? 390 : 1120,
      h = this.phone ? 780 : 660;
    const scale = Math.min(this.host.clientWidth / w, this.host.clientHeight / h, 1.25);
    this.frame.style.width = w + 'px';
    this.frame.style.height = h + 'px';
    this.frame.style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
    this.size.textContent = w + ' × ' + h;
    this.frame.classList.toggle('phone', this.phone);
  }
  private drag(e: PointerEvent, i: number, box: HTMLElement) {
    if (e.button !== 0) return;
    const { left, top, width, height } = this.frame.getBoundingClientRect();
    let dest: Anchor | undefined;
    const grid = h('div.lg-dropgrid', {}, ...anchors.map((a) => h('div', { 'data-at': a }, labelAt(a))));
    box.setPointerCapture(e.pointerId);
    box.onpointermove = (p) => {
      if (p.pointerId !== e.pointerId || (!dest && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 6)) return;
      if (!grid.isConnected) this.frame.append(grid);
      const x = p.clientX - left,
        y = p.clientY - top;
      dest = anchors[Math.max(0, Math.min(2, Math.floor((y / height) * 3))) * 2 + Number(x >= width / 2)];
      for (const cell of grid.children) cell.classList.toggle('active', cell.getAttribute('data-at') === dest);
    };
    const stop = (p: PointerEvent) => {
      if (p.pointerId !== e.pointerId) return;
      grid.remove();
      box.onpointermove = box.onpointerup = box.onpointercancel = box.onlostpointercapture = null;
      if (p.type === 'pointerup') this.select(i, dest);
    };
    box.onpointerup = box.onpointercancel = box.onlostpointercapture = stop;
  }
  private paint() {
    const progress = Number(this.amount.value);
    this.stats.textContent = progress + '%';
    this.game.replaceChildren();
    for (const a of panelPlaces) {
      const stack = h('div.gw-slot.gw-' + a);
      this.graph.panels?.forEach((p, i) => {
        if (p.at !== a) return;
        const view = widget('Counter' + i, counterWidget(p), counterData(p, Math.round((progress * p.goal) / 100)));
        view.classList.add('lg-live');
        view.classList.toggle('active', i === this.active);
        view.tabIndex = 0;
        view.setAttribute('role', 'button');
        view.setAttribute('aria-label', 'Edit ' + p.title);
        view.onpointerdown = (e) => this.drag(e, i, view);
        view.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.select(i);
          }
        };
        stack.append(view);
      });
      if (stack.childElementCount) this.game.append(stack);
    }
    const n = this.graph.nodes.find((n): n is Choice => n.type === 'choice' && n.id === this.demo.value);
    this.prompt.hidden = !n;
    this.prompt.replaceChildren();
    if (n)
      this.prompt.append(
        widget('Question', choiceWidget, { id: 'preview', text: n.text, title: n.title, yes: n.yes, no: n.no }, (key) => {
          const dest = key === 'yes' ? n.next : n.otherwise;
          this.note(dest ? 'This choice continues to “' + dest + '”.' : 'This choice ends the sequence.');
        }),
      );
  }
  show(g: LogicGraph, active: number, dialogue?: string) {
    this.graph = g;
    this.active = active;
    const current = dialogue ?? this.demo.value;
    this.demo.replaceChildren(
      h('option', { value: '' }, 'Panels only'),
      ...g.nodes.filter((n): n is Choice => n.type === 'choice').map((n) => h('option', { value: n.id }, n.title + ' · ' + n.id)),
    );
    this.demo.value = current;
    if (this.demo.selectedIndex < 0) this.demo.selectedIndex = 0;
    this.demo.hidden = this.demo.options.length < 2;
    this.paint();
    this.fit();
  }
}
