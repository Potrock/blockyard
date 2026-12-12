import type { SelfWire } from '../protocol';
import { pathTo } from '../rules/techs';

type Progress = Pick<SelfWire, 'techCosts' | 'research' | 'science' | 'mates'>;

/**
 * Forecast each step at today's science rate, including progress already earned and the science
 * carried to the next technology. Only count a teammate on the technology they are studying.
 */
export function completionTurns(s: Progress, path: string[]) {
  const turns = new Map<string, number>();
  let elapsed = 0;
  let overflow = 0;
  for (const id of path) {
    const rate = s.science + s.mates.reduce((sum, mate) => sum + (mate.researching === id ? mate.science : 0), 0);
    if (rate <= 0) break;
    const remaining = s.techCosts[id] - (s.research[id] ?? 0) - overflow;
    const duration = Math.max(1, Math.ceil(remaining / rate));
    overflow = duration * rate - remaining;
    elapsed += duration;
    turns.set(id, elapsed);
  }
  return turns;
}

/** Selecting a goal replaces the queue with its outstanding prerequisites in research order. */
export function researchPlan(s: Progress, known: ReadonlySet<string>, target: string) {
  const path = target === 'future_tech' && known.has(target) ? [target] : pathTo(known, target);
  const science = path.reduce((sum, id) => sum + Math.max(0, s.techCosts[id] - (s.research[id] ?? 0)), 0);
  return { path, science, turns: completionTurns(s, path).get(target) };
}
