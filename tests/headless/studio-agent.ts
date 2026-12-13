import { MockLanguageModelV4 } from 'ai/test';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { rejects } from 'node:assert/strict';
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
    await queuedReview(d,a);
  } finally {
    d.close();
    rmSync(root, { recursive: true, force: true });
  }
}

/** A different project can occupy the owner's build queue between an Apply
 * click and the write. Simulate a lost browser connection in that window. */
async function queuedReview(d: Drafts, a: EditorAccess) {
  const game='waiting-review';
  const {revision,previewId}=await d.create(a,game,false,{template:'hunt'});
  let session='';
  const response=Object.assign(new EventEmitter(),{
    writeHead(){return this;},end(){},
    write(line:string){
      const event=JSON.parse(line.slice(6));
      if(event.type==='open')session=event.session;
      return true;
    },
  });
  d.chats.attach(a.account,previewId,response as unknown as ServerResponse,()=>true);
  const request='c'.repeat(32);
  const keys=[a.account,previewId,session] as const;
  check(d.chats.send(...keys,{revision,request,message:'Try a change',propose:true}),'attached a review request');
  await d.chats.next(...keys,0,()=>true,new AbortController().signal);
  const before=d.read(a,game,'server.ts','utf8',0,9000).content;
  const staged=await d.chats.propose(...keys,request,revision,'Review this edit',async()=>({
    files:[{path:'server.ts',before,after:before+'\n// proposed\n'}],
    test:{seed:1,ticks:60,checks:[],distances:[0,0]},
  }));
  check(staged?.files===1,'one changed file');
  const first=d.create(a,'other-project',false,{template:'sprint'});
  const waiting=d.applyProposal(a,game,revision,session,request);
  response.emit('close');
  await Promise.all([first,rejects(waiting,{status:409})]);
  check(d.read(a,game,'server.ts','utf8',0,9000).revision===revision,'detached proposals cannot change a queued project');
}
