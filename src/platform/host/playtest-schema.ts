import { z } from 'zod';
import { metrics, type TestPlan } from '../studio/playtest-model';

export const testId = z.string().regex(/^[a-f0-9]{24}$/);
export const testRef = z
  .strictObject({ id: testId, testRevision: testId })
  .describe('The id and testRevision returned by list_playtests or save_playtest.');
export const timeline = z
  .boolean()
  .optional()
  .describe('Return sampled x,z trails and a clean background map instead of the usual path image.');
export const testOptions = {
  players: z.number().int().min(1).max(4).optional().describe('Simultaneous guest players. Default 1.'),
  seed: z.number().int().min(0).max(4294967295).optional().describe('Default seed 1. A game can set its own world seed.'),
  radius: z.number().int().min(4).max(32).optional().describe('Map radius in blocks around player 1 at the end. Default 16.'),
  probes: z
    .array(
      z.strictObject({
        x: z.number().int().min(-1000000).max(1000000),
        y: z.number().int().min(0).max(255),
        z: z.number().int().min(-1000000).max(1000000),
      }),
    )
    .max(32)
    .optional()
    .describe('Inspect exact block coordinates. Unloaded blocks return null.'),
};

const testInputs = z.strictObject({
  keys: z
    .array(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/))
    .max(12)
    .optional()
    .describe('KeyboardEvent codes held for the step, e.g. KeyW and Space. Release between consecutive presses.'),
  click: z.enum(['primary', 'secondary']).optional(),
  answer: z
    .enum(['yes', 'no', 'close'])
    .optional()
    .describe(
      'Once on the first tick, choose the first or second answer or dismiss an open Studio dialogue. Press KeyG in an earlier step to talk.',
    ),
  yaw: z.number().min(-360).max(360).optional().describe('Absolute yaw in degrees. 0 faces -Z, 90 faces -X.'),
  pitch: z.number().min(-89).max(89).optional().describe('Absolute pitch in degrees, positive up.'),
});
export const testRun = {
  ...testOptions,
  steps: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(48).optional(),
        ticks: z.number().int().min(1).max(300),
        inputs: z
          .array(testInputs)
          .max(4)
          .optional()
          .describe('One controls object per player, in order. Omitted players release inputs and retain their view.'),
      }),
    )
    .min(1)
    .max(24),
  checks: z
    .array(
      z.strictObject({
        metric: z.enum(metrics),
        player: z.number().int().min(1).max(4).optional(),
        step: z.number().int().min(0).max(24).optional().describe('0 for spawn, 1 for end of step 1. Defaults to finish.'),
        contains: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .optional()
          .describe('Case-insensitive substring in dialogue, talk, held, vehicle, messages or a Carry action ID (leftProp, rightProp).'),
        min: z.number().optional(),
        max: z.number().optional(),
      }),
    )
    .max(16)
    .optional()
    .describe(
      'Inclusive bounds. Players numbered from 1. Distance from spawn. Messages count matching HUD updates so far. Boolean and text matches are 1 or 0.',
    ),
};

export function testPlan(p: z.output<z.ZodObject<typeof testRun>>): TestPlan {
  return { players: p.players ?? 1, seed: p.seed ?? 1, radius: p.radius ?? 16, probes: p.probes, steps: p.steps, checks: p.checks };
}
