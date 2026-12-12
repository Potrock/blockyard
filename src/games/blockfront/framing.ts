import type { WidgetDefinition } from '@platform';
import results from './results.css?raw';

/**
 * The match's framing, as plain data both sides read: the opening fly-over's message (the server's
 * `cinema.ts` sends it, each screen's `client/intro.ts` flies it) and the end screen (a widget the
 * server fills in at the end of a match, `cinema.ts`).
 */

/** The fly-over's message to a screen: fly it now. */
export const INTRO_MSG = 'bf.intro';
/** Reveal the controls when the server releases the players, even on slow screens. */
export const INTRO_END = 'bf.introEnd';

/** The fly-over, as a screen gets it. Points are `[x, y, z]`. */
export interface IntroMessage {
  /** The camera's keyframes, in the order it flies them (the map's, turned to end at the player's side). */
  keys: { at: [number, number, number]; look: [number, number, number] }[];
  /** Seconds of camera motion. Zero skips the sweep for someone joining in the last moments. */
  time: number;
  /** The title card: the map, the mode, a line under them, and the side the player fights for. */
  title: string;
  mode: string;
  line: string;
  side: string;
  color: string;
}

/** The fly-over's lengths (seconds): the opening sweep, then easing down to the player's view. */
export const INTRO_TIME = { full: 4.2, ease: 0.8 };

/** The server supplies the numbers. The client adds the corresponding local portraits. */
export const END_SCREEN: WidgetDefinition = {
  at: 'center',
  html: `
    <div class="es-veil"></div>
    <div class="es-screen es-result-{{result}}">
      <div class="es-kicker">{{mode}}  ·  {{map}}</div>
      <div class="es-result">{{resultText}}</div>
      <div class="es-tickets">
        <div class="es-side" style="--side: {{a.color}}">{{a.name}} <b>{{a.tickets}}</b></div>
        <span>{{unit}}</span>
        <div class="es-side" style="--side: {{b.color}}"><b>{{b.tickets}}</b> {{b.name}}</div>
      </div>
      <div class="es-rule">Top performers</div>
      <div class="es-podium">
        <div data-each="top" class="es-card es-you-{{you}}" style="--side: {{color}}">
          <div class="es-head">
            <div class="es-portrait es-art-{{art}}"></div>
            <div class="es-who"><b>{{name}}</b><span>{{role}}</span></div>
            <div class="es-rank">#{{rank}}</div>
          </div>
          <div class="es-stats">
            <div><b>{{kills}}</b> Kills</div>
            <div><b>{{action}}</b> {{label}}</div>
            <div><b>{{score}}</b> Score</div>
          </div>
        </div>
      </div>
      <div class="es-rule">Your match</div>
      <div class="es-mine">
        <div><b>{{me.place}}</b> Of {{me.of}}</div>
        <div><b>{{me.kills}}</b> Kills</div>
        <div><b>{{me.assists}}</b> Assists</div>
        <div><b>{{me.deaths}}</b> Deaths</div>
        <div data-if="me.posts"><b>{{me.captures}}</b> {{me.label}}</div>
        <div><b>{{me.earned}}</b> BP earned</div>
        <div class="es-heroes"><b>{{me.heroes}}</b> Heroes played</div>
      </div>
      <div class="es-alltime">{{me.alltime}}</div>
      <div class="es-next">Up next <b>{{next.mode}} · {{next.map}}</b><span>{{next.in}}s</span></div>
    </div>`,
  css: results,
};

export interface EndCard {
  rank: number;
  name: string;
  color: string;
  role: string;
  art: string;
  kills: number;
  action: number;
  label: string;
  score: number;
  you: boolean;
}
