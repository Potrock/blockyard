import type { GameContext, Player } from '@platform';

export interface TeamPickerActions {
  team(player: Player, team: string): void;
  level?(player: Player, level: string): void;
  watch(player: Player): void;
  close(player: Player): void;
}

/** Show the local player in a team's actual wardrobe entry. The game
 * supplies availability, rosters and actions, and validates every choice. */
export function defineTeamPicker(game: GameContext, key: string, on: TeamPickerActions) {
  game.hud.define(key, {
    at: 'center',
    modal: true,
    html: `
      <div class="pick">
        <div class="hd">
          <span class="title">Choose your team</span>
          <span class="live">{{live}}</span>
        </div>
        <div class="teams">
          <button data-each="teams" data-action="team" data-value="{{id}}" class="card {{state}}"
              disabled="{{disabled}}" style="--c: {{color}}; --k: {{trim}}">
            <span class="portrait">
              <span class="monogram" aria-hidden="true">{{abbr}}</span>
              <img data-outfit="{{$i}}" alt="">
              <span class="tag" data-if="tag">{{tag}}</span>
            </span>
            <span class="city">{{city}}</span>
            <span class="name">{{name}}</span>
            <span class="roster"><i data-each="roster" class="who {{kind}}">{{name}}</i></span>
            <span class="go">{{go}}</span>
          </button>
        </div>
        <div class="choices">
          <div class="levels" data-if="levels.length">
            <span class="lbl">Bots</span>
            <button data-each="levels" data-action="level" data-value="{{id}}" class="lvl {{on}}" aria-pressed="{{selected}}">
              <b>{{name}}</b><small>{{blurb}}</small>
            </button>
          </div>
          <button data-action="watch" class="watch {{watching}}">Just watch</button>
        </div>
        <div class="hint">{{hint}}</div>
      </div>`,
    css: `
      .pick {
        box-sizing: border-box; width: min(900px, calc(100vw - 40px));
        max-height: calc(100dvh - 32px); overflow: auto; overscroll-behavior: contain; touch-action: pan-y;
        padding: 22px 24px 14px; color: #f6f8ff;
        border: 1px solid #7887ad73; border-radius: 22px;
        background: linear-gradient(152deg, #212c45, #111827 42%, #0d1423);
        box-shadow: inset 0 1px #effaff18, 0 8px #070a13, 0 25px 56px #02051380;
        font: 500 16px var(--sans); --gold: #ffda54;
      }
      .hd, .levels, .choices { display: flex; align-items: center; gap: 12px }
      .hd { justify-content: space-between; margin: 0 0 18px }
      .title { display: flex; align-items: center; gap: 12px; font: italic 30px/1.1 var(--pixel);
        color: white; text-transform: uppercase; text-shadow: 0 3px #0c111d }
      .title::before { content: ""; width: 8px; height: 28px; transform: skewX(-14deg);
        background: var(--accent); border-radius: 2px; box-shadow: 5px 0 var(--gold); margin-right: 4px }
      .live, .lbl, .city, .tag { font: 700 14px/1.15 var(--sans); letter-spacing: .12em; text-transform: uppercase }
      .live { color: #bfcde6; text-align: right; letter-spacing: .075em }
      .teams { display: grid; grid-template-columns: repeat(auto-fit,minmax(calc((100% - 36px) / 4),1fr)); gap: 12px }
      .card {
        position: relative; display: flex; align-items: stretch; flex-direction: column; min-width: 0; padding: 0 0 11px;
        color: white; background: linear-gradient(180deg, color-mix(in srgb, var(--c) 23%, #192238), #151e30 80%);
        border: 2px solid #ffffff30; border-radius: 14px; overflow: hidden;
        transition: transform 130ms ease-out, border-color 130ms, background-color 130ms;
      }
      .card.mine { border-color: var(--gold) }
      .card:disabled { opacity: .53; cursor: default }
      .portrait { display: grid; place-items: center; height: clamp(146px, 24vh, 210px); position: relative;
        isolation: isolate; overflow: hidden; border-bottom: 3px solid var(--c);
        background: linear-gradient(130deg, #ffffff16 22%, #0000 22.2% 69%, #ffffff12 69.2% 80%, #0000 80.2%),
          radial-gradient(ellipse at 50% 115%, color-mix(in srgb,var(--c) 70%,white), var(--c) 42%, color-mix(in srgb,var(--c) 45%,#101931) 105%);
      }
      .portrait::before { content: ""; position: absolute; inset: 0; z-index: -1;
        background: repeating-linear-gradient(125deg,#fff1 0 1px,#0000 1px 9px); opacity: .55 }
      .monogram { position: absolute; top: 4%; left: 50%; transform: translateX(-50%) skewX(-8deg);
        font: 400 clamp(39px,7.7vw,72px)/1 var(--pixel); letter-spacing: -.035em; color: #ffffff4d; white-space: nowrap }
      .portrait img { position: absolute; bottom: -20%; height: 115%; width: 100%; max-width: 98%; object-fit: contain;
        filter: drop-shadow(0 5px 4px #03081766); transition: transform .18s ease-out }
      .portrait img:not([src]) { display: none }
      .tag { position: absolute; left: 7px; top: 7px; color: #fff; background: #0b1222eb;
        border-radius: 5px; padding: 4px 7px; font-size: 11px; letter-spacing: .08em }
      .city { margin: 13px 4px 3px; color: #b9c8e1; font-size: 13px }
      .name { font: italic clamp(14px, 1.85vw, 20px)/1.25 var(--pixel); text-transform: uppercase }
      .city, .name, .who { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
      .roster { display: flex; flex-direction: column; justify-content: center; flex: 1; min-height: 40px; margin: 7px 6px 12px }
      .who { display: block; font: 500 15px/20px var(--sans); color: #cad5e9 }
      .who.me { color: var(--gold); font-weight: 700 }
      .who.person { color: white }
      .go { display: block; border-radius: 7px; margin: auto 10px 0; padding: 9px 4px;
        color: #fff; font: 400 14px/1.15 var(--pixel); background: color-mix(in srgb,var(--c) 76%, #081326);
        text-shadow: 0 1px 2px #0007; border-top: 1px solid #ffffff36; box-shadow: 0 3px #060e20 }
      .card.mine .go { background: var(--gold); color: #192338; text-shadow: none }
      .choices { margin-top: 18px; gap: 16px; align-items: stretch }
      .levels { flex: 1; gap: 7px; min-width: 0 }
      .lbl { color: #b8c7dd; margin-right: 6px }
      .lvl, .watch { background: #0a101d; border-radius: 9px; border: 1px solid #3e4d64; color: white;
        padding: 9px 6px; line-height: 1.2; white-space: nowrap; text-align: center }
      .lvl { flex: 1; min-width: 0; align-self: stretch }
      .lvl b, .watch { font: 400 13px/1.1 var(--pixel); text-transform: uppercase }
      .lvl small { display: block; color: #b6c4dc; font: 500 13px/1.2 var(--sans); margin-top: 3px }
      .watch { margin-left: auto; padding: 8px 19px; background: #212e45 }
      .lvl.on, .watch.on { background: #ffda5411; border-color: var(--gold); color: var(--gold);
        box-shadow: inset 0 0 0 1px var(--gold) }
      .hint { margin-top: 11px; text-align: center; font-size: 14px; color: #a5b6d0 }
      .lvl:focus-visible, .watch:focus-visible, .card:focus-visible { outline: 3px solid white; outline-offset: 2px }
      @media (hover:hover) {
        .card:not(:disabled):hover { transform: translateY(-3px); border-color: var(--c) }
        .card:not(:disabled):hover img { transform: translateY(-3%) scale(1.04) }
        .lvl:hover, .watch:hover { border-color: #e2f3ff }
      }
      @media (prefers-reduced-motion:reduce) { .card, .portrait img { transition: none } }
      @media (pointer:coarse) { .hint { display: none } }
      @media (max-width:820px), (max-height:590px) {
        .pick { padding: 14px; width: calc(100vw - 26px) }
        .teams, .choices { gap: 8px }
        .hd { margin-bottom: 10px }
        .title { font-size: 22px }
        .title::before { height: 20px }
        .live { font-size: 12px }
        .choices { margin-top: 10px }
        .levels { gap: 6px }
        .watch { padding: 6px 12px }
        .card { padding-bottom: 8px }
        .city { margin-top: 9px }
        .roster { min-height: 32px; margin: 4px 4px 9px }
        .who { font-size: 13px; line-height: 16px }
        .go { padding: 7px 2px; font-size: 12px }
        .name { font-size: clamp(12px, 1.98vw, 17px) }
      }
      @media (max-height:590px) {
        .pick { max-height: calc(100dvh - 16px); padding: 10px 14px 12px; border-radius: 14px }
        .title { font-size: 20px }
        .portrait { height: clamp(88px,calc(100dvh - 236px),154px) }
        .teams { gap: 8px }
        .card { border-radius: 10px; padding-bottom: 7px }
        .city { margin: 5px 2px 1px; font-size: 11px }
        .monogram { font-size: clamp(30px,6vw,58px) }
        .roster { margin: 2px 3px 6px }
        .go { padding: 5px 0; margin-inline: 7px }
        .hint { display: none }
        .lvl { padding: 5px 3px }
        .lvl b, .watch { font-size: 12px }
        .lvl small { font-size: 12px; margin-top: 1px }
        .choices { min-height: 39px }
      }
      @media (max-width:670px), (max-height:345px) {
        .lvl small, .live, .lbl { display: none }
        .levels { gap: 4px }
        .choices { gap: 6px; min-height: 38px }
        .watch { padding-inline: 9px }
        .lvl b, .watch { font-size: 11px }
      }
      @media (max-width:570px) and (min-height:470px) {
        .teams { grid-template-columns: repeat(2,minmax(0,1fr)) }
        .city { margin-top: 6px; font-size: 11px }
        .name { font-size: 15px }
        .portrait { height: clamp(80px, calc(50dvh - 212px), 180px) }
        .monogram { font-size: 14vw }
        .title { font-size: 20px }
        .watch { padding-inline: 6px }
      }
      @media (max-height:330px), (max-width:570px) and (max-height:650px) {
        .roster { display: none }
        .name { margin-bottom: 6px }
      }`,
    actions: {
      team: (p, v) => on.team(p, String(v)),
      level: (p, v) => on.level?.(p, String(v)),
      watch: (p) => on.watch(p),
    },
    onClose: on.close,
  });
}
