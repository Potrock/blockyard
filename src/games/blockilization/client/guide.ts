import type { Settings } from '../rules/state';
import { UNITS } from '../rules/units';
import { openCityState } from './citystates';
import { VICTORIES } from './concepts';
import { icon, svg } from './icons';
import { setLens } from './lenses';
import { openOverview } from './overview';
import { openPedia } from './pedia';
import { store } from './store';
import { click, h, idleUnits, openCity, selectUnitAt, tile, togglePanel, touchScreen, type El } from './ui';

/**
 * A new player's guide: the advisor's tips through the first game (found the capital, choose
 * research, the first builds, explore, improve the land, a second city, the lenses, a neighbour, a
 * city-state, barbarians, policies and the rest), each said once when it's the time for it, never in
 * the way, and dismissed for good (the player's preferences keep which); and, on request, a
 * card of the ways to win it.
 */

/** One of the advisor's tips: when it's worth saying, and what its button does. */
export interface Tip {
  key: string;
  title: string;
  text: string;
  when: boolean;
  /** Always true once due (the lenses, the Civilopedia): it waits while something happening now is said. */
  evergreen?: boolean;
  act?: { label: string; run: () => void };
}

const open = (panel: NonNullable<typeof store.panel>) => () => {
  if (store.panel !== panel) togglePanel(panel);
};

/** Every tip, in the order they're worth saying (the advisor says the first due not yet dismissed). */
export function guideTips(): Tip[] {
  const v = store.view!;
  const s = v.self;
  const mine = v.cities.filter((c) => c.owner === v.you);
  const units = v.units.filter((u) => u.owner === v.you);
  const settler = units.find((u) => UNITS[u.type]?.abilities?.includes('found_city'));
  const worker = units.find((u) => u.type === 'worker');
  const improved = store.known.some((k) => k && k.owner === v.you && k.improvement);
  const others = v.players.filter((p) => p.index !== v.you && p.met && p.alive && p.civ !== 'barbarian');
  const neighbour = others.find((p) => !p.cityState);
  const cityState = others.find((p) => p.cityState);
  const barbarian = v.units.some((u) => v.players[u.owner]?.civ === 'barbarian' && store.known[u.tile]?.visible) || store.known.some((k) => k?.camp);
  return [
    { key: 'firstbuild', title: 'Your first builds', when: mine.length === 1 && v.turn <= 6 && !!mine[0].building, text: `A Scout explores nearby land. A Worker can improve it, and a Settler can found your next city. ${touchScreen() ? 'Tap + in the city to queue more work.' : 'Use + or Shift-click to add to the queue.'}`, act: { label: `Open ${mine[0]?.name ?? 'the city'}`, run: () => openCity(mine[0].id) } },
    { key: 'explore', title: 'Explore the world', when: v.turn >= 2 && v.turn < 15 && idleUnits().length > 0, text: touchScreen()
        ? 'Tap a unit, then a destination to preview its path. Tap again to move. The arrow beside End turn finds the next unit that needs orders.'
        : 'Click a unit, then a destination. Explore ruins for rewards and look for neighbouring civilizations. Press Space to find the next unit that needs orders.' },
    {
      key: 'pedia',
      evergreen: true,
      title: 'The Civilopedia',
      when: v.turn >= 3 && mine.length > 0,
      // (On a touch screen there's no hovering, no right button and no keys: a finger held on it is the hover.)
      text: matchMedia('(pointer: coarse)').matches
        ? 'Hold a tile or a picture to see its details. Tap the information card to open the full Civilopedia article.'
        : 'Hover over a picture for a summary. Right-click to read the full article, or press F1 to search the Civilopedia.',
      act: { label: 'Open the Civilopedia', run: () => openPedia('concept:basics') },
    },
    { key: 'worker', title: 'Improve your land', when: !!worker && !improved, text: 'Build farms near fresh water and mines on hills. Improve a luxury resource to raise happiness across your empire. Roads connect your cities.', act: worker && { label: 'Select the Worker', run: () => selectUnitAt(worker.id, worker.tile) } },
    { key: 'settler', title: 'Found another city', when: mine.length > 0 && !!settler, text: 'Select your Settler to compare nearby sites. Look for fresh water, food and useful resources outside your neighbours’ borders.', act: settler && { label: 'Select the Settler', run: () => selectUnitAt(settler.id, settler.tile) } },
    { key: 'lenses', evergreen: true, title: 'Lenses', when: v.turn >= 6 && mine.length > 0, text: 'Use the buttons below the minimap to compare tile yields, city sites, resources, religion and borders. The borders lens shows which tile each city will claim next.', act: { label: 'Show the yields', run: () => setLens('yields') } },
    { key: 'neighbour', title: neighbour ? `You’ve met ${neighbour.name}` : 'A neighbour', when: !!neighbour, text: 'Open Diplomacy to trade and negotiate with your neighbours. Compare scores and progress in the Demographics tab of your empire report.', act: { label: 'Open Diplomacy', run: open('diplomacy') } },
    { key: 'citystate', title: cityState ? `${cityState.name}, a city-state` : 'A city-state', when: !!cityState, text: `${click(true)} a city-state to see its requests. Complete one or send gold to earn its friendship. Each type offers a different bonus.`, act: cityState && { label: `Speak to ${cityState.name}`, run: () => openCityState(cityState.index) } },
    { key: 'barbarians', title: 'Barbarians', when: barbarian, text: 'Barbarians raid nearby cities from their camps. Clearing a camp earns gold and may help a nearby city-state.' },
    { key: 'policy', title: 'Adopt a social policy', when: s.culture >= s.policyCost, text: 'You have enough culture for a policy. Tradition rewards a few large cities. Liberty helps you expand. Honor supports your military.', act: { label: 'Open Social Policies', run: open('policies') } },
    { key: 'notes', evergreen: true, title: 'What needs deciding', when: v.turn >= 8, text: 'Open your empire report to see what needs attention this turn and when your cities will grow or finish building. The bell opens your notification history.', act: { label: 'Empire report', run: () => openOverview('empire') } },
    { key: 'pantheon', title: 'Found a pantheon', when: !s.pantheon && s.faith >= s.pantheonCost, text: 'Your faith is enough for a pantheon. Pick a belief for your people.', act: { label: 'Open Religion', run: open('religion') } },
    // Religions running out: the last one or two can still be had, with faith now.
    {
      key: `religions${s.religionsLeft}`,
      title: s.religionsLeft === 1 ? 'One religion left to found' : `${s.religionsLeft} religions left to found`,
      when: !s.religion && s.religionsLeft > 0 && s.religionsLeft <= 2 && v.religions.length > 0 && !units.some((u) => u.type === 'great_prophet'),
      text: `The world has room for ${s.religionsLeft} more. A Great Prophet comes at ${s.prophetCost} faith (you have ${s.faith}${s.faithPerTurn > 0 ? `, +${s.faithPerTurn} a turn: ${Math.max(0, Math.ceil((s.prophetCost - s.faith) / s.faithPerTurn))} turns` : ''}). Shrines and temples bring faith: now, or never.`,
      act: { label: 'Open Religion', run: open('religion') },
    },
    { key: 'unhappy', title: 'Your people are unhappy', when: s.happiness < 0, text: 'Unhappy empires grow slowly. Build temples, amphitheaters and colosseums, and improve luxury resources with workers.' },
    { key: 'gold', title: 'You’re losing gold', when: s.income < 0 && s.gold < 50, text: 'Your upkeep is more than you earn. Disband old units, build a Market, or work gold tiles: when the gold runs out, units disband.' },
    { key: 'war', title: 'You’re at war', when: v.players.some((p) => p.war && !p.cityState && p.civ !== 'barbarian' && p.met), text: 'Fortify units in cities and on hills; ranged units fire from behind your lines. Offer peace from Diplomacy when you are ready.' },
  ];
}

/** How to win this game: each way that's on, in a line. */
export function renderHowToWin(): El {
  const settings: Settings | undefined = store.lobby?.settings;
  const on = VICTORIES.filter((x) => settings?.victories[x.id as keyof Settings['victories']] ?? true);
  const close = () => togglePanel('win');
  return h(
    'div.cv-diplo.cv-panel.gd-win',
    {},
    h('button.cv-x', { onclick: close, html: svg('close', 15), title: 'Close (Esc)' }),
    h('div.cv-row', {}, tile('golden', '#b8892a', 40), h('div', {}, h('div.cv-h.big', {}, 'How to win'), h('small.cv-muted', {}, on.length ? `${on.length} way${on.length === 1 ? '' : 's'} in this game` : 'All victory conditions are off. Play as long as you like.'))),
    h(
      'div.gd-ways',
      {},
      ...on.map((x) => h('button.gd-way', { 'data-pedia': `victory:${x.id}`, onclick: () => openPedia(`victory:${x.id}`) }, tile(x.glyph, x.color, 34), h('div', {}, h('b', {}, x.name), h('small.cv-muted', {}, x.id === 'score' ? `The highest score at turn ${settings?.turnLimit ?? 330}, if no one has won before` : x.sub)))),
    ),
    on.length > 0 && h('small.cv-muted', {}, 'Choose a victory type for details or compare everyone’s progress.'),
    h('div.gd-acts', {}, on.length > 0 && h('button.cv-btn', { onclick: () => togglePanel('victory') }, icon('golden', 14), 'Victory progress'), h('button.cv-btn.gold', { onclick: close }, 'Back to map')),
  );
}

export const GUIDE_CSS = `
.cv-advisor .acts .cv-btn.go { background: rgba(106,184,255,.16); border-color: rgba(106,184,255,.45) !important; color: #cfe6ff; }
.gd-win { width: min(520px, 94vw); overflow-y: auto; }
.gd-ways { display: flex; flex-direction: column; gap: 6px; }
.gd-way { display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 11px; background: rgba(255,255,255,.04); border: 1px solid var(--line); }
.gd-way b { display: block; font-size: 13.5px; }
button.gd-way { width: 100%; text-align: left; cursor: pointer; transition: background .12s, border-color .12s; background: rgba(255,255,255,.04) !important; border: 1px solid var(--line) !important; }
button.gd-way:hover { background: rgba(255,255,255,.09) !important; border-color: rgba(242,193,78,.45) !important; }
.gd-acts { display: flex; justify-content: flex-end; gap: 8px; position: sticky; bottom: -18px; margin: 0 -18px -18px; padding: 10px 18px 12px; background: var(--bg2); }
@media (max-width: 760px), (max-height: 520px) {
  .gd-ways { gap: 3px; }
  .gd-way { padding: 3px 8px; gap: 8px; }
  .gd-way .cv-tile { width: 26px !important; height: 26px !important; }
  .gd-acts { bottom: -12px; margin: 0 -12px -12px; padding: 8px 12px; }
}
`;
