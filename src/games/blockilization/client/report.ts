import harbour from '../pictures/harbour.webp?url';
import { CIVS } from '../rules/civs';
import { ERA_NAMES, ERAS, TECHS } from '../rules/techs';
import { icon, techGlyph } from './icons';
import { decisions } from './notes';
import { completionTurns } from './research';
import { store } from './store';
import { h, idleUnits, itemArt, itemName, openCity, portrait, selectNextIdle, tile, togglePanel, year, type El } from './ui';

interface Milestone {
  turns: number;
  title: string;
  detail: string;
  art: () => El;
  fraction: number;
  color: string;
  go: () => void;
}

/**
 * The forecast uses exactly the estimates on the city screens and technology tree. Production beyond
 * the first item depends on future citizens and resources, so we only forecast the current project.
 */
function milestones(): Milestone[] {
  const v = store.view!;
  const s = v.self;
  const list: Milestone[] = [];
  const path = s.researching ? [s.researching, ...s.techQueue] : [];
  for (const [id, turns] of completionTurns(s, path)) {
    list.push({
      turns, title: TECHS[id].name, detail: id === s.researching ? 'Research' : 'Queued research',
      fraction: (s.research[id] ?? 0) / s.techCosts[id], color: '#73d3f3',
      art: () => tile(techGlyph(id), '#245b7c', 38), go: () => togglePanel('tech'),
    });
  }
  if (s.culture < s.policyCost && s.culturePerTurn > 0) list.push({
    turns: Math.ceil((s.policyCost - s.culture) / s.culturePerTurn), title: 'New social policy', detail: 'Culture',
    fraction: s.culture / s.policyCost, color: '#d5a1f6',
    art: () => tile('crown', '#654491', 38), go: () => togglePanel('policies'),
  });
  for (const c of v.cities) {
    if (c.owner !== v.you || c.razing) continue;
    const go = () => openCity(c.id);
    const b = c.building;
    if (b) list.push({
      turns: b.turns, title: itemName(b.kind, b.id), detail: `${c.name} · Production`,
      fraction: b.progress, color: '#f4c279', art: () => itemArt(b.kind, b.id, 38), go,
    });
    if (c.growth && c.growth > 0) list.push({
      turns: c.growth, title: `${c.name} grows to ${c.pop + 1}`, detail: 'Population',
      fraction: (c.food ?? 0) / Math.max(1, c.foodNeed ?? 0), color: '#80d39a',
      art: () => tile('food', '#34735a', 38), go,
    });
    if (c.borderTurns) list.push({
      turns: c.borderTurns, title: `${c.name} gains a tile`, detail: 'Border expansion',
      fraction: (c.culture ?? 0) / Math.max(1, c.cultureNeed ?? 0), color: '#ca9bea',
      art: () => tile('culture', '#72477e', 38), go,
    });
  }
  return list.sort((a, b) => a.turns - b.turns);
}

function due(m: Milestone) {
  return h('button.rp-due', { onclick: m.go, style: `--accent:${m.color}` },
    m.art(),
    h('div.cv-grow', {},
      h('div.cv-row', {},
        h('b.cv-grow', {}, m.title),
        h('strong', {}, m.turns === 1 ? 'Next turn' : `${m.turns} turns`),
      ),
      h('small', {}, m.detail),
      h('div.rp-pace', {}, h('i', { style: `width:${Math.min(100, Math.max(0, m.fraction * 100))}%` })),
    ),
  );
}

export function empireReport(switchTo: (tab: 'cities' | 'units' | 'demographics' | 'diplomacy') => void) {
  const v = store.view!;
  const s = v.self;
  const civ = CIVS[s.civ];
  const cities = v.cities.filter((c) => c.owner === v.you);
  const population = cities.reduce((n, c) => n + c.pop, 0);
  const units = v.units.filter((u) => u.owner === v.you);
  const orders = idleUnits().length;
  const choices = decisions();
  const future = milestones();
  const stat = (glyph: string, label: string, amount: number, onclick: () => void) =>
    h('button.rp-stat', { onclick }, icon(glyph, 19), h('b', {}, String(amount)), label, icon('forward', 13));
  return h('div.ov-scroll.cv-scroll', {},
    h('div.rp', {},
      h('div.rp-banner', { style: `--harbour:url("${harbour}");--civ:${civ.color}` },
        portrait(civ.id, 118),
        h('div.cv-grow', {}, h('div.cv-label', {}, `${ERA_NAMES[ERAS[s.era]]} · Turn ${v.turn} · ${year(v.turn)}`),
          h('h2', {}, civ.name), h('div', {}, civ.ability.name)),
        h('button.cv-btn', { onclick: () => togglePanel('atlas') }, icon('globe', 18), 'World map'),
      ),
      h('div.rp-stats', {},
        stat('city', cities.length === 1 ? 'City' : 'Cities', cities.length, () => switchTo('cities')),
        stat('pop', 'Population', population, () => switchTo('demographics')),
        stat('sword', units.length === 1 ? 'Unit' : 'Units', units.length, () => switchTo('units')),
        stat('trophy', 'Score', v.players[v.you].score, () => togglePanel('victory')),
      ),
      h('div.rp-cols', {},
        h('section', {}, h('h3', {}, 'This turn'),
          ...choices.map((d) => h(`button.rp-decision${d.needed ? '.needed' : ''}`,
            { onclick: () => { store.panel = null; d.act(); } },
            tile(d.glyph, d.color, 36), h('div.cv-grow', {}, h('b', {}, d.text), d.needed && h('small', {}, 'Required to end turn')), icon('forward', 15))),
          orders > 0 && h('button.rp-decision', { onclick: () => { store.panel = null; selectNextIdle(); } },
            tile('moves', '#286375', 36),
            h('div.cv-grow', {}, h('b', {}, orders === 1 ? '1 unit needs orders' : `${orders} units need orders`), h('small', {}, 'Select the next unit')),
            icon('forward', 15)),
          !choices.length && !orders && h('div.rp-clear', {}, icon('check', 19, 'var(--good)'), s.ready ? 'Waiting for the other players' : 'No pending orders'),
          h('h3', {}, 'Cities'),
          !cities.length && h('p', {}, 'Found a city with a Settler to start production.'),
          ...cities.map((c) => {
            const b = c.building;
            return h('button.rp-city', { onclick: () => openCity(c.id) },
              h('span.rp-pop', { title: 'Population' }, String(c.pop)),
              h('div.cv-grow', {}, h('b', {}, c.capital && icon('crown', 14, 'var(--gold)'), c.name),
                h('small', {}, b ? itemName(b.kind, b.id) : c.puppet ? 'Puppet city' : 'Choose production')),
              b ? itemArt(b.kind, b.id, 34) : icon('hammer', 20, 'var(--gold)'), icon('forward', 14));
          }),
        ),
        h('section', {}, h('h3', {}, 'Coming up', h('small', {}, 'At current rates')),
          ...future.map(due),
          !future.length && h('p', {}, 'As your cities grow, their next builds, discoveries and new territory will appear here.'),
        ),
      ),
    ),
  );
}
