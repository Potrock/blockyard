import { equal, match, ok } from 'node:assert/strict';
import { focusMenu } from '../../src/platform/host/editor-schema';
import { importPrompt, kickoff, setupCommand, setupTask, styleRequest, tasks, validDraft } from '../../src/platform/studio/mcp-start';

export default function mcpStart() {
  const origin = 'https://games.example:9010';
  equal(setupCommand(origin + '/play?q=2#x', 'Codex'), 'codex mcp add blockyard --url ' + origin + '/mcp');
  equal(
    setupCommand('http://localhost:8787', 'Claude Code', 'art'),
    'claude mcp add --transport http --scope user blockyard "http://localhost:8787/mcp?focus=art"',
  );
  equal(setupCommand('http://[::1]:8787', 'Codex', 'world'), 'codex mcp add blockyard --url "http://[::1]:8787/mcp?focus=world"');
  for (const invalid of ['ws://games.example', '127.0.0.1', 'https://x@y', 'file:///tmp/pack', 'https://hello;echo', 'https://x$USER.test'])
    equal(setupCommand(invalid, 'Codex'), undefined);
  for (const value of ['__proto__', 'read_api', '', 'world; echo', null]) equal(setupTask(value), 'game');
  for (const task of tasks) {
    equal(setupTask(task), task);
    const prompt = kickoff(task, 'tide-2', 'local idea');
    ok(prompt.includes('"tide-2"') && !prompt.includes('local idea'));
    if (task !== 'game') {
      const commands = focusMenu(task)!.names;
      ok(commands.has('list_games') && commands.has('list_files'));
      for (const [name] of prompt.matchAll(/\b[a-z]+_[a-z_]+/g)) ok(commands.has(name), task + ' missing ' + name);
    }
    for (const id of ['X', '../project', 'id with spaces', 'id\nsecret', 'a'.repeat(33)]) {
      ok(!validDraft(id));
      equal(kickoff(task, id), kickoff(task));
    }
    const guide = task === 'game' || task === 'art';
    ok(!kickoff(task).includes('asset_pack_guide'));
    equal(kickoff(task, '', '', true).endsWith(styleRequest), guide);
  }
  match(kickoff('game', '', 'Cloud Landing'), /\nCloud Landing\n/);
  match(kickoff('art'), /preview_asset_pack and preview_hands/);
  const files = importPrompt(origin + '/path?secret=ignore', 'tide-2');
  ok(files.includes('--authorize --upload ' + origin + '/mcp') && !files.includes('secret'));
  match(files, /Ask before installing.*"tide-2"/);
  ok(!files.includes('BLOCKYARD_EDITOR_TOKEN') && !files.includes(styleRequest));
  ok(importPrompt(origin, '', true).endsWith(styleRequest));
  ok(!importPrompt('https://me:password@example.com', 'draft; echo').includes('password'));
  ok(!importPrompt(origin, 'draft; echo').includes('echo'));
  match(kickoff('playtest'), /Leave the files unchanged/);
}
