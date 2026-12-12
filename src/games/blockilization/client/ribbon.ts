import type { PlayerSummary } from '../protocol';
import { CIVS } from '../rules/civs';
import { emblemEl, svg } from './icons';
import { PICTURES, type PictureId } from './picturefiles';
import { openCityState, openQuests } from './citystates';
import { openDiplomacy } from './diplomacy';
import { faceEl } from './chat';
import { store, tone } from './store';
import { h, type El } from './ui';

/**
 * The leaders down the right of the screen, Civilization's way: each civ met, its leader in a frame of
 * its colours; how they feel about you (a strip of blocks), what's between you (marks at the portrait's
 * corners: war or a denouncement, friendship or a pact, a team, a person's turn done), and their score;
 * the civs not met yet as a "?" each, and the city-states as a group under them, opened with a click. A
 * click on a leader opens diplomacy with them; a right-click (or the mouse resting) their Civilopedia.
 */

const STANCES: Record<string, { word: string; color: string; blocks: number }> = {
  hostile: { word: 'Hostile', color: '#ff6b5e', blocks: 1 },
  guarded: { word: 'Guarded', color: '#f0a24a', blocks: 2 },
  neutral: { word: 'Neutral', color: '#b7c3cf', blocks: 3 },
  favorable: { word: 'Favorable', color: '#a6dd8a', blocks: 4 },
  friendly: { word: 'Friendly', color: '#6fd27a', blocks: 5 },
};

const STANDING: Record<string, string> = { ally: '#f2c14e', friend: '#6fd27a', neutral: '#5d6884', war: '#ff6b5e' };

/** The city-states' group: open or shut. */
let statesOpen = false;

const badge = (corner: string, glyph: string, cls: string) => h(`span.lr-badge.${corner}.${cls}`, { html: svg(glyph, 12) });

/** With people at war taking turns one side at a time: whether a player's side is yet to play its segment, or playing it now. */
function sequenceAwaits(i: number): boolean {
  const q = store.view?.sequence;
  return !!q && q.sides.findIndex((x) => x.includes(i)) > q.at;
}
const sequencePlays = (i: number) => !!store.view?.sequence?.sides[store.view.sequence.at]?.includes(i);

/** A civ met: its leader framed in its colours, its marks, its mood and its score. */
function leader(p: PlayerSummary): El {
  const civ = CIVS[p.civ];
  const r = p.relation;
  const stance = r?.opinion ? (STANCES[r.opinion.stance] ?? STANCES.neutral) : null;
  // (A team, where the game has them.)
  const team = (p as PlayerSummary & { team?: number | null }).team;
  const person = !p.bot;
  const done = person && (p.ready || p.here === false);
  const words = [
    `${p.name} of ${civ?.name ?? p.civ}`,
    p.war ? 'At war with you' : stance ? `${stance.word} toward you (${r!.opinion!.total > 0 ? '+' : ''}${r!.opinion!.total})` : 'A person',
    r && r.pact > 0 ? `Defensive pact (${r.pact} turns)` : '',
    r && r.friends > 0 ? `Friends (${r.friends} turns)` : '',
    r && r.denouncedYou > 0 ? 'They have denounced you' : '',
    r && r.youDenounced > 0 ? 'You have denounced them' : '',
    typeof team === 'number' ? `Team ${team + 1}` : '',
    p.master !== undefined ? (p.master === store.view?.you ? 'Your vassal' : `${store.view?.players[p.master]?.name ?? 'Another'}’s vassal`) : '',
    store.view?.self.vassal?.master === p.index ? 'Your master' : '',
    `Score ${p.score}`,
    person ? (p.here === false ? 'Away' : p.ready ? 'Done with the turn' : sequenceAwaits(p.index) ? 'Waits for their turn (at war: one side at a time)' : sequencePlays(p.index) ? 'Taking their turn (at war: one side at a time)' : 'Still deciding') : '',
  ].filter(Boolean);
  const pic = PICTURES[`l_${p.civ}` as PictureId];
  const el = h(
    `button.lr-civ${p.war ? '.war' : ''}${person && p.here === false ? '.away' : ''}`,
    { style: `--civ:${civ?.color ?? '#555'};--acc:${civ?.accent ?? '#fff'}`, 'data-pedia': `civ:${p.civ}`, 'data-note': words.join(' · '), 'aria-label': words.join(', ') },
    h('span.lr-face', {}, pic ? h('img', { src: pic, alt: '', draggable: 'false' }) : emblemEl(p.civ, 34)),
    p.war ? badge('tl', 'war', 'bad') : r && r.denouncedYou > 0 ? badge('tl', 'skull', 'bad') : null,
    r && r.pact > 0 ? badge('tr', 'shield', 'good') : r && r.friends > 0 ? badge('tr', 'peace', 'good') : null,
    typeof team === 'number' ? h('span.lr-badge.bl.team', {}, String(team + 1)) : p.master !== undefined || store.view?.self.vassal?.master === p.index ? badge('bl', 'crown', 'crown') : null,
    person ? badge('br', done ? 'check' : 'turn', done ? 'good' : 'wait') : null,
    stance && h('span.lr-mood', { style: `--mood:${tone(stance.color)}` }, ...[1, 2, 3, 4, 5].map((i) => h(`i${i <= stance.blocks ? '.on' : ''}`))),
    h('b.lr-score', {}, String(p.score)),
    // (A face their leader's just made, `chat.ts`.)
    faceEl(p.index),
  );
  el.addEventListener('click', () => openDiplomacy(p.index));
  return el;
}

/** The city-states met: a group, opened with a click; each with how it stands with you and your influence. */
function cityStates(list: PlayerSummary[]): El | null {
  if (!list.length) return null;
  const allies = list.filter((p) => p.cityState?.standing === 'ally').length;
  const asks = openQuests(list);
  const head = h(
    `button.lr-cs-head${statesOpen ? '.on' : ''}`,
    { title: `City-states: ${list.length} met${allies ? `, ${allies} your ally` : ''}${asks ? `, ${asks} asking something of you` : ''}${statesOpen ? '' : ' (click to show them)'}` },
    h('span', { html: svg('crown', 14) }),
    h('b', {}, String(list.length)),
    asks > 0 && h('i.lr-ask', {}, '!'),
  );
  head.addEventListener('click', () => ((statesOpen = !statesOpen), store.changed++));
  return h(
    'div.lr-cs',
    {},
    head,
    ...(statesOpen
      ? list.map((p) => {
          const cs = p.cityState!;
          const el = h(
            'button.lr-state',
            { style: `--stand:${tone(STANDING[cs.standing] ?? STANDING.neutral)}`, 'data-pedia': `citystate:${cs.kind}`, 'data-note': `${p.name}: ${cs.standing === 'war' ? 'at war with you' : cs.standing === 'neutral' ? 'neutral' : `your ${cs.standing}`} · influence ${Math.round(cs.influence)}` },
            emblemEl(p.civ, 26, cs.kind),
            h('b', {}, String(Math.round(cs.influence))),
          );
          el.addEventListener('click', () => openCityState(p.index));
          return el;
        })
      : []),
  );
}

/** The ribbon's foot faded while there's more of it to scroll to (marked on its part, so the ribbon keeps its scroll through a redraw). */
function hintMore(el: El) {
  const more = () => el.parentElement?.classList.toggle('lr-more', el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  el.addEventListener('scroll', more, { passive: true });
  requestAnimationFrame(more);
}

/** The ribbon fitted to the room between its top and the bottom-right corner's (after both are drawn). */
export function fitRibbon(ribbon: Element | null, corner: Element | null) {
  const el = ribbon as HTMLElement | null;
  if (!el || !corner) return;
  const room = Math.floor((corner.getBoundingClientRect().top - el.getBoundingClientRect().top) / store.uiScale - 8);
  el.style.maxHeight = `${Math.max(60, room)}px`;
  el.dispatchEvent(new Event('scroll'));
}

/** The ribbon (null before anyone's been met). */
export function renderRibbon(): El | null {
  const v = store.view!;
  const others = v.players.filter((p) => p.index !== v.you && p.alive && !p.cityState && p.civ !== 'barbarian');
  const met = others.filter((p) => p.met && p.relation);
  const unmet = others.length - met.length;
  const states = v.players.filter((p) => p.cityState && p.met && p.alive);
  if (!met.length && !states.length) return null;
  const el = h(
    'div.lr.cv-scroll',
    {},
    ...met.map(leader),
    ...Array.from({ length: unmet }, () => h('span.lr-unmet', { title: "A civilization you haven't met yet" }, '?')),
    cityStates(states),
  );
  hintMore(el);
  return el;
}

export const RIBBON_CSS = `
.lr { position: absolute; right: 8px; top: 64px; width: 68px; max-height: calc(100vh - 372px); padding: 4px 0 6px; display: flex; flex-direction: column; align-items: center; gap: 3px; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; pointer-events: auto; }
.lr::-webkit-scrollbar { display: none; }
.lr-more > .lr { -webkit-mask-image: linear-gradient(#000 calc(100% - 26px), transparent); mask-image: linear-gradient(#000 calc(100% - 26px), transparent); }
.cv-root.ribbon-on .cv-notes { right: 82px; }
.lr-civ { position: relative; width: 60px; display: flex; flex-direction: column; align-items: center; gap: 0; padding: 2px 0 0; cursor: pointer; }
/* Each portrait keeps its civilization colour. Badges leave the face and score unobstructed. */
.lr-civ { margin-bottom: 9px; }
.lr-civ:has(.lr-mood) { margin-bottom: 2px; }
.lr-face { position: relative; width: 48px; height: 48px; display: block; border-radius: 50%; padding: 3px; background: var(--civ);
  box-shadow: 0 0 0 1px #05111eaa, inset 0 0 0 1px #f3e7c87d, 0 4px 10px #04131c7d; transition: transform .15s; }
.lr-face img, .lr-face .cv-em { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; object-position: 50% 20%; background: radial-gradient(circle at 50% 100%, #355261, #0c1926); }
.lr-face .cv-em { display: flex; align-items: center; justify-content: center; }
.lr-civ:hover .lr-face { transform: translateY(-2px); box-shadow: 0 0 0 2px var(--gold), 0 5px 16px #011322aa; }
.lr-civ.away .lr-face img { filter: grayscale(.8) brightness(.7); }
.lr-badge { position: absolute; width: 16px; height: 16px; display: grid; place-items: center; color: #fff; border-radius: 50%; box-shadow: 0 0 0 1px #0a1926; }
.lr-badge.tl { left: 0; top: 0; } .lr-badge.tr { right: 0; top: 0; } .lr-badge.bl { left: 0; top: 32px; } .lr-badge.br { right: 0; top: 32px; }
.lr-badge.bad { background: #ae4636; } .lr-badge.good { background: #2f735f; } .lr-badge.wait { background: #27394b; color: #cae1ee; }
.lr-badge.crown { background: #8f6a24; color: #fff3c4; }
.lr-badge.team { background: #2a5a9a; font: 700 11px/1 Inter, system-ui, sans-serif; }
.lr-mood { display: flex; gap: 1px; padding: 2px; background: #061721e6; margin-top: 9px; border-radius: 6px; }
.lr-mood i { display: block; width: 6px; height: 3px; background: #435364; border-radius: 2px; }
.lr-mood i.on { background: var(--mood); }
.lr-score { position: absolute; left: 50%; top: 40px; transform: translateX(-50%); padding: 1px 5px; background: #0a202b; box-shadow: 0 0 0 1px #acbdc86b; border-radius: 8px;
  font: 700 11px/1.16 Inter, system-ui, sans-serif; font-variant-numeric: tabular-nums; color: #faf1de; z-index: 1; }
.lr-civ.war .lr-score { color: #ffb4a6; border-color: #ff7766; }
.lr-unmet { width: 36px; height: 36px; display: grid; place-items: center; font-size: 17px; color: #b0c7d0; background: #0a1e29ab; border: 1px dashed #b2c2cc61; border-radius: 50%; margin-bottom: 3px; }
.lr-cs { display: flex; flex-direction: column; align-items: center; gap: 6px; margin-top: 2px; }
.lr-cs-head { position: relative; display: flex; align-items: center; gap: 5px; padding: 6px 9px; color: var(--gold); background: #0c2431eb; border: 1px solid var(--line2); border-radius: 10px; box-shadow: var(--shadow); }
.lr-cs-head b { font-size: 13px; color: var(--text); }
.lr-ask { position: absolute; top: -6px; right: -6px; width: 14px; height: 14px; background: var(--gold); color: #1b1407; font: 650 11px/14px Inter, system-ui, sans-serif; font-style: normal; text-align: center; border-radius: 50%; }
.lr-cs-head.on { background: #195069; border-color: #99d5e1; }
.lr-state { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 3px; border-radius: 10px; background: #102430f5; border: 1px solid var(--stand); }
.lr-state b { font-size: 11px; color: #eef1f5; }

/* A small screen: portraits only, smaller (the mood a thin strip, the score on the card a tap away). */
@media (max-width: 760px), (max-height: 520px) {
  .lr { right: 4px; top: 48px; width: 42px; gap: 4px; max-height: calc(100vh - 176px); padding: 2px 0 4px; }
  .cv-root.ribbon-on .cv-notes { right: 50px; }
  .lr-civ { width: 40px; gap: 2px; padding-top: 2px; margin: 0; }
  .lr-face { width: 38px; height: 38px; padding: 3px; }
  .lr-mood { margin-top: 0; }
  .lr-badge { width: 14px; height: 14px; } .lr-badge svg { width: 10px; height: 10px; }
  .lr-badge.bl, .lr-badge.br { top: 26px; }
  .lr-badge.team { font-size: 10px; }
  .lr-score, .lr-unmet { display: none; }
  .lr-mood { padding: 1px; gap: 1px; } .lr-mood i { width: 6px; height: 3px; }
  .lr-cs-head { padding: 2px 4px 3px; } .lr-cs-head b { font-size: 15px; }
  /* The advisor's line between the research and the notes, which have moved over for the ribbon. */
  .cv-root.ribbon-on .cv-advisor { left: 212px; transform: none; width: calc(100vw - 476px); min-width: 170px; }
}
@media (orientation: portrait) and (max-width: 600px) {
  .cv-root.ribbon-on .cv-advisor { left: 4px; right: 50px; width: auto; }
}
`;
