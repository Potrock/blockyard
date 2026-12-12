import type { CityInfo } from '../protocol';
import { BUILDINGS } from '../rules/buildings';
import { isProject } from '../rules/projects';
import { UNITS } from '../rules/units';
import { ABILITY_TEXT } from './concepts';
import { effectLines } from './pedia';
import { h, type El } from './ui';

type Kind = CityInfo['options'][number]['kind'];

/** Use the same effects and abilities as the Civilopedia. Keep the list short enough to scan. */
export function benefit(kind: Kind, id: string) {
  if (kind === 'project') return isProject(id) ? 'Contribute to a World Congress project' : 'Build part of the spaceship';
  if (kind === 'building') {
    const b = BUILDINGS[id];
    if (!b) return '';
    const effects = effectLines(b.effects, b.note).filter(Boolean);
    const pair = effects.slice(0, 2).join(' · ');
    return pair.length > 58 ? effects[0] : pair;
  }
  const unit = UNITS[id];
  if (!unit) return '';
  const ability = unit.abilities?.find((a) => a !== 'no_attack' && ABILITY_TEXT[a]);
  if (ability && (!unit.strength || unit.class === 'recon')) return ABILITY_TEXT[ability];
  const power = unit.ranged ? `${unit.ranged} ranged strength` : unit.strength ? `${unit.strength} strength` : '';
  return [power, `${unit.moves} move${unit.moves === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
}

type List = readonly [string, El[]];
let last: { city: number; query: string; group: string } | null = null;

export function resetProductionFilter() {
  last = null;
}

/** Production is shown both in the city and in the empire overview. Small lists need no filters. */
export function productionList(city: number, sections: List[]): El[] {
  const groups = sections.filter(([, rows]) => rows.length).map(([name, rows]) => ({
    name, rows, el: h('section.cv-build-group', {}, h('h4.cv-label', {}, name), ...rows),
  }));
  const contents = groups.map((g) => g.el);
  if (groups.reduce((n, g) => n + g.rows.length, 0) <= 7) return contents;
  if (last?.city !== city) last = { city, query: '', group: '' };
  const filter = last;
  if (!groups.some((g) => g.name === filter.group)) filter.group = '';
  const input = h('input.cv-input', {
    type: 'search', value: filter.query, placeholder: 'Name or benefit', 'aria-label': 'Find a build',
  }) as HTMLInputElement;
  const select = h('select.cv-input', { 'aria-label': 'Production category' },
    h('option', { value: '' }, 'All types'),
    ...groups.map((g) => h('option', { value: g.name, selected: filter.group === g.name }, g.name)),
  ) as HTMLSelectElement;
  const empty = h('div.cv-no-build.cv-muted', {}, 'No matching items.');
  function show() {
    filter.query = input.value;
    filter.group = select.value;
    const word = filter.query.toLowerCase().trim();
    let count = 0;
    for (const g of groups) {
      const before = count;
      for (const row of g.rows) {
        const name = row.querySelector('.n')?.textContent ?? '';
        const detail = row.querySelector('.cv-benefit')?.textContent ?? '';
        row.hidden = (!!filter.group && g.name !== filter.group) || !`${name} ${detail}`.toLowerCase().includes(word);
        if (!row.hidden) count++;
      }
      g.el.hidden = count === before;
    }
    empty.hidden = count > 0;
  }
  input.addEventListener('input', show);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
  select.addEventListener('change', () => {
    show();
    select.blur();
  });
  show();
  return [h('div.cv-build-filter', {}, input, select), ...contents, empty];
}
