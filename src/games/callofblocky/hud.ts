import type { WidgetDefinition } from '@platform';

/** Personal streak progress and active effects sit below the fixed radar. */
export const DOSSIER: WidgetDefinition = {
  at: 'top-left',
  html: `
    <div class="track" data-if="toward">
      <div class="heading"><span>{{toward}}</span><b>{{progress}}</b></div>
      <div class="pips"><i data-each="pips" class="pip {{.}}"></i></div>
    </div>
    <div class="effect ready" data-if="ready"><b>5</b>{{ready}}</div>
    <div class="effect case" data-if="carrier">{{carrier}}</div>
    <div class="effect" data-if="uav > 0"><span>UAV</span><b>{{uav}}s</b></div>
    <div class="effect" data-if="counter > 0"><span>Counter-UAV</span><b>{{counter}}s</b></div>
    <div class="effect" data-if="rush > 0"><span>Adrenaline</span><b>{{rush}}s</b></div>
    <div class="effect jammed" data-if="jammed">Radar jammed</div>`,
  css: `
    :scope {
      order: 2;
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 152px;
      color: #fff;
      font: 700 11px var(--sans);
      font-variant-numeric: tabular-nums;
      text-shadow: 0 1px 3px #011122;
    }
    .track, .effect { background: #041226dc; padding: 7px 10px; border-radius: 3px; }
    .heading, .effect { display: flex; justify-content: space-between; align-items: center; }
    .heading { text-transform: uppercase; font-size: 10px; letter-spacing: .04em; }
    .heading b { color: var(--accent); font-size: 11px; }
    .pips { margin: 5px 0 1px; display: flex; gap: 3px; transform: skewX(-12deg); }
    .pip { flex: 1; height: 5px; background: #e5f3ff40; }
    .pip.uav, .pip.rush, .pip.counter, .pip.mortar, .pip.hellstorm, .pip.chopper { background: #ffe4ab; }
    .pip.on { background: var(--accent); }
    .effect { border-left: 3px solid #52ead1; padding: 5px 8px; }
    .effect b { color: #6effde; }
    .effect.ready, .effect.case { background: var(--accent); color: #06152b; border: 0; text-shadow: none; }
    .effect.ready { justify-content: flex-start; gap: 8px; }
    .ready b { border: 1px solid currentColor; border-radius: 2px; color: inherit; padding: 1px 4px; }
    .jammed { border-color: #ff5d75; color: #ff9fa5; }
    @media (max-height: 600px) {
      :scope { font-size: 10px; width: 134px; }
      .heading { font-size: 9px; }
      .track, .effect { padding: 4px 6px; }
    }`,
};

export function streakPips(streak: number, marks: Record<number, string>, length: number): string[] {
  return Array.from({ length }, (_, i) => `${i < streak ? 'on' : 'off'}${marks[i] ? ` ${marks[i]}` : ''}`);
}

/** Free-for-all compares the local player with the leader or their closest rival.
 * Team matches use the same space for the sides and the round or zone objective. */
export const MATCHBAR: WidgetDefinition = {
  at: 'top',
  html: `
    <div class="bar {{mode}}">
      <div class="side" style="--side: {{a.color}}; --score: {{a.pct}}">
        <div class="names">
          <span class="who">{{a.short}}</span>
          <span class="role"><b data-if="mine == 0">You </b>{{a.role}}</span>
          <div class="alive" data-if="rounds"><i data-each="a.up" class="{{.}}"></i></div>
        </div>
        <span class="score">{{a.score}}</span>
        <i class="line"></i>
      </div>
      <div class="mid {{state}}"><span class="clock">{{clock}}</span><span class="goal">{{goal}}</span></div>
      <div class="side right" style="--side: {{b.color}}; --score: {{b.pct}}">
        <div class="names">
          <span class="who">{{b.short}}</span>
          <span class="role"><b data-if="mine == 1">You </b>{{b.role}}</span>
          <div class="alive" data-if="rounds"><i data-each="b.up" class="{{.}}"></i></div>
        </div>
        <span class="score">{{b.score}}</span>
        <i class="line"></i>
      </div>
    </div>
    <div class="note {{state}}" data-if="note" style="--signal: {{color}}">{{note}}</div>
    <div class="next" data-if="next">{{next}}</div>`,
  css: `
    :scope { text-align: center; color: #fff; font: 700 11px var(--sans); text-transform: uppercase; letter-spacing: .05em; }
    .bar { display: flex; filter: drop-shadow(0 2px 5px #020a1c47); }
    .mid, .side { position: relative; display: flex; align-items: center; justify-content: space-between; }
    .side {
      background: linear-gradient(90deg, #061529dd, #061529f5);
      width: 155px; padding: 7px 12px 8px 14px;
      border-radius: 4px 0 0 4px;
      gap: 9px;
    }
    .names { min-width: 0; display: grid; text-align: left; gap: 2px; }
    .who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; }
    .role b { color: var(--side); }
    .role { min-height: 12px; }
    .role { font-size: 10px; color: var(--side); }
    .score, .clock { font: 400 28px/1.1 var(--pixel); color: var(--side); letter-spacing: .02em; }
    .line { position: absolute; bottom: 0; left: 0; right: 0; height: 3px; background: #f4ffff35; }
    .line::before { content: ''; display: block; height: 100%; width: calc(1% * var(--score)); background: var(--side); transition: width .22s ease-out; }
    .right { flex-direction: row-reverse; border-radius: 0 4px 4px 0; background: linear-gradient(270deg, #061529dd, #061529f5); }
    .right .names { text-align: right; }
    .right .line { transform: rotate(180deg); }
    .mid { flex-direction: column; gap: 3px; padding: 5px 9px; min-width: 86px; background: #020c1b; }
    .clock { color: #fff; font-size: 22px; }
    .goal { color: #c1cedd; font-size: 9px; letter-spacing: .09em; white-space: nowrap; }
    .alive { display: flex; gap: 3px; }
    .alive i { height: 4px; width: 10px; background: #f4ffff44; }
    .alive .up { background: var(--side); }
    .right .alive { justify-content: flex-end; }
    .planted .clock, .mid.urgent .clock { color: #ff6775; }
    .note, .next { margin: 5px auto 0; width: max-content; max-width: 100%; padding: 5px 11px; background: #041326e8; border-radius: 3px; }
    .note { border-left: 4px solid var(--signal); }
    .next { color: var(--accent); }
    .contested.note, .planted.note { background: #9e2834; }
    @media (max-height: 600px), (max-width: 900px) {
      :scope { font-size: 10px; }
      .mid { min-width: 70px; padding: 5px 7px; }
      .side { width: 108px; padding: 6px 9px; gap: 5px; }
      .score { font-size: 22px; }
      .who { font-size: 10px; }
      .role { font-size: 9px; }
      .clock { font-size: 18px; }
    }`,
};

export const SKIPVOTE: WidgetDefinition = {
  at: 'left',
  html: `
    <div class="vote">
      <div class="head">Skip match <span>{{votes}} / {{need}}</span></div>
      <div>{{what}}</div>
      <div class="hint" data-if="!voted">Press V to vote</div>
      <div class="hint" data-if="voted">Press V to undo your vote</div>
    </div>`,
  css: `
    .vote {
      padding: 10px 14px; border-left: 3px solid var(--accent); background: #041326e6;
      color: #fff; font: 600 12px/1.4 var(--sans); border-radius: 3px; max-width: 230px;
    }
    .head { display: flex; justify-content: space-between; gap: 18px; margin-bottom: 5px; font: 400 18px var(--pixel); text-transform: uppercase; }
    .head span, .hint { color: var(--accent); }
    .hint { margin-top: 4px; font-size: 11px; }`,
};
