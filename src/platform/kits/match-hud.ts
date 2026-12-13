import type { GameContext, Player } from '@platform';

interface TeamScore {
  def: { abbr: string; color: string; trim: string };
  score: number;
}
export interface MatchScore {
  a: TeamScore;
  b: TeamScore;
  period: string;
  /** Remaining time in seconds, or a short overtime label. */
  clock: number | string;
  detail?: string;
  warning?: boolean;
  possession?: number;
}

/** A two-sided scoreboard and local boost meter. The names passed in options
 * are ability paths such as 'skate.turbo'. A charge meter is optional. */
export function matchHud(game: GameContext, key: string, options: { boost: string; charge?: string; accent?: string }) {
  const board = key + '-board';
  const meter = key + '-turbo';
  const path = (name: string) => {
    if (!/^[a-zA-Z_]\w*\.[a-zA-Z_]\w*$/.test(name)) throw Error('Use an ability and field such as skate.turbo.');
    return '$ability.' + name;
  };
  const accent = options.accent && /^#[a-f\d]{6}$/i.test(options.accent) ? options.accent : '#ffcd4d';
  const boost = path(options.boost);
  const charge = options.charge && path(options.charge);
  const side = (id: 'a' | 'b', index: number) => `
    <div class="side ${id}" style="--c: {{${id}.color}}; --ink: {{${id}.trim}}">
      <div class="flag"><span>{{${id}.abbr}}</span><i data-if="poss == ${index}"></i></div>
      <strong class="score">{{${id}.score}}</strong>
    </div>`;

  game.hud.define(board, {
    at: 'top',
    html: `<div class="board">
      ${side('a', 0)}
      <div class="mid">
        <strong class="clock">{{clock}}</strong>
        <div class="status"><span>{{period}}</span><b data-if="detail" class="{{warning}}">{{detail}}</b></div>
      </div>
      ${side('b', 1)}
    </div>`,
    css: `
      .board {
        display: flex; align-items: stretch; padding: 4px; border-radius: 14px;
        background: linear-gradient(#222e46, #0e1425 64%); color: #fff;
        border: 1px solid #0a1224; box-shadow: 0 3px 0 #050c19, 0 7px 18px #050c194f, inset 0 1px #f5fcff3d;
        font: 700 16px var(--sans); font-variant-numeric: tabular-nums; overflow: hidden;
      }
      .side { display: flex; align-items: stretch; border-radius: 9px; background: #060d1e; overflow: hidden }
      .b { flex-direction: row-reverse }
      .flag { display: grid; place-items: center; position: relative; min-width: 80px;
        background: linear-gradient(110deg,#fff1 5%,#fff1 17%,transparent 17.5% 76%,#fff1 76.5% 86%,transparent 86.5%),
          linear-gradient(158deg,var(--c),color-mix(in srgb,var(--c) 68%,#04122d));
        font: italic 400 20px/1 var(--pixel); text-shadow: 0 2px 3px #0b112380;
      }
      .a .flag { box-shadow: -3px 0 var(--ink) inset }
      .b .flag { box-shadow: 3px 0 var(--ink) inset }
      .flag i { position: absolute; bottom: 4px; height: 4px; width: 24px; border-radius: 3px;
        background: #ffdf51; box-shadow: 0 1px 3px #0009, 0 0 0 1px #2429536b }
      .score { display: grid; place-items: center; min-width: 57px; padding: 0 6px;
        font: 400 32px/1 var(--pixel); letter-spacing: -.03em }
      .mid { display: grid; text-align: center; gap: 3px; padding: 3px 12px 1px; min-width: 112px; align-content: center }
      .clock { font: 400 23px/1.08 var(--pixel); letter-spacing: -.02em }
      .status { display: flex; justify-content: center; align-items: center; gap: 8px;
        color: ${accent}; font: 700 14px/17px var(--sans); letter-spacing: .03em; white-space: nowrap }
      .status b { color: #e3eaf9; font-weight: 600 }
      .status b.warn { color: #ffcfb2; background: #832533; border-radius: 3px; padding: 0 4px }
      @media (max-height:580px), (max-width:640px) {
        :scope { margin-top: -9px }
        .board { border-radius: 10px; padding: 3px }
        .side { border-radius: 7px }
        .flag { min-width: 55px; font-size: 15px }
        .flag i { bottom: 4px; width: 16px; height: 3px }
        .score { min-width: 38px; font-size: 22px; padding: 0 4px }
        .mid { min-width: 86px; padding: 1px 6px; gap: 0 }
        .clock { font-size: 18px }
        .status { font-size: 12px; line-height: 15px; gap: 4px }
      }
      @media (max-width:360px) {
        .flag { min-width: 46px; font-size: 13px }
        .score { font-size: 18px; min-width: 33px }
      }`,
  });

  const bar = (label: string, value: string, extra: boolean) => `
    <div class="meter ${extra ? 'power' : 'boost {{fire}}'}"${extra ? ` data-if="${value} > 0"` : ''}>
      <span class="label">${label}</span>
      <div class="track"><b style="--t: {{${value}}}"></b></div>
    </div>`;
  game.hud.define(meter, {
    at: 'bottom-left',
    html: `<div class="by-boost-stack">${charge ? bar('Shot', charge, true) : ''}${bar('Turbo', boost, false)}</div>`,
    css: `
      .by-boost-stack { display: grid; gap: 4px }
      .meter { --ink: ${accent}; display: flex; align-items: center; gap: 8px; color: #fff;
        background: #091327e8; border-radius: 9px; padding: 7px 10px; border: 1px solid #ffffff47;
        box-shadow: 0 2px 0 #050c19b3; transform: skewX(-7deg) }
      .label { min-width: 52px; font: 400 13px/1.15 var(--pixel); text-transform: uppercase; letter-spacing: .045em }
      .track { width: 148px; height: 11px; background: #41495d; border-radius: 3px; overflow: hidden; position: relative }
      .track b { display: block; height: 100%; transform: scaleX(var(--t)); transform-origin: left;
        background: linear-gradient(100deg, color-mix(in srgb,var(--ink) 52%,white), var(--ink)) }
      .track::after { content: ""; position: absolute; inset: 0;
        background: repeating-linear-gradient(90deg, transparent 0 calc(10% - 2px), #0f1629ab calc(10% - 2px) 10%) }
      .boost.on .track b { background: linear-gradient(90deg, #ff4c2d, #ffb330, #ffed62) }
      .boost.on .label { color: #ffb330 }
      .power { --ink: #ff764b }
      @media (max-height:580px), (max-width:640px) {
        .track { width: 88px; height: 9px }
        .label { min-width: 42px; font-size: 11px }
        .meter { padding: 6px 9px; gap: 6px }
      }`,
  });

  // Record values, not mutable score objects. Avoid queueing a widget
  // diff for every simulation step when the clock still reads the same.
  const team = (s: TeamScore) => ({ abbr: s.def.abbr, color: s.def.color, trim: s.def.trim, score: s.score });
  let last:
    | {
        a: ReturnType<typeof team>;
        b: ReturnType<typeof team>;
        clock: number | string;
        period: string;
        detail?: string;
        warning?: boolean;
        possession?: number;
      }
    | undefined;
  const sameTeam = (s: TeamScore, prev: ReturnType<typeof team>) =>
    s.score === prev.score && s.def.abbr === prev.abbr && s.def.color === prev.color && s.def.trim === prev.trim;
  let lastSecond = -1;
  let lastFinal = false;
  return {
    reset() {
      last = undefined;
      lastSecond = -1;
    },
    score({ a, b, period, clock, detail, warning, possession }: MatchScore) {
      if (typeof clock === 'number') clock = Math.max(0, Math.ceil(clock));
      if (
        last &&
        last.period === period &&
        last.clock === clock &&
        last.detail === detail &&
        last.warning === warning &&
        last.possession === possession &&
        sameTeam(a, last.a) &&
        sameTeam(b, last.b)
      )
        return;
      last = { a: team(a), b: team(b), clock, period, detail, warning, possession };
      game.hud.widget(board, {
        a: last.a,
        b: last.b,
        period,
        clock: typeof clock === 'number' ? `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}` : clock,
        detail: detail ?? '',
        warning: warning ? 'warn' : '',
        poss: possession ?? -1,
      });
    },
    /** Refresh the detailed box score once a second and immediately at each transition. */
    boxDue(final: boolean) {
      const second = Math.floor(game.clock.now);
      if (lastFinal === final && lastSecond === second) return false;
      lastFinal = final;
      lastSecond = second;
      return true;
    },
    boost(player: Player, onFire: boolean) {
      player.hud.widget(meter, { fire: onFire ? 'on' : '' });
    },
    clear(player: Player) {
      player.hud.widgetHandle(meter).remove();
    },
  };
}
