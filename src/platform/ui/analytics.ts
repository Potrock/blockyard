import { ChartColumn, Download, X, createElement } from 'lucide';
import { h } from './dom';
import type { CreatorReport, GameDay, PlayMetrics } from '../analytics';
import './analytics.css';

const number = (n: number) => n.toLocaleString();
const duration = (seconds: number) => seconds < 60 ? number(Math.round(seconds)) + 's' : seconds < 3600 ?
  Math.round(seconds / 60) + 'm' : Math.floor(seconds / 3600) + 'h ' + Math.floor(seconds % 3600 / 60) + 'm';
const percent = (n: number, d: number) => d ? Math.round(100 * n/d) + '%' : '—';
const day = (key: string) => new Date(key + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const button = (label: string, onclick: () => void) => h<'button'>('button', { type: 'button', onclick }, label);
const icon = (i: typeof X) => createElement(i, { 'aria-hidden': 'true' });
const fig = (name: string, value: string, note: string) => h('div.insight-figure', {}, h('span', {}, name),
  h('strong', {}, value), h('small', {}, note));

function download(game: string, data: PlayMetrics) {
  // Only generated dates and numbers go into the cells, never user-entered labels.
  const rows = data.days.map((d) => [d.day,d.plays,d.signedIn,d.guests,d.seconds].join(','));
  const csv = ['date_utc,plays,signed_in_players,guest_plays,seconds', ...rows, ''].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  h<'a'>('a', { href: url, download: game + '-daily-' + data.today + '.csv' }).click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function trend(data: PlayMetrics) {
  const metrics = { plays: 'Plays', signedIn: 'Players', guests: 'Guest plays', seconds: 'Play time' };
  type Metric = keyof typeof metrics;
  let metric: Metric = 'plays', span = 30;
  const stats = h('div.insight-figures'), controls = h('div.insight-switch');
  const modes = h('div.insight-switch');
  const axes = h('div.insight-axis');
  const graph = h('div.insight-graph', { role: 'group', 'aria-label': 'Daily activity in UTC' });
  const marker = h('strong.insight-focus', { role: 'status' });
  const dates = h('div.insight-dates');
  function redraw() {
    const days = data.days.slice(-span);
    const count = (k: Metric) => days.reduce((sum, d) => sum + d[k], 0);
    const plays = count('plays'), seconds = count('seconds'), guests = count('guests');
    stats.replaceChildren(
      fig('Plays', number(plays), number(guests) + ' as guests'),
      fig('Play time', duration(seconds), plays ? duration(seconds / plays) + ' per play' : 'No plays yet'),
      fig('Active days', days.filter((d) => d.plays).length + ' / ' + span, 'Including today'),
      fig('Signed-in plays', percent(plays - guests, plays), number(plays - guests) + ' plays'),
    );
    for (const btn of modes.children) btn.setAttribute('aria-pressed', String(btn.textContent === metrics[metric]));
    for (const btn of controls.children) btn.setAttribute('aria-pressed', String(btn.textContent === span + ' days'));
    const fmt = metric === 'seconds' ? duration : number;
    const top = Math.max(1, ...days.map((d) => d[metric]));
    const label = (d: GameDay) => day(d.day) + ' · ' + fmt(d[metric]) +
      (metric === 'signedIn' ? ' signed in' : metric === 'seconds' ? ' played' : ' ' + metrics[metric].toLowerCase());
    axes.replaceChildren(h('span', {}, fmt(top)), h('span', {}, '0'));
    const bars = days.map((d, i) => {
      const bar = h<'button'>('button', { type: 'button', 'aria-label': label(d), tabindex: -1 },
        h('i', { style: { height: (d[metric] ? Math.max(3, 100 * d[metric] / top) : 0) + '%' } }));
      const show = () => {
        graph.querySelector('.point')?.classList.remove('point');
        bar.classList.add('point');
        marker.textContent = label(d);
      };
      bar.onpointerenter = show;
      bar.onclick = show;
      bar.onfocus = () => {
        for (const child of graph.children) (child as HTMLElement).tabIndex = child === bar ? 0 : -1;
        show();
      };
      bar.onkeydown = (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? days.length - 1 : i + (e.key === 'ArrowRight' ? 1 : -1);
        bars[next]?.focus();
      };
      return bar;
    });
    graph.replaceChildren(...bars);
    bars[bars.length - 1].tabIndex = 0;
    bars[bars.length - 1].classList.add('point');
    marker.textContent = label(days[days.length - 1]);
    dates.replaceChildren(h('span', {}, day(days[0].day)), h('span', {}, day(days[Math.floor(days.length/2)].day)), h('span', {}, 'Today · UTC'));
  }
  for (const s of [7,30]) controls.append(button(s + ' days', () => { span = s; redraw(); }));
  for (const k of Object.keys(metrics) as Metric[]) modes.append(button(metrics[k], () => { metric = k; redraw(); }));
  redraw();
  return h('section.insight-chart', {}, h('div.insight-row', {}, h('h3', {}, 'Activity'), controls), stats,
    h('div.insight-row', {}, modes, marker), h('div.insight-plot', {}, axes, graph, dates));
}

function retention(data: PlayMetrics) {
  const items = data.retention.map((r) => h('div.insight-line', {}, h('span', {}, 'Day ' + r.day),
    h('strong', {}, percent(r.returned, r.eligible)), h('small', {}, r.eligible ?
      number(r.returned) + ' of ' + number(r.eligible) : 'Pending')));
  return h('section', {}, h('h3', {}, 'Player retention'), ...items,
    h('p', {}, 'Signed-in players who returned on that exact UTC day. The first recorded visit must be in the last 30 complete days. The return day must have ended.'),
    h('p', {}, 'First visits use 90 days of history.'));
}

function lengths(data: PlayMetrics) {
  const s = data.sessions;
  const counts = [s.under60,s.under300,s.under900,s.under1800,s.longer];
  const total = counts.reduce((sum, n) => sum + n, 0);
  return h('section', {}, h('h3', {}, 'Session length', h('small', {}, '30 days')),
    ...['Under 1 min', '1–5 min', '5–15 min', '15–30 min', '30 min +'].map((name,i) =>
      h('div.insight-bin', { title: number(counts[i]) + ' plays' }, h('span', {}, name),
        h('div', {}, h('i', { style: { width: total ? (100 * counts[i] / total) + '%' : '0' } })),
        h('strong', {}, percent(counts[i], total)))));
}

function releases(report: CreatorReport, data: PlayMetrics) {
  return h('details', {}, h('summary', {}, 'By release · 30 days'),
    ...data.releases.map((r) => h('div.insight-line', {}, h('code', { title: r.version ?? undefined },
      r.version ? r.version.slice(0, 12) + (r.version === report.version ? ' · live' : '') : 'Earlier builds'),
      h('strong', {}, number(r.plays) + ' plays'), h('small', {}, duration(r.seconds)))),
    h('p', {}, 'The build running in each room at the start of a play. Shows up to 30 builds.'));
}

function interest(r: CreatorReport) {
  const { saved, up, ratings } = r.interest;
  const credits = r.sales.reduce((n, sale) => n + sale.credits, 0);
  const units = r.sales.reduce((n, sale) => n + sale.units, 0);
  return h('section', {}, h('h3', {}, 'Community', h('small', {}, 'Current totals')),
    h('div.insight-figures', {},
      fig('Bookmarks', number(saved), 'Account saves'),
      fig('Liked', up === null ? '—' : percent(up, ratings), up === null ? 'After 3 ratings' : number(ratings) + ' ratings'),
      fig('Purchases', number(units), 'In-game products'),
      fig('Credits spent', number(credits), 'Virtual credits')),
    ...r.sales.map((s) => h('div.insight-line', {}, h('span', {}, s.kind), h('strong', {}, number(s.units) + ' sold'),
      h('small', {}, number(s.credits) + ' credits'))));
}

/** Shared by the owner's Studio project and Your games. Loaded on demand only. */
export async function openAnalytics(parent: HTMLElement, read: () => Promise<CreatorReport>) {
  const close = h('button', { 'aria-label': 'Close analytics', onclick: () => dialog.close() }, icon(X));
  const actions = h('div.insight-actions', {}, close);
  const title = h('h2', {}, 'Game analytics');
  const content = h('div.insight-body', {}, h('p', { role: 'status' }, 'Loading game analytics…'));
  const dialog = h<'dialog'>('dialog.insights', { 'aria-label': 'Game analytics' },
    h('header', {}, icon(ChartColumn), title, actions), content);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
  parent.append(dialog);
  dialog.showModal();
  try {
    const r = await read();
    if (!dialog.open) return;
    title.textContent = r.title;
    const data = r.activity;
    if (data) {
      const csv = button('Daily CSV', () => download(r.game, data));
      csv.prepend(icon(Download));
      actions.prepend(csv);
    }
    content.replaceChildren();
    if (data) {
      content.append(trend(data), h('div.insight-pair', {}, retention(data), lengths(data)));
      if (data.releases.length) content.append(releases(r, data));
    } else content.append(h('p', {}, 'Play history is unavailable on this server.'));
    content.append(interest(r), h('p', {}, 'Hosted games only. Studio previews are excluded. Updated ' + new Date(r.generated).toLocaleString() + '.'));
  } catch (err) {
    content.replaceChildren(h('p', { role: 'alert' }, err instanceof Error ? err.message : 'The report is unavailable.'));
  }
}
