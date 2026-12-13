import { ArrowLeft, ArrowRight, CircleCheck, CircleX, Pencil, MessageSquare, MapPin, ArrowUp } from 'lucide';
import { h } from '../../ui/dom';
import { icon, tool } from '../source';
import type { TestPlan, TestFrame, TestResponse, TestReport, TestPlayer } from '../playtest-model';
import { checkTarget, checkBounds, describeCheck, failedCheck } from '../playtest-checks';
import { controlsText, seconds, stepTitle } from './plans';

type Actions = { ask(step: number): void; edit(step: number): void; canAsk: boolean };
const ink = '#15212f';
const colours = ['#9feaff', '#ff9bc9', '#c6a1ff', '#ffab76'];
const position = (p: { x: number; y: number; z: number }) => [p.x, p.y, p.z].map((n) => n.toFixed(1)).join('  ');

/** The image is always the final terrain and nearby objects. Only the
 * path overlay changes. We never run the game's client to replay a test. */
function drawPaths(canvas: HTMLCanvasElement, report: TestReport, frame: TestFrame) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { grid } = report.world;
  const scale = canvas.width / grid.rows.length;
  const x = (v: number) => (v - grid.x) * scale,
    z = (v: number) => (v - grid.z) * scale;
  const clamp = (v: number) => Math.min(canvas.width - 23, Math.max(23, v));
  const trail = report.trail ?? report.frames.map((f) => ({ tick: f.tick, players: f.players.map((p) => [p.x, p.z]) }));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = ctx.lineJoin = 'round';
  const circle = (x: number, y: number, r: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  frame.players.forEach((p, i) => {
    const colour = colours[i];
    ctx.beginPath();
    let pending = false;
    for (const sample of trail) {
      const point = sample.players[i];
      if (!point) continue;
      const px = x(point[0]),
        py = z(point[1]);
      if (sample.tick > frame.tick && !pending) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.strokeStyle = colour;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x(p.x), z(p.z));
        pending = true;
      }
      ctx.lineTo(px, py);
    }
    if (pending) {
      ctx.globalAlpha = 0.52;
      ctx.setLineDash([7, 15]);
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    const from = report.frames[0].players[i];
    circle(x(from.x), z(from.z), 16, ink);
    circle(x(from.x), z(from.z), 12, colour);
    circle(x(from.x), z(from.z), 7, ink);
  });
  // Players spawn together. Fan the labels out from their true position
  // rather than letting the last one cover everyone else's number.
  const occupied: [number, number][] = [];
  frame.players.forEach((p, i) => {
    const px = x(p.x),
      py = z(p.z);
    const edgeX = clamp(px),
      edgeY = clamp(py);
    let cx = edgeX,
      cy = edgeY;
    for (let n = 0; n < 16 && occupied.some(([a, b]) => Math.hypot(cx - a, cy - b) < 54); n++) {
      const theta = (n * Math.PI) / 4;
      const radius = n < 8 ? 65 : 130;
      cx = clamp(edgeX + radius * Math.cos(theta));
      cy = clamp(edgeY + radius * Math.sin(theta));
    }
    occupied.push([cx, cy]);
    const colour = colours[i];
    if (cx !== edgeX || cy !== edgeY) {
      ctx.beginPath();
      ctx.moveTo(edgeX, edgeY);
      ctx.lineTo(cx, cy);
      ctx.lineWidth = 8;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = colour;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(px === edgeX && py === edgeY ? (-p.yaw * Math.PI) / 180 : Math.atan2(px - edgeX, edgeY - py));
    ctx.beginPath();
    ctx.moveTo(-15, -16);
    ctx.lineTo(0, -43);
    ctx.lineTo(15, -16);
    ctx.closePath();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
    circle(cx, cy, 25, ink);
    circle(cx, cy, 20, colour);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px system-ui';
    ctx.fillText(String(i + 1), cx, cy + 1);
  });
}

function playerFacts(p: TestPlayer, plan: TestPlan, index: number, beyond: boolean) {
  const d = p.dialogue;
  const badges = [
    !p.alive ? 'Down' : p.grounded ? 'Grounded' : 'Airborne',
    p.finished ? 'Goal reached' : '',
    p.held,
    p.leftProp ? 'Left · ' + p.leftProp : '',
    p.rightProp ? 'Right · ' + p.rightProp : '',
    p.vehicle,
    p.talk ? 'Talk · ' + p.talk : '',
    beyond ? 'Outside map' : '',
  ].filter(Boolean);
  const action = index ? controlsText(plan.steps[index - 1]?.inputs?.[p.player - 1]) : 'Spawn';
  return h(
    'div.trial-player',
    {},
    h(
      'div.test-line',
      {},
      h('i.pilot-' + p.player),
      h('strong', {}, 'Player ' + p.player),
      h('span', {}, p.distance.toFixed(1) + ' m · ' + p.health + ' HP'),
    ),
    h('code', {}, position(p)),
    h('div.trial-input', {}, h('kbd', {}, action), h('span', {}, badges.join(' · '))),
    d
      ? h(
          'div.trial-talk',
          {},
          h('strong', {}, d.title),
          h('span', {}, d.text),
          h('small', {}, [d.yes, d.no].filter(Boolean).join('  /  ')),
        )
      : null,
  );
}

export function testResults(result: TestResponse, plan: TestPlan, actions: Actions) {
  const { report, errors, summary, elapsedMs, image } = result;
  const box = h('div.test-outcome');
  const title = h(
    'div.lab-summary.' + (report?.passed ? 'passed' : 'failed'),
    {},
    summary,
    h('span', {}, elapsedMs + ' ms · ' + result.revision.slice(0, 7)),
  );
  box.append(title, ...errors.map((e) => h('pre.studio-alert', {}, e)));
  if (!report) return box;
  const { frames, world, checks } = report;
  const total = frames.length - 1;
  const firstIssue = checks.filter((c) => !c.passed).sort((a, b) => a.tick - b.tick)[0];
  let index = firstIssue
    ? Math.max(
        0,
        frames.findIndex((frame) => frame.tick === firstIssue.tick),
      )
    : total;
  const overlay = h<'canvas'>('canvas.trial-paths', { width: 960, height: 960, 'aria-label': 'Player paths' });
  const map = h(
    'div.trial-map',
    {},
    image ? h('img', { src: 'data:image/png;base64,' + image.data, alt: 'Overhead map of the terrain at finish' }) : null,
    overlay,
    h('span.trial-north', {}, icon(ArrowUp, 13), 'N'),
  );
  const figure = h('figure', {}, map, h('figcaption', {}, 'Terrain at finish · 4 blocks per square'));
  const headline = h('strong');
  const time = h('code');
  const facts = h('div.lab-facts');
  const slider = h<'input'>('input.trial-slider', { type: 'range', min: 0, max: total, step: 1, 'aria-label': 'Test checkpoint' });
  const previous = tool(ArrowLeft, 'Previous checkpoint', () => seek(index - 1));
  const next = tool(ArrowRight, 'Next checkpoint', () => seek(index + 1));
  const edit = tool(Pencil, 'Edit this step', () => actions.edit(index));
  const ask = tool(
    MessageSquare,
    'Ask assistant about this test',
    () => actions.ask(index),
    actions.canAsk ? 'Ask assistant' : 'Save & ask',
  );
  const nav = h('div.trial-nav', {}, h('div.test-line', {}, headline, edit, ask), h('div.test-line', {}, previous, slider, next, time));
  const ticks = h(
    'div.trial-ticks',
    {},
    ...frames.map((frame, i) => {
      const issues = checks.some((c) => !c.passed && c.tick === frame.tick);
      const text = (i ? stepTitle(plan.steps[i - 1], i - 1) : 'Spawn') + ' · ' + seconds(frame.tick);
      return h(
        'button' + (issues ? '.issue' : ''),
        { type: 'button', title: text, 'aria-label': 'Jump to ' + text, onclick: () => seek(i) },
        i ? String(i) : icon(MapPin, 11),
      );
    }),
  );
  const issue = h('div.trial-issue', { role: 'status' });
  nav.append(ticks, issue);
  const tests = h('div.trial-checks');
  const goToTick = (tick: number) => {
    seek(frames.findIndex((f) => f.tick >= tick));
    nav.scrollIntoView({ block: 'nearest' });
  };
  const rows = checks.map((c) => {
    const status = c.passed ? 'passed' : 'failed';
    const observed = c.observed === undefined ? String(c.actual) : c.observed || 'None';
    return h(
      'button.trial-check.' + status,
      { type: 'button', title: describeCheck(c), onclick: () => goToTick(c.tick) },
      icon(c.passed ? CircleCheck : CircleX, 14),
      h('small', {}, c.step === undefined ? 'Finish' : c.step ? 'Step ' + c.step : 'Spawn'),
      h('span', {}, checkTarget(c) + ' ' + checkBounds(c)),
      h('code', {}, observed),
    );
  });
  if (checks.length) tests.append(h('h3', {}, 'Checks · ' + checks.filter((c) => c.passed).length + '/' + checks.length), ...rows);
  const feed = h('div.lab-feed', {}, h('h3', {}, 'Game messages'));
  for (const event of report.events)
    feed.append(
      h(
        'button.trial-event',
        { type: 'button', onclick: () => goToTick(event.tick) },
        h('code', {}, seconds(event.tick)),
        h('span', {}, event.shared ? 'All' : 'P' + event.player),
        h('span', {}, event.text),
      ),
    );
  const objects = h('div.trial-objects', {}, h('h3', {}, 'At finish'));
  const last = frames[total];
  for (const [kind, name, count] of [
    ['pickup', 'Pickups', last.pickups],
    ['entity', 'Entities', last.entities],
    ['prop', 'Props', last.props],
  ] as const) {
    const around = world.objects.filter((o) => o.kind === kind).length;
    objects.append(h('div.lab-objects', {}, h('i.' + kind), name, h('span', {}, around + ' of ' + count + ' nearby')));
  }
  for (const point of world.blocks)
    objects.append(
      h('div.lab-objects', {}, h('code', {}, [point.x, point.y, point.z].join(' ')), h('span', {}, point.block ?? 'Not loaded')),
    );
  const seek = (to: number) => {
    index = Math.min(Math.max(0, to), total);
    const f = frames[index];
    const label = index ? 'Step ' + index + ' · ' + stepTitle(plan.steps[index - 1], index - 1) : 'At spawn';
    headline.textContent = label;
    headline.title = label;
    previous.disabled = !index;
    next.disabled = index === total;
    edit.disabled = !index;
    slider.value = String(index);
    slider.setAttribute('aria-valuetext', label + ' at ' + seconds(f.tick));
    slider.style.setProperty('--progress', (index / total) * 100 + '%');
    time.textContent = seconds(f.tick) + ' / ' + seconds(report.ticks);
    Array.from(ticks.children).forEach((item, n) => item.setAttribute('aria-pressed', String(n === index)));
    const active = ticks.children[index] as HTMLElement;
    if (active.offsetLeft < ticks.scrollLeft || active.offsetLeft + active.offsetWidth > ticks.scrollLeft + ticks.clientWidth)
      ticks.scrollLeft = active.offsetLeft - ticks.clientWidth / 2;
    const missed = checks.filter((c) => !c.passed && c.tick === f.tick);
    issue.hidden = missed.length === 0;
    issue.replaceChildren(
      ...missed.map((c) => {
        const shown =
          c.metric === 'messages' && c.contains && c.actual === 0
            ? report.events
                .slice()
                .reverse()
                .find((e) => e.tick <= f.tick && (e.shared || e.player === (c.player ?? 1)))
            : undefined;
        return h(
          'div',
          {},
          icon(CircleX, 14),
          h('span', {}, failedCheck(c), shown ? h('small', {}, 'Last message · ' + shown.text) : null),
        );
      }),
    );
    rows.forEach((row, n) => row.classList.toggle('current', checks[n].tick === f.tick));
    drawPaths(overlay, report, f);
    const { grid } = world;
    facts.replaceChildren(
      h(
        'div.test-line',
        {},
        h('strong', {}, index === total ? 'Final positions' : index ? 'Player state' : 'Starting positions'),
        h('code', {}, 'Tick ' + f.tick),
      ),
      ...f.players.map((p) =>
        playerFacts(p, plan, index, p.x < grid.x || p.x >= grid.x + grid.rows.length || p.z < grid.z || p.z >= grid.z + grid.rows.length),
      ),
      h('p.studio-hint', {}, f.entities + ' entities · ' + f.props + ' props · ' + f.pickups + ' pickups'),
      ...(f.characters ?? []).map((actor) => h('div.test-line.trial-actor', {}, h('strong', {}, actor.id), h('code', {}, position(actor)))),
    );
  };
  slider.oninput = () => seek(Number(slider.value));
  box.append(nav, h('div.lab-overview', {}, figure, facts), tests);
  if (report.events.length) box.append(feed);
  box.append(objects);
  seek(index);
  return box;
}
