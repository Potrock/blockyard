import { MockLanguageModelV4 } from 'ai/test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { GameLibrary } from '../../src/platform/host/library';
import { assist } from '../../src/platform/host/studio-agent';
import { tools } from '../../src/platform/host/editor';
import { Drafts, type EditorAccess } from '../../src/platform/host/drafts';
import { buildGame } from '../../src/platform/package/build';
import { smokeTest } from '../../src/platform/host/packaged';
import { check } from './_harness';

export default async function agentTest() {
  const root = mkdtempSync(join(tmpdir(), 'blockyard-agent-'));
  const wasm = readFileSync('engine/pkg/voxel_engine_bg.wasm');
  const lib = GameLibrary.open({
    root,
    publicUrl: 'http://localhost',
    platform: 'test',
    taken: () => false,
    build: (folder, out, id, staged) => buildGame(folder, { out, id, staged }),
    smoke: (dir) => smokeTest(dir, wasm, { seconds: 1 }),
  });
  const a: EditorAccess = { account: 'tester', publish: false, site: 'http://localhost', allowed: () => true, reserve: () => () => null };
  const d = new Drafts(lib);
  const game = 'agent-test';
  try {
    const { revision } = await d.create(a, game, true, { template: 'hunt' });
    let step = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const n = step++;
        if (n === 2) check(JSON.stringify(prompt).includes('Preview build failed'), 'diagnostics sent back for correction');
        const call = (toolName: string, args: object) => ({
          type: 'tool-call' as const,
          toolCallId: 'op-' + n,
          toolName,
          input: JSON.stringify(args),
        });
        return {
          content:
            n === 0
              ? [call('read', { path: 'server.ts', offset: 0 })]
              : n <= 2
                ? [
                    call('patch', {
                      edits: [{ path: 'server.ts', oldText: n === 1 ? "'Hearts'" : "'Broken", newText: n === 1 ? "'Broken" : "'Gems'" }],
                    }),
                  ]
                : [{ type: 'text' as const, text: 'Done.' }],
          finishReason: { unified: n === 3 ? ('stop' as const) : ('tool-calls' as const), raw: undefined },
          usage: {
            inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 15, text: 15, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });
    const answer = await assist(d, a, { game, revision, prompt: 'Rename the counter' }, tools(d, a), model);
    const server = () => d.read(a, game, 'server.ts', 'utf8', 0, 9000).content;
    check(
      answer.ready && answer.log.includes('apply_edits failed') && server().includes("'Gems'"),
      'agent corrected syntax and produced a passing draft',
    );
    check(!lib.record(game), 'agent has no release');
    await d.restoreBackup(a, game, answer.revision);
    check(server().includes("'Hearts'"), 'recovery restores original sources');
  } finally {
    d.close();
    rmSync(root, { recursive: true, force: true });
  }
}
