import { countTicks } from '../playtest-checks';
import type { TestControls, TestPlan, TestStep, TestRef } from '../playtest-model';

export const presets = {
  inspect: 'Inspect spawn',
  walk: 'Walk and jump',
  pair: 'Two-player movement',
  dialogue: 'Two dialogue choices',
  idle: '10 seconds idle',
};
export type Preset = keyof typeof presets;

export function preset(test: Preset): TestPlan {
  const base = { players: 1, seed: 1, radius: 16 };
  if (test === 'inspect' || test === 'idle')
    return { ...base, steps: [{ ticks: test === 'inspect' ? 30 : 300, label: test === 'inspect' ? 'Arrive' : 'Wait' }] };
  if (test === 'dialogue')
    return {
      ...base,
      players: 2,
      steps: [
        { label: 'Meet the guide', ticks: 15 },
        { label: 'Talk', ticks: 5, inputs: [{ keys: ['KeyG'] }, { keys: ['KeyG'] }] },
        { label: 'Answer', ticks: 15, inputs: [{ answer: 'yes' }, { answer: 'no' }] },
      ],
      checks: [1, 2].flatMap((player) => [
        { metric: 'talk', player, step: 1, min: 1 },
        { metric: 'dialogue', player, step: 2, min: 1 },
        { metric: 'dialogue', player, step: 3, max: 0 },
      ]),
    };
  const duo = test === 'pair';
  const move = (a: string[], b: string[]) => (duo ? [{ keys: a }, { keys: b }] : [{ keys: a }]);
  return {
    ...base,
    players: duo ? 2 : 1,
    steps: [
      { label: 'Spawn', ticks: 15 },
      { label: 'Set off', ticks: 34, inputs: move(['KeyW'], ['KeyA']) },
      { label: 'Jump', ticks: 10, inputs: move(['KeyW', 'Space'], ['KeyA', 'Space']) },
      { label: 'Turn', ticks: 22, inputs: move(['KeyD'], ['KeyW']) },
      { label: 'Land', ticks: 15 },
    ],
    checks: Array.from({ length: duo ? 2 : 1 }, (_, i) => ({ metric: 'distance', player: i + 1, min: 1 })),
  };
}

export const refOf = ({ id, testRevision }: TestRef): TestRef => ({ id, testRevision });
export const seconds = (ticks: number) => (ticks / 30).toFixed(2) + 's';
export function controlsText(input?: TestControls) {
  const keys = (input?.keys ?? []).map((k) => k.replace(/^Key([A-Z])$/, '$1').replace('ShiftLeft', 'Shift'));
  if (input?.click) keys.push(input.click);
  if (input?.answer) keys.push(input.answer);
  if (input?.yaw !== undefined || input?.pitch !== undefined) keys.push('Aim');
  return keys.join(' + ') || 'Idle';
}
export function stepTitle(step: TestStep, index: number) {
  return (
    step.label ||
    (step.inputs?.some((input) => controlsText(input) !== 'Idle') ? step.inputs.map(controlsText).join(' / ') : 'Wait ' + (index + 1))
  );
}

/** Reordering and inserting keep numbered checks pinned to their original
 * step. Finish checks always follow the last step. */
export function reorder(plan: TestPlan, steps: TestStep[]) {
  if (plan.checks)
    plan.checks = plan.checks.flatMap((c) => {
      if (!c.step) return [c];
      const index = steps.indexOf(plan.steps[c.step - 1]);
      return index < 0 ? [] : [{ ...c, step: index + 1 }];
    });
  plan.steps = steps;
}

export function resizeCrew(plan: TestPlan, players: number) {
  for (const step of plan.steps) if (step.inputs) step.inputs = step.inputs.slice(0, players);
  if (plan.checks) plan.checks = plan.checks.filter((c) => (c.player ?? 1) <= players);
  plan.players = players;
}

export function insertStep(plan: TestPlan, index: number, duplicate = false) {
  const steps = plan.steps.slice();
  const remaining = 900 - countTicks(steps);
  if (remaining <= 0 || steps.length >= 24) return false;
  const next: TestStep = duplicate ? structuredClone(steps[index]) : { ticks: 30 };
  if (duplicate && next.ticks > remaining) return false;
  next.ticks = Math.min(next.ticks, remaining);
  steps.splice(index + 1, 0, next);
  reorder(plan, steps);
  return true;
}
