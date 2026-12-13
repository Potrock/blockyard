// Character work on the CPU. Timings include pose and scene transforms, not rendering.
import { parseArgs } from 'node:util';
import { modules, number, percentile, save } from './local.mjs';
import assert from 'node:assert/strict';

const { values } = parseArgs({
  options: {
    players: { type: 'string', default: '48' },
    frames: { type: 'string', default: '600' },
    json: { type: 'string' },
  },
});
const players = number(values.players, 1, 128, 'players');
const frames = number(values.frames, 1, 3600, 'frames');
const vite = await modules();
const reports = [];
try {
  const { crowd } = await vite.ssrLoadModule('/tests/headless/_crowd.ts');
  for (const performanceMode of [true, false])
    for (const hands of [false, true]) {
      const group = crowd(players, performanceMode, hands);
      try {
        for (let n = 0; n < 90; n++) group.frame();
        assert.equal(group.view.figures.all.length, players);
        const timings = [];
        group.stages.fill(0);
        for (let i = 0; i < frames; i++) {
          const start = performance.now();
          group.frame();
          timings.push(performance.now() - start);
        }
        const [sync, pose, animate, transforms, skinning] = group.stages.map((sum) => +(sum / frames).toFixed(3));
        const p50 = percentile(timings, 0.5),
          p95 = percentile(timings, 0.95);
        assert(group.stats.bones > 0);
        reports.push({ performanceMode, hands, players, frames, ...group.stats, p50, p95, sync, pose, animate, transforms, skinning });
        console.log(
          `${performanceMode ? 'Performance' : 'Standard'} · ${players} guests · ${hands ? 'paired props' : 'empty hands'} · ${group.stats.attached} attached · ${group.stats.bones} bones · ${p50} ms median, ${p95} ms p95 · sync ${sync}, pose ${pose}, animate ${animate}, transforms ${transforms}, skinning ${skinning} ms`,
        );
      } finally {
        group.dispose();
        assert.equal(group.stats.attached, 0);
      }
    }
  save(values.json, { node: process.version, reports });
} finally {
  await vite.close();
}
