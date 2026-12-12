import { adoptable, ALL_POLICIES, IDEOLOGIES, TREES, type Policy, type PolicyTree } from '../rules/policies';
import { ERA_NAMES, ERAS } from '../rules/techs';
import { icon, POLICY_GLYPH } from './icons';
import { ask, store, tone } from './store';
import { bigTitle, h, send, tile, type El } from './ui';

export const TREE_COLOR: Record<string, string> = { tradition: '#b8892a', liberty: '#3a7ac0', honor: '#b8432f', piety: '#8a7aaa', patronage: '#3f8f6f', aesthetics: '#a85ab8', commerce: '#c8a02a', exploration: '#2a8a9a', rationalism: '#4a6ad0' };

export const IDEOLOGY_COLOR: Record<string, string> = { freedom: '#3a7ac0', order: '#b8432f', autocracy: '#4a4a5a' };
const IDEOLOGY_TEXT: Record<string, string> = {
  freedom: 'Specialists, great people and cultural influence.',
  order: 'Production, science and a contented, planned society.',
  autocracy: 'Armies, conquest and the strength of the state.',
};

/**
 * An ideology: once the Industrial Era comes, the choice of one (each shown with its tenets), and
 * after it, its tenets in three levels, adopted with culture like policies (a level-two tenet needs
 * two more of level one than of level two, and so on up).
 */
function renderIdeology(): El | null {
  const s = store.view!.self;
  const have = new Set(s.policies);
  const enough = s.culture >= s.policyCost;
  const LEVEL = ['Level 1', 'Level 2', 'Level 3'];
  if (!s.ideology) {
    if (s.era < ERAS.indexOf('industrial')) return null;
    // (In the Industrial Era it takes three Factories; in the Modern, nothing more.)
    const open = s.ideologyOpen;
    return h(
      'div.cv-ideo',
      {},
      h('div.hd', {}, tile('globe', '#6a4a8a', 34), h('div', {}, h('div.cv-h', {}, open ? 'Choose an ideology' : 'Ideologies'), h('small.cv-muted', {}, open ? 'Adopt an ideology to unlock its tenets. Spend culture on them as you would on policies.' : 'An ideology can be chosen once you have three Factories, or in the Modern Era: a lasting choice, its tenets adopted with culture as policies are.'))),
      h(
        'div.choices',
        {},
        ...IDEOLOGIES.map((ideo) =>
          h(
            'div.cv-ptree',
            {},
            h(
              'div.hd',
              {},
              tile(POLICY_GLYPH[ideo.id] ?? 'crown', IDEOLOGY_COLOR[ideo.id] ?? '#555555', 34),
              h('div.cv-grow', {}, h('div.cv-h', {}, ideo.name), h('small.cv-muted', {}, IDEOLOGY_TEXT[ideo.id] ?? '')),
              open && h('button.cv-btn.gold.small', { onclick: () => ask(`Adopt ${ideo.name}? Changing ideology later requires a revolution.`, `Adopt ${ideo.name}`, () => send({ t: 'ideology', id: ideo.id }), false) }, 'Adopt'),
            ),
            ...ideo.tenets.flatMap((level, i) => [h('div.cv-label', { style: 'margin-top:4px' }, LEVEL[i]), ...level.map((p) => h('div.tenet', { 'data-pedia': `policy:${p.id}` }, h('b', {}, p.name), ' ', h('small', {}, p.text)))]),
          ),
        ),
      ),
    );
  }
  const ideo = IDEOLOGIES.find((i) => i.id === s.ideology);
  if (!ideo) return null;
  const counts = ideo.tenets.map((level) => level.filter((p) => have.has(p.id)).length);
  // (Free tenets, after a revolution: taken without culture.)
  const free = s.freeTenets > 0;
  return h(
    'div.cv-ideo',
    {},
    renderRevolution(ideo.name),
    h('div.hd', {}, tile(POLICY_GLYPH[ideo.id] ?? 'crown', IDEOLOGY_COLOR[ideo.id] ?? '#555555', 34), h('div', {}, h('div.cv-h', {}, `${ideo.name}: tenets`), h('small.cv-muted', {}, `${counts.reduce((a, b) => a + b, 0)} adopted. ${free ? `${s.freeTenets} more free to take (no culture): your revolution's.` : 'A tenet costs culture as a policy does.'}`))),
    h(
      'div.levels',
      {},
      ...ideo.tenets.map((level, i) => {
        const open = i === 0 || counts[i] + 1 <= counts[i - 1] - 1;
        return h(
          'div.level',
          {},
          h('div.cv-label', {}, `${LEVEL[i]}${open ? '' : ` · needs ${counts[i] + 2 - counts[i - 1]} more of level ${i}`}`),
          ...level.map((p) => {
            const can = open && !have.has(p.id);
            const takes = can && (free || enough);
            return h(`button.cv-pol${have.has(p.id) ? '.have' : can ? '.can' : ''}`, { onclick: takes ? () => send({ t: 'policy', id: p.id }) : undefined, disabled: !takes, 'data-pedia': `policy:${p.id}` }, h('b', {}, have.has(p.id) ? '✓ ' : '', p.name, can && free ? h('span.cv-chip.good.free', {}, 'Free') : null), h('small', {}, p.text));
          }),
        );
      }),
    ),
  );
}

/**
 * A revolution, Civ V's, offered when the people's dissent from a rival ideology is high enough: what
 * it is, which ideology, how many of its tenets come free, and the two turns of anarchy it costs;
 * made after a question. Or, during the anarchy, how long it has left.
 */
function renderRevolution(now: string): El | null {
  const s = store.view!.self;
  if (s.anarchy > 0) return h('div.cv-alert.rev', {}, icon('war', 16, tone('#ff7a6a')), h('span', {}, `Anarchy: ${s.anarchy} more turn${s.anarchy === 1 ? '' : 's'} with no gold, science, culture or faith.`));
  const sw = s.ideologySwitch;
  if (!sw) return null;
  const to = IDEOLOGIES.find((i) => i.id === sw.to);
  if (!to) return null;
  const free = sw.free > 0 ? `${sw.free} of its tenets will be free to take (no culture); the rest of yours are lost` : `your ${now} tenets are lost (none come free)`;
  const what = `Your people's dissent has reached ${sw.dissent}: they lean to ${to.name}. A revolution makes ${to.name} your ideology: ${free}, and ${sw.anarchy} turns of anarchy follow, with no gold, science, culture or faith.`;
  return h(
    'div.cv-alert.rev',
    {},
    tile(POLICY_GLYPH[to.id] ?? 'crown', IDEOLOGY_COLOR[to.id] ?? '#555555', 30),
    h('div.cv-grow', {}, h('div.cv-h', {}, `Revolution: ${to.name}?`), h('small', {}, what)),
    h('button.cv-btn.danger.strong.small', { onclick: () => ask(`Revolution: make ${to.name} your ideology? ${free[0].toUpperCase()}${free.slice(1)}, and ${sw.anarchy} turns of anarchy follow.`, 'Revolution', () => send({ t: 'switchIdeology', id: to.id })) }, 'Revolution'),
  );
}


const FOCUS: Record<string, string> = {
  tradition: 'Capital growth and wonders',
  liberty: 'Settlers and expansion',
  honor: 'Unit training and combat',
  piety: 'Faith and religion',
  patronage: 'City-state alliances',
  aesthetics: 'Culture and tourism',
  commerce: 'Gold and trade routes',
  exploration: 'Coastal cities and fleets',
  rationalism: 'Science and universities',
};

export function showPolicies(section: 'branches' | 'ideology') {
  if (section === 'ideology') store.policyPage = 'ideology';
  else if (store.policyPage === 'ideology') store.policyPage = null;
  store.panel = 'policies';
  store.changed++;
}

function restriction(tree: PolicyTree, have: Set<string>) {
  if (ERAS.indexOf(tree.era) > store.view!.self.era) return `Opens in the ${ERA_NAMES[tree.era]}`;
  const excluded = tree.excludes?.find((x) => have.has(x));
  return excluded ? `Closed by ${ALL_POLICIES[excluded].name}` : null;
}

function branches(available: Set<string>, have: Set<string>, enough: boolean) {
  const trees = TREES.map((tree) => {
    const policies = [tree.opener, ...tree.policies];
    const count = policies.filter((p) => have.has(p.id)).length;
    const ready = policies.some((p) => available.has(p.id));
    const lock = restriction(tree, have);
    const progress = `${count} of ${policies.length}`;
    return { tree, lock, ready, count, progress };
  });
  const selected = trees.find((t) => t.tree.id === store.policyPage) ?? trees.find((t) => t.ready && t.count) ?? trees.find((t) => t.ready) ?? trees[0];
  const current = selected.tree;
  const choose = (id: string) => {
    store.policyPage = id;
    store.changed++;
  };
  const rail = h('nav.pl-rail.cv-scroll', { 'aria-label': 'Policy branches' },
    ...trees.map(({ tree, ready, lock, progress, count }) => {
      const on = current.id === tree.id;
      const state = lock ?? (count ? progress : FOCUS[tree.id]);
      return h(`button.pl-branch${on ? '.on' : ''}${lock ? '.locked' : ''}`,
        { onclick: () => choose(tree.id), 'data-focus': `policy-${tree.id}`, 'aria-pressed': String(on) },
        tile(POLICY_GLYPH[tree.id], TREE_COLOR[tree.id], 36),
        h('div.cv-grow', {}, h('b', {}, tree.name), h('small', {}, state)),
        lock ? icon('lock', 13) : have.has(tree.finisher.id) ? icon('check', 16, 'var(--good)') : ready && enough ? h('span.pl-dot', { title: 'A policy is available' }) : null,
      );
    }),
  );
  const choices = h('select.cv-input.pl-choose', { 'aria-label': 'Policy branch' }, ...trees.map(({ tree, progress, lock }) =>
    h('option', { selected: tree === current, value: tree.id }, `${tree.name} · ${lock ?? progress}`)));
  choices.addEventListener('change', () => {
    choices.blur();
    choose((choices as HTMLSelectElement).value);
  });
  const entry = (p: Policy) => {
    const known = have.has(p.id);
    const valid = available.has(p.id);
    const can = valid && enough;
    const needs = (p.needs ?? []).filter((id) => !have.has(id)).map((id) => ALL_POLICIES[id].name);
    const why = selected.lock ?? (!have.has(current.id) ? `Adopt ${current.name} first` : `Requires ${needs.join(' and ')}`);
    const badge = known ? 'Adopted' : valid ? can ? 'Adopt' : 'Needs culture' : why;
    return h(`button.pl-item${known ? '.known' : can ? '.ready' : ''}${p === current.opener ? '.opener' : ''}`,
      { disabled: !can, 'data-pedia': `policy:${p.id}`, onclick: can ? () => send({ t: 'policy', id: p.id }) : undefined },
      h('b', {}, p === current.opener ? `Open ${p.name}` : p.name), h('p', {}, p.text),
      h('span.pl-state', {}, icon(known ? 'check' : valid ? can ? 'plus' : 'culture' : 'lock', 13), badge),
    );
  };
  const finish = have.has(current.finisher.id);
  return h('div.pl-body', {},
    rail, choices,
    h(`div.pl-detail.cv-scroll.pl-${current.id}`, { style: `--branch:${TREE_COLOR[current.id]}` },
      h('div.pl-title', {},
        tile(POLICY_GLYPH[current.id], TREE_COLOR[current.id], 48),
        h('div.cv-grow', {}, h('h2', {}, current.name), h('small', {}, FOCUS[current.id])),
        h('div.pl-progress', {}, selected.progress, h('div', {}, ...[current.opener, ...current.policies].map((p) => h(`i${have.has(p.id) ? '.on' : ''}`)))),
      ),
      selected.lock && h('div.pl-restriction', {}, icon('lock', 16), selected.lock),
      !selected.lock && !!current.excludes?.length && !have.has(current.id) && h('div.pl-restriction', {}, icon('info', 16), `Adopting ${current.name} closes ${current.excludes.map((id) => ALL_POLICIES[id].name).join(' and ')}.`),
      h('div.pl-grid', {}, entry(current.opener), ...current.policies.map(entry)),
      h(`div.pl-finish${finish ? '.known' : ''}`,
        { 'data-pedia': `policy:${current.finisher.id}` }, icon(finish ? 'check' : 'trophy', 21, 'var(--gold)'),
        h('div', {}, h('b', {}, finish ? 'Branch complete' : 'Reward for completing this branch'), h('p', {}, current.finisher.text))),
    ),
  );
}

export function renderPolicies() {
  const s = store.view!.self;
  // The server and the browser use the same prerequisites, exclusivity and era checks.
  const available = new Set(adoptable({ policies: s.policies, ideology: s.ideology ?? undefined }, s.era).map((p) => p.id));
  const enough = s.culture >= s.policyCost;
  const eta = s.culturePerTurn > 0 ? Math.ceil((s.policyCost - s.culture) / s.culturePerTurn) : null;
  const next = enough ? available.size ? 'Choose a policy' : 'No policies available' : eta ? `${eta} turn${eta === 1 ? '' : 's'} to go` : 'Earn culture to adopt policies';
  const canSee = !!s.ideology || s.era >= ERAS.indexOf('industrial');
  const ideology = canSee && store.policyPage === 'ideology';
  const sub = `${s.culture} / ${s.policyCost} culture · ${next}`;
  return h('div.cv-big.cv-panel.pl-panel', {},
    ...bigTitle('crown', '#a87235', 'Social policies', sub, 'policies'),
    canSee && h('nav.pl-tabs', { 'aria-label': 'Policy type' },
      h(`button${!ideology ? '.on' : ''}`, { onclick: () => showPolicies('branches'), 'data-focus': 'branches', 'aria-pressed': String(!ideology) }, icon('crown', 16), 'Policies'),
      h(`button${ideology ? '.on' : ''}`, { onclick: () => showPolicies('ideology'), 'data-focus': 'ideology', 'aria-pressed': String(ideology) },
        icon('vote', 16), 'Ideology', s.freeTenets > 0 ? ` · ${s.freeTenets} free` : !s.ideology && s.ideologyOpen && h('span.pl-dot')),
    ),
    ideology ? h('div.pl-ideas.cv-scroll', {}, renderIdeology()) : branches(available, new Set(s.policies), enough),
  );
}
