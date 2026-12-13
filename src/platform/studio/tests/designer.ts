import { ArrowDown, ArrowUp, Copy, ListChecks, Plus, Trash2, SlidersHorizontal, Footprints } from 'lucide';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import { metrics, type TestMetric, type TestCheck, type TestPlan, type TestStep, type TestControls } from '../playtest-model';
import { countTicks, globalMetric, textMetric } from '../playtest-checks';
import { controlsText, seconds, stepTitle, reorder, resizeCrew, insertStep } from './plans';
import { field, numeric, integer, words, select, option } from './fields';

const availableKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyE', 'KeyF', 'KeyG'];
const keyName = (key: string) => key.replace(/^Key([A-Z])$/, '$1').replace('ShiftLeft', 'Shift');
const nth = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const button = (label: string, click: () => void) =>
  h<'button'>('button.studio-button', { type: 'button', onclick: click }, icon(Plus, 13), label);
type Panel = 'steps' | 'checks' | 'settings';

/** Change a bounded plan in memory. Studio sends the same fields a creator
 * can use with playtest_game. Nothing is sent while editing. */
export class TestDesigner {
  readonly root = h<'form'>('form.test-design', { 'aria-label': 'Design test', onsubmit: (event: Event) => event.preventDefault() });
  private nav = h('div.test-tabs');
  private editor = h('div.test-inspector');
  private list = h('div.test-steps', { 'aria-label': 'Test steps' });
  private time = h('span.test-duration');
  private step = 0;
  private player = 0;
  private panel: Panel = 'steps';

  constructor(
    private plan: TestPlan,
    private change: () => void,
    start = 0,
  ) {
    this.step = Math.max(0, Math.min(plan.steps.length - 1, start));
    this.draw();
  }

  private changed(redraw = false) {
    this.change();
    this.duration();
    if (redraw) this.draw();
  }

  private duration() {
    const ticks = countTicks(this.plan.steps);
    this.time.textContent = seconds(ticks) + ' · ' + ticks + '/900';
    this.time.classList.toggle('over', ticks > 900);
  }

  private show(panel: Panel) {
    if (!this.root.reportValidity()) return;
    this.panel = panel;
    this.draw();
  }

  private draw() {
    const { plan, panel } = this;
    const tabs = (
      [
        ['steps', 'Steps', Footprints, plan.steps.length],
        ['checks', 'Checks', ListChecks, plan.checks?.length ?? 0],
        ['settings', 'Setup', SlidersHorizontal, 0],
      ] as const
    ).map(([id, label, shape, total]) => {
      const tab = tool(shape, label, () => this.show(id), label + (total ? ' ' + total : ''));
      tab.setAttribute('aria-pressed', String(id === panel));
      return tab;
    });
    this.duration();
    this.nav.replaceChildren(...tabs, this.time);
    if (panel === 'steps') {
      this.root.replaceChildren(this.nav, h('div.test-sequence', {}, this.list, this.editor));
      this.drawSteps();
      this.drawControls();
    } else if (panel === 'checks') this.drawChecks();
    else this.drawSettings();
  }

  private drawSteps() {
    const { steps } = this.plan;
    const rows = steps.map((step, index) =>
      h<'button'>(
        'button.test-row',
        {
          type: 'button',
          'aria-pressed': String(index === this.step),
          'aria-label': 'Step ' + (index + 1) + ' · ' + stepTitle(step, index),
          onclick: () => {
            if (!this.root.reportValidity()) return;
            this.step = index;
            this.drawSteps();
            this.drawControls();
          },
        },
        h('small', {}, String(index + 1).padStart(2, '0')),
        h('span', {}, stepTitle(step, index)),
        h('code', {}, seconds(step.ticks)),
      ),
    );
    const add = button('Add step', () => this.add(false));
    add.disabled = steps.length >= 24 || countTicks(steps) >= 900;
    this.list.replaceChildren(...rows, add);
    const selected = rows[this.step];
    if (
      selected.offsetTop + selected.offsetHeight > this.list.scrollTop + this.list.clientHeight ||
      selected.offsetTop < this.list.scrollTop
    )
      this.list.scrollTop = selected.offsetTop - this.list.clientHeight / 2;
    if (
      selected.offsetLeft < this.list.scrollLeft ||
      selected.offsetLeft + selected.offsetWidth > this.list.scrollLeft + this.list.clientWidth
    )
      this.list.scrollLeft = selected.offsetLeft - (this.list.clientWidth - selected.offsetWidth) / 2;
  }

  private add(copy: boolean) {
    if (!this.root.reportValidity()) return;
    const index = copy ? this.step : this.plan.steps.length - 1;
    if (!insertStep(this.plan, index, copy)) return;
    this.step = index + 1;
    this.changed(true);
  }

  private move(delta: number) {
    if (!this.root.reportValidity()) return;
    const steps = this.plan.steps.slice();
    const [step] = steps.splice(this.step, 1);
    this.step += delta;
    steps.splice(this.step, 0, step);
    reorder(this.plan, steps);
    this.changed(true);
  }
  private remove() {
    const n = this.step + 1;
    if (this.plan.checks?.some((c) => c.step === n) && !confirm('Also remove the checks for step ' + n + '?')) return;
    reorder(
      this.plan,
      this.plan.steps.filter((_, i) => i !== this.step),
    );
    this.step = Math.min(this.step, this.plan.steps.length - 1);
    this.changed(true);
  }

  private drawControls() {
    const { plan, step, player } = this;
    const current = plan.steps[step];
    const up = tool(ArrowUp, 'Move step earlier', () => this.move(-1));
    const down = tool(ArrowDown, 'Move step later', () => this.move(1));
    const copy = tool(Copy, 'Duplicate step', () => this.add(true));
    const remove = tool(Trash2, 'Delete step', () => this.remove());
    up.disabled = !step;
    down.disabled = step === plan.steps.length - 1;
    copy.disabled = plan.steps.length === 24 || countTicks(plan.steps) + current.ticks > 900;
    remove.disabled = plan.steps.length === 1;
    const change = () => {
      this.changed();
      this.drawSteps();
      copy.disabled = plan.steps.length === 24 || countTicks(plan.steps) + current.ticks > 900;
    };
    const keys = current.inputs?.[player] ?? {};
    const tabs = nth(plan.players).map((n) =>
      h<'button'>(
        'button.studio-tool',
        {
          type: 'button',
          'aria-pressed': String(n === player + 1),
          onclick: () => {
            if (!this.root.reportValidity()) return;
            this.player = n - 1;
            this.drawControls();
          },
        },
        h('i.pilot-' + n),
        'Player ' + n,
      ),
    );
    const add = button('Check this step', () => this.newCheck(step + 1));
    add.disabled = (plan.checks?.length ?? 0) >= 16;
    this.editor.replaceChildren(
      h('div.test-line', {}, h('strong', {}, 'Step ' + (step + 1)), up, down, copy, remove),
      h(
        'div.test-fields',
        {},
        field(
          'Label',
          words('Step label', current.label, 48, 'Optional', (v) => {
            current.label = v.trim() || undefined;
            change();
          }),
        ),
        field(
          'Ticks',
          integer('Step ticks', current.ticks, 1, 300, (v) => {
            current.ticks = v;
            change();
          }),
          '30 ticks per second',
        ),
      ),
      h('div.test-pilots', {}, ...tabs),
      this.controls(current, keys),
      add,
    );
  }

  private controls(step: TestStep, input: TestControls) {
    const summary = h('span.test-controls-text');
    const keys = h('div.test-keys');
    const set = () => {
      const list = (step.inputs ??= []);
      while (list.length <= this.player) list.push({});
      list[this.player] = input;
      step.inputs = list;
      this.changed();
      this.drawSteps();
      summary.textContent = controlsText(input);
    };
    const extra = words('Other key codes', input.keys?.filter((k) => !availableKeys.includes(k)).join(' '), 395, 'KeyR Digit1', (value) => {
      const taken = input.keys?.filter((k) => availableKeys.includes(k)) ?? [];
      const more = value
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean);
      const all = [...new Set([...taken, ...more])];
      if (all.some((k) => !/^[A-Za-z][A-Za-z0-9]{0,31}$/.test(k)) || all.length > 12) {
        extra.setCustomValidity('Up to 12 key codes, such as KeyR and Digit1.');
        return;
      }
      extra.setCustomValidity('');
      input.keys = all.length ? all : undefined;
      set();
      drawKeys();
    });
    const drawKeys = () => {
      const down = input.keys ?? [];
      keys.replaceChildren(
        ...availableKeys.map((code) =>
          h<'button'>(
            'button.test-key',
            {
              type: 'button',
              'aria-pressed': String(down.includes(code)),
              title: code,
              disabled: down.length >= 12 && !down.includes(code),
              onclick: () => {
                const next = down.includes(code) ? down.filter((k) => k !== code) : [...down, code];
                input.keys = next.length ? next : undefined;
                set();
                drawKeys();
                (keys.children[availableKeys.indexOf(code)] as HTMLElement).focus({ preventScroll: true });
              },
            },
            keyName(code),
          ),
        ),
      );
    };
    drawKeys();
    summary.textContent = controlsText(input);
    return h(
      'div.test-inputs',
      {},
      h('div.test-held', {}, h('span', {}, 'Hold keys'), summary),
      keys,
      h(
        'div.test-fields.equal',
        {},
        field(
          'Click',
          select(
            'Mouse button',
            input.click ?? '',
            [option('', 'None'), option('primary', 'Primary'), option('secondary', 'Secondary')],
            (v) => {
              input.click = (v || undefined) as TestControls['click'];
              set();
            },
          ),
        ),
        field(
          'Dialogue',
          select(
            'Dialogue choice',
            input.answer ?? '',
            [option('', 'None'), option('yes', 'First answer'), option('no', 'Second answer'), option('close', 'Dismiss')],
            (v) => {
              input.answer = (v || undefined) as TestControls['answer'];
              set();
            },
          ),
        ),
      ),
      h(
        'div.test-fields.equal',
        {},
        field(
          'Yaw (°)',
          numeric('Yaw', input.yaw, { min: -360, max: 360, placeholder: 'Keep' }, (v) => {
            input.yaw = v;
            set();
          }),
          '0 points north, 90 points west',
        ),
        field(
          'Pitch (°)',
          numeric('Pitch', input.pitch, { min: -89, max: 89, placeholder: 'Keep' }, (v) => {
            input.pitch = v;
            set();
          }),
          'Positive looks up',
        ),
      ),
      field('Other keys', extra, 'Space-separated KeyboardEvent codes'),
    );
  }

  private newCheck(step?: number) {
    if (!this.root.reportValidity()) return;
    const checks = (this.plan.checks ??= []);
    if (checks.length >= 16) return;
    checks.push({ metric: 'distance', step, player: this.player + 1, min: 1 });
    this.plan.checks = checks;
    this.panel = 'checks';
    this.changed(true);
    this.root.querySelector('.test-check:last-of-type')?.scrollIntoView({ block: 'nearest' });
  }

  private drawChecks() {
    const checks = this.plan.checks ?? [];
    const add = button('Add check', () => this.newCheck());
    add.disabled = checks.length >= 16;
    const body = h(
      'div.test-checks',
      {},
      ...checks.map((c, index) => this.check(c, index)),
      add,
      h(
        'p.studio-hint',
        {},
        'Use at least one inclusive bound. Text and yes/no checks return 1 for a match and 0 otherwise. Messages count matching HUD updates through that step.',
      ),
    );
    this.root.replaceChildren(this.nav, body);
  }

  private check(c: TestCheck, index: number) {
    const { plan } = this;
    const change = () => this.changed();
    const source = globalMetric(c.metric)
      ? null
      : field(
          'Player',
          select(
            'Check player',
            c.player ?? 1,
            nth(plan.players).map((n) => option(n, 'P' + n)),
            (v) => {
              c.player = Number(v);
              change();
            },
          ),
        );
    const step = select(
      'Check at',
      c.step ?? '',
      [option('', 'Finish'), option(0, 'Spawn'), ...plan.steps.map((s, i) => option(i + 1, i + 1 + ' · ' + stepTitle(s, i)))],
      (v) => {
        c.step = v === '' ? undefined : Number(v);
        change();
      },
    );
    const metric = select(
      'Metric',
      c.metric,
      metrics.map((key) => option(key, key[0].toUpperCase() + key.slice(1))),
      (v) => {
        c.metric = v as TestMetric;
        if (globalMetric(c.metric)) delete c.player;
        if (!textMetric(c.metric)) delete c.contains;
        this.changed(true);
      },
    );
    const remove = tool(Trash2, 'Remove check ' + (index + 1), () => {
      plan.checks?.splice(index, 1);
      this.changed(true);
    });
    return h(
      'section.test-check',
      { 'aria-label': 'Check ' + (index + 1) },
      h('div.test-line', {}, h('strong', {}, 'Check ' + (index + 1)), remove),
      h('div.test-fields.check-when', {}, field('At', step), source, field('Metric', metric)),
      textMetric(c.metric)
        ? field(
            'Contains',
            words('Contains', c.contains, 120, 'Any text', (v) => {
              c.contains = v.trim() || undefined;
              change();
            }),
          )
        : null,
      h(
        'div.test-fields.equal',
        {},
        field(
          'Minimum',
          numeric('Minimum', c.min, {}, (v) => {
            c.min = v;
            change();
          }),
        ),
        field(
          'Maximum',
          numeric('Maximum', c.max, {}, (v) => {
            c.max = v;
            change();
          }),
        ),
      ),
    );
  }

  private drawSettings() {
    const { plan } = this;
    const players = select(
      'Players',
      plan.players,
      nth(4).map((n) => option(n, n === 1 ? '1 player' : n + ' players')),
      (v) => {
        const n = Number(v);
        const removes =
          plan.checks?.some((c) => (c.player ?? 1) > n) ||
          plan.steps.some((s) => s.inputs?.slice(n).some((input) => controlsText(input) !== 'Idle'));
        if (removes && !confirm('Remove the extra players and their controls and checks?')) {
          players.value = String(plan.players);
          return;
        }
        resizeCrew(plan, n);
        this.player = Math.min(n - 1, this.player);
        this.changed(true);
      },
    );
    const probes = plan.probes ?? [];
    const add = button('Add block probe', () => {
      if (!this.root.reportValidity()) return;
      probes.push({ x: 0, y: 69, z: 0 });
      plan.probes = probes;
      this.changed(true);
    });
    add.disabled = probes.length >= 32;
    const rows = probes.map((p, i) =>
      h(
        'div.test-probe',
        {},
        ...(['x', 'y', 'z'] as const).map((k) =>
          field(
            k.toUpperCase(),
            integer('Probe ' + (i + 1) + ' ' + k, p[k], k === 'y' ? 0 : -1000000, k === 'y' ? 255 : 1000000, (v) => {
              p[k] = v;
              this.changed();
            }),
          ),
        ),
        tool(Trash2, 'Delete probe ' + (i + 1), () => {
          probes.splice(i, 1);
          this.changed(true);
        }),
      ),
    );
    this.root.replaceChildren(
      this.nav,
      h(
        'div.test-settings',
        {},
        h('strong', {}, 'Guest room'),
        h(
          'div.test-fields.equal',
          {},
          field('Players', players),
          field(
            'World seed',
            integer('World seed', plan.seed, 0, 4294967295, (v) => {
              plan.seed = v;
              this.changed();
            }),
          ),
        ),
        field(
          'Map radius',
          integer('Map radius', plan.radius, 4, 32, (v) => {
            plan.radius = v;
            this.changed();
          }),
        ),
        h(
          'p.studio-hint',
          {},
          'Runs in a fresh room at 30 ticks per second. Saved worlds and player accounts stay untouched. A game may specify its own seed.',
        ),
        h('strong', {}, 'Inspect blocks at finish'),
        ...rows,
        add,
      ),
    );
  }
}
