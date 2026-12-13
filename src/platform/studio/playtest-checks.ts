import type { TestCheck, TestFrame, TestMetric, TestPlan, TestReport } from './playtest-model';

export const globalMetric = (key: TestMetric) => key === 'entities' || key === 'props' || key === 'pickups';
export const textMetric = (key: TestMetric) =>
  key === 'talk' || key === 'dialogue' || key === 'held' || key === 'leftProp' || key === 'rightProp' || key === 'vehicle' || key === 'messages';
export const countTicks = (steps: TestPlan['steps']) => steps.reduce((n, step) => n + step.ticks, 0);

/** Cross-field checks shared by the visual editor and the host. Tool schemas
 * also bound all individual values, including key codes and tick counts. */
export function planProblem(plan: TestPlan): string | undefined {
  if (countTicks(plan.steps) > 900) return 'Use at most 900 ticks per playtest.';
  if (plan.steps.some((step) => (step.inputs?.length ?? 0) > plan.players) || plan.checks?.some((c) => (c.player ?? 1) > plan.players))
    return 'A test input or check refers to a player outside this test.';
  for (const [i, c] of (plan.checks ?? []).entries()) {
    const prefix = 'Check ' + (i + 1) + ' · ';
    if ((c.step ?? 0) > plan.steps.length) return prefix + 'Choose a step in this test.';
    if ((c.min === undefined && c.max === undefined) || (c.min ?? -Infinity) > (c.max ?? Infinity))
      return prefix + 'Give a minimum or maximum and put the smaller number first.';
    if (c.contains !== undefined && !textMetric(c.metric))
      return prefix + 'Only dialogue, talk, held, leftProp, rightProp, vehicle and messages accept a text match.';
  }
}

/** Never execute patterns from a project. */
const matches = (s: string, c: TestCheck) => !!s && (!c.contains || s.toLowerCase().includes(c.contains.toLowerCase()));

/** Evaluate at each boundary, even for a failing run. Message counters live
 * outside the bounded transcript so busy games cannot hide a passed check. */
export function checkpoints(plan: TestPlan) {
  const checks = plan.checks ?? [];
  const results: TestReport['checks'] = [];
  const messages = checks.flatMap((c, i) => (c.metric === 'messages' ? [{ i, c, count: 0 }] : []));
  return {
    results,
    message(event: TestReport['events'][number]) {
      for (const counter of messages) {
        if ((event.shared || event.player === (counter.c.player ?? 1)) && matches(event.text, counter.c)) counter.count++;
      }
    },
    visit(step: number, frame: TestFrame) {
      for (const [i, c] of checks.entries()) {
        if ((c.step ?? plan.steps.length) !== step) continue;
        const key = c.metric;
        const p = frame.players[(c.player ?? 1) - 1];
        let actual: number, observed: string | undefined;
        if (globalMetric(key)) actual = frame[key];
        else if (key === 'messages') actual = messages.find((m) => m.i === i)!.count;
        else if (textMetric(key)) {
          observed =
            key === 'dialogue'
              ? p.dialogue
                ? [p.dialogue.title, p.dialogue.text, p.dialogue.yes, p.dialogue.no].join(' · ')
                : ''
              : (p[key] ?? '');
          actual = Number(matches(observed, c));
          observed = observed.slice(0, 200);
        } else actual = Number(p[key]);
        const passed = Number.isFinite(actual) && actual >= (c.min ?? -Infinity) && actual <= (c.max ?? Infinity);
        results[i] = { ...c, tick: frame.tick, actual, passed, ...(observed !== undefined && { observed }) };
      }
    },
  };
}

export function checkTarget(c: TestCheck) {
  return (globalMetric(c.metric) ? '' : 'P' + (c.player ?? 1) + ' ') + c.metric + (c.contains ? ' “' + c.contains + '”' : '');
}

export function checkBounds(c: TestCheck) {
  if (c.max === undefined) return '≥ ' + c.min;
  if (c.min === undefined) return '≤ ' + c.max;
  return c.min === c.max ? '= ' + c.min : c.min + ' to ' + c.max;
}

export function describeCheck(c: TestReport['checks'][number]) {
  const actual = c.observed !== undefined ? (c.observed ? '“' + c.observed + '”' : 'none') : c.actual;
  return [
    c.step === undefined ? 'Finish' : c.step ? 'Step ' + c.step : 'Spawn',
    checkTarget(c) + ' ' + checkBounds(c),
    'got ' + actual,
  ].join(' · ');
}

export function failedCheck(c: TestReport['checks'][number]) {
  const who = 'Player ' + (c.player ?? 1);
  const text = c.contains ? ' “' + c.contains + '”' : '';
  if (c.metric === 'messages' && c.min === 1 && c.actual === 0)
    return who + ' saw no ' + (text ? 'message containing' + text : 'HUD messages') + ' by this step.';
  if (c.metric === 'dialogue' && c.min === 1 && !c.observed) return who + ' had no open dialogue at this step.';
  if (c.metric === 'alive' && c.min === 1 && c.actual === 0) return who + ' was no longer alive.';
  if (c.metric === 'grounded' && c.min === 1 && c.actual === 0) return who + ' was still in the air.';
  return (
    'Expected ' + checkTarget(c) + ' ' + checkBounds(c) + ', got ' + (c.observed === undefined ? c.actual : c.observed || 'none') + '.'
  );
}
