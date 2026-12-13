import type { TestControls, TestPlan, TestStep } from '../playtest-model';

const step = (label: string, ticks: number, courier: TestControls, guest = courier): TestStep => ({
  label,
  ticks,
  inputs: [courier, guest],
});
const run = (yaw: number) => ({ keys: ['KeyW', 'ControlLeft'], yaw });
const talk = { keys: ['KeyG'] };
const yes: TestControls = { answer: 'yes' };

/** The companion takes the same path to the lighthouse without a letter.
 * Inputs and checks run on a disposable server via the ordinary test runner. */
export const postbirdTest: TestPlan = {
  players: 2,
  seed: 1,
  radius: 32,
  steps: [
    step('Meet Clover', 16, { yaw: 0 }),
    step('Ask about the letter', 6, talk),
    step('One courier, one visitor', 12, yes, { answer: 'no' }),
    step('Cross the bridge', 155, run(0)),
    step('Post the letter', 12, {}),
    step('Meet Nell', 6, { ...talk, yaw: 38 }, {}),
    step('Accept a secret mission', 10, yes, {}),
    step('Walk to the mill', 65, run(90), {}),
    step('Pick up a present', 12, {}, {}),
    step('Return to the path', 61, run(-90), {}),
    step('Face the bridge', 12, { yaw: 180 }, {}),
    step('Bring Clover a present', 155, run(180), {}),
    step('Look at Clover', 15, { yaw: 15 }, {}),
    step('Give the present', 5, talk, {}),
    step('Celebrate', 15, {}, {}),
  ],
  checks: [
    { metric: 'talk', step: 1, contains: 'Clover', min: 1 },
    { metric: 'dialogue', step: 2, player: 2, contains: 'lighthouse', min: 1 },
    { metric: 'rightProp', step: 3, contains: 'carry-letter', min: 1 },
    { metric: 'rightProp', step: 3, player: 2, max: 0 },
    { metric: 'rightProp', step: 5, max: 0 },
    { metric: 'messages', step: 5, contains: 'Letter delivered', min: 1 },
    { metric: 'messages', step: 5, player: 2, contains: 'No mail', min: 1 },
    { metric: 'dialogue', step: 6, contains: 'windmill', min: 1 },
    { metric: 'rightProp', step: 9, contains: 'take', min: 1 },
    { metric: 'finished', step: 9, max: 0 },
    { metric: 'talk', step: 13, contains: 'Clover', min: 1 },
    { metric: 'rightProp', step: 13, contains: 'take', min: 1 },
    { metric: 'rightProp', max: 0 },
    { metric: 'messages', contains: 'Happy hatchday', min: 1 },
    { metric: 'finished', min: 1 },
    { metric: 'finished', player: 2, max: 0 },
  ],
};
