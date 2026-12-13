import { courseTime, type CoursePlan, type CourseProgress } from '@platform/art';
import type { Client, ClientKit } from '@platform/client';
import { el } from './hud/dom';

const css = `
.by-run{position:absolute;inset:0;--tint:#ffcc58;color:#fffbeb;
 font:650 14px/1.18 'Barlow',system-ui,sans-serif;font-variant-numeric:tabular-nums;text-shadow:none}
.by-run [hidden],.by-run[hidden]{display:none!important}
.by-run-score,.by-run-message{position:absolute;left:50%;transform:translateX(-50%);background:linear-gradient(110deg,#12223af2,#131d32ec);
 border:1px solid #ffffff39;border-bottom-color:#080b1466;box-shadow:0 3px 8px #0c162733,0 1px 0 #fff2 inset;display:flex;align-items:center}
.by-run-score{top:18px;gap:13px;padding:10px 15px 10px 12px;border-radius:15px}
.by-run-badge{display:grid;place-items:center;background:#0004;border-radius:10px;color:var(--tint);
 width:38px;height:38px;box-shadow:inset 0 0 0 1px #fff2}
.by-run-badge img,.by-run-badge canvas{display:block;height:26px;width:26px;image-rendering:pixelated}
.by-run-name,.by-run-clock strong{font:700 20px/1 'Barlow Condensed',system-ui,sans-serif}
.by-run-name{display:flex;gap:12px;align-items:baseline;justify-content:space-between;white-space:nowrap}
.by-run-name span{color:var(--tint);font-size:15px;letter-spacing:1.5px;text-transform:uppercase}
.by-run-count{min-width:104px}
.by-run-row{display:flex;gap:3px;height:5px;margin:7px 0 2px}
.by-run-row i{flex:1;background:#ffffff27;border-radius:2px;transition:background .12s}
.by-run-row i.is-past{background:var(--tint)}
.by-run-clock{display:grid;gap:2px;border-left:1px solid #fff3;padding:0 0 0 14px;min-width:79px}
.by-run-clock label{color:#b2c6d7;letter-spacing:.86px;font-size:10px;text-transform:uppercase}
.by-run-clock strong{letter-spacing:.55px;font-family:'Barlow',system-ui,sans-serif;font-size:18px}
.by-run-message{bottom:7%;border-radius:14px;gap:10px;padding:8px 13px;font-size:15px;line-height:1.2;white-space:nowrap}
.by-run-message kbd{font:700 13px/21px 'Barlow',system-ui,sans-serif;min-width:23px;border-radius:5px;box-shadow:0 2px #866239;
 padding:0 5px;background:var(--tint);color:#162235;text-align:center}
.by-run-split{position:absolute;left:50%;transform:translateX(-50%);top:85px;padding:4px 10px;color:white;font-size:12px;
 border-radius:8px;background:#12213ac9;letter-spacing:.22px;white-space:nowrap}
@media(max-width:620px),(max-height:480px){
 .by-run-score{gap:8px;top:9px;padding:7px 10px;border-radius:12px}
 .by-run-count{min-width:83px}
 .by-run-clock{min-width:63px;padding-left:9px}
 .by-run-clock strong{font-size:15px}
 .by-run-badge{height:29px;width:29px}.by-run-badge img,.by-run-badge canvas{width:21px;height:21px}
 .by-run-name span{font-size:13px;letter-spacing:.85px}.by-run-name{font-size:17px}
 .by-run-split{top:59px;font-size:11px}
 .by-run-message{font-size:13px;bottom:6%}
 .gamehud:has(.by-run) .radar.in-slot{width:calc(88px / var(--hud-zoom,1));height:calc(88px / var(--hud-zoom,1))}
}
@media(max-width:410px){.by-run-badge{display:none}.by-run-message{bottom:28%}}
`;

function badge(plan: CoursePlan) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const g = tile.getContext('2d')!;
  const pattern =
    plan.kind === 'hunt'
      ? [
          '',
          '  rrrrr  rrrrr',
          ' rrrrrrrrrrrrrr',
          'rrppprrrrrrrrrrr',
          'rrprrrrrrrrrrrrr',
          'rrrrrrrrrrrrrrrr',
          'rrrrrrrrrrrrrrrr',
          'srrrrrrrrrrrrrrs',
          ' srrrrrrrrrrrrs',
          '  srrrrrrrrrrs',
          '   srrrrrrrrs',
          '    srrrrrrs',
          '     srrrrs',
          '      srrs',
          '       ss',
        ]
      : plan.kind === 'jumps'
        ? [
            '       ff',
            '      fwwf',
            '     fwwwwf',
            '    fwwwwwwf',
            '   fwwwwwwwwf',
            '  fwwwwffwwwwf',
            ' fwwwff  ffwwwf',
            ' fff        fff',
            '       ff',
            '      ffff',
            '     ffffff',
            '    ffffffff',
            '   ffff  ffff',
            '   ff      ff',
          ]
        : [
            ' ww',
            ' wwfffbbbfffbbb',
            ' wwfffbbbfffbbb',
            ' wwfffbbbfffbbb',
            ' wwbbbwwwbbbwww',
            ' wwbbbwwwbbbwww',
            ' wwbbbwwwbbbwww',
            ' wwfffbbbfffbbb',
            ' wwfffbbbfffbbb',
            ' wwfffbbbfffbbb',
            ' ww',
            ' ww',
            ' ww',
            ' ww',
          ];
  for (const [y, line] of pattern.entries())
    for (const [x, p] of [...line].entries()) {
      if (p === ' ') continue;
      g.fillStyle =
        p === 'r'
          ? '#fa4668'
          : p === 'p'
            ? '#fff'
            : p === 's'
              ? '#bb264b'
              : p === 'w'
                ? '#fff8df'
                : p === 'b'
                  ? '#4c5679'
                  : plan.kind === 'jumps'
                    ? '#51f7ef'
                    : '#ffb837';
      g.fillRect(x, y + 1, 1, 1);
    }
  return tile;
}

function panel(plan: CoursePlan, client: Client) {
  const remove = client.hud.style(css);
  const row = plan.points.map(() => el('i'));
  const goal = el('span'),
    number = el('b'),
    digits = el('strong'),
    split = el('.by-run-split');
  const count = el('.by-run-count', el('.by-run-name', goal, number), el('.by-run-row', ...row));
  const clock = el('.by-run-clock', el('label', plan.kind === 'rover' || plan.kind === 'hunt' ? 'Crew time' : 'Time'), digits);
  const key = el('kbd'),
    hint = el('span'),
    task = el('.by-run-message', key, hint);
  const root = el('.by-run', el('.by-run-score', el('.by-run-badge', badge(plan)), count, clock), split, task);
  root.hidden = true;
  root.style.setProperty('--tint', plan.kind === 'hunt' ? '#ff91a5' : plan.kind === 'jumps' ? '#78f9ef' : '#ffce64');
  client.hud.layer('course').append(root);
  if (plan.kind === 'rover')
    client.hud.radarBackground((ctx, center, heading, k) => {
      ctx.rotate(heading);
      ctx.scale(k, k);
      ctx.translate(-center.x, -center.z);
      ctx.fillStyle = '#314457';
      ctx.fillRect(-11.5, -19.5, 24, 24);
      ctx.lineWidth = 0.35;
      ctx.strokeStyle = '#f88965';
      ctx.strokeRect(-11.5, -19.5, 24, 24);
      ctx.strokeStyle = '#7991aa';
      ctx.lineWidth = 0.62;
      ctx.beginPath();
      for (const [x, z] of plan.points) ctx.lineTo(x + 0.5, z + 0.5);
      ctx.closePath();
      ctx.stroke();
    });
  let data: CourseProgress | undefined,
    sync = 0,
    tick = -1,
    device = '',
    messageUntil = 0,
    message = '';
  const update = (next: CourseProgress) => {
    const now = client.time;
    if (data && next.count > data.count) {
      message = '+' + (next.count - data.count) + '  ·  ' + courseTime(next.elapsed ?? 0);
      messageUntil = now + 1.1;
      client.input.rumble(0.07, 0.19, 75);
    } else if (data && next.extra > data.extra) {
      message = next.count ? 'Back to checkpoint ' + next.count : 'Back at the start';
      messageUntil = now + 1.25;
    } else if (!data || data.won) messageUntil = 0;
    data = next;
    sync = now;
    goal.textContent = data.goal;
    number.textContent = data.count + ' / ' + row.length;
    row.forEach((pip, i) => pip.classList.toggle('is-past', i < next.count));
    device = '';
    tick = -1;
  };
  function frame() {
    root.hidden = !client.running || !data || data.won || client.replay.playing;
    if (!data || root.hidden) return;
    const now = client.time;
    const time = data.elapsed === null ? 0 : data.elapsed + Math.max(now - sync, 0);
    // A local readout with periodic authority corrections, independent of display refresh.
    if (tick !== Math.floor(time * 30)) {
      tick = Math.floor(time * 30);
      digits.textContent = courseTime(time);
    }
    const note = now < messageUntil ? message : data.best === null ? '' : 'Best   ' + courseTime(data.best);
    if (split.textContent !== note) split.textContent = note;
    split.hidden = !note;
    const mode = client.input.device;
    if (mode === device) return;
    device = mode;
    task.hidden = !data.nearby && data.remote === null;
    const pilot = data.remote !== null;
    key.textContent = mode === 'mouse' ? 'E' : mode === 'pad' ? 'X' : pilot ? 'Exit' : 'Drive';
    hint.textContent = pilot
      ? mode === 'mouse'
        ? 'Release   ·   R to reset'
        : mode === 'pad'
          ? 'Release   ·   Y to reset'
          : 'Release rover'
      : mode === 'touch'
        ? 'Take control'
        : 'Drive rover';
  }
  return {
    update,
    frame,
    dispose() {
      remove();
      root.remove();
    },
  };
}

export function courseHud(plan: CoursePlan): ClientKit {
  let ui: ReturnType<typeof panel>;
  return {
    name: 'course.hud',
    setup(client) {
      ui = panel(plan, client);
      client.on('course.progress', (data) => ui.update(data as CourseProgress));
    },
    frame() {
      ui.frame();
    },
    dispose() {
      ui.dispose();
    },
  };
}
