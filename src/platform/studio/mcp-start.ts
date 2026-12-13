/** Only known task names and a validated origin belong in a shell command.
 * Ideas, projects and any text from a server stay out of the command. */
export const tasks = ['game', 'art', 'world', 'code', 'playtest'] as const;
export type Task = (typeof tasks)[number];
export type Assistant = 'Codex' | 'Claude Code';

export function setupTask(value: string | null): Task {
  return tasks.find((task) => task === value) ?? 'game';
}

function serverOrigin(server: string) {
  let origin: string;
  try {
    const url = new URL(server);
    if (url.username || url.password || !/^https?:$/.test(url.protocol)) return;
    origin = url.origin;
  } catch {
    return;
  }
  if (!/^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(origin)) return;
  return origin;
}

export function setupCommand(server: string, assistant: Assistant, tools: Task = 'game') {
  const origin = serverOrigin(server);
  if (!origin) return;
  const focus = setupTask(tools);
  const endpoint = focus === 'game' ? origin + '/mcp' : `"${origin}/mcp?focus=${focus}"`;
  return assistant === 'Codex'
    ? `codex mcp add blockyard --url ${endpoint}`
    : `claude mcp add --transport http --scope user blockyard ${endpoint}`;
}

export const validDraft = (id: string) => /^[a-z][a-z0-9-]{1,31}$/.test(id);
export const styleRequest = '\nConsult asset_pack_guide and use its optional style guidance.';

export function importPrompt(server: string, draft = '', guide = false) {
  const origin = serverOrigin(server);
  const target = origin ? origin + '/mcp' : 'the MCP URL from Studio';
  const finish = validDraft(draft)
    ? `Ask before installing the pack in my draft "${draft}".`
    : 'Leave my games unchanged.';
  return 'Use my local GLB files in a new private Blockyard pack. Keep their original art and materials. ' +
    'Get the creatorKit from asset_pack_guide. Check assets.mjs against uploadHelper.sha256 and review it. ' +
    'Run it locally with --authorize --upload ' + target +
    ' and show me the browser approval link. Keep file bytes and credentials out of chat. ' +
    'Use preview_asset_pack with reference to show the scale beside my avatar. ' + finish + (guide ? styleRequest : '');
}

export function kickoff(task: Task, id = '', idea = '', guide = false) {
  const game = validDraft(id) ? id : '';
  const start = game ? `Use Blockyard to open my draft "${game}". Read the current revision first.` : 'Use Blockyard.';
  const done = 'Test it and give me the play and Studio links. Leave publishing to me.';
  const style = guide ? styleRequest : '';
  if (task === 'art') {
    const target = game ? 'for this draft' : 'in a new asset pack';
    return `${start} Design a glowing harbor lantern ${target}. Use preview_asset_pack and preview_hands on the unsaved pack. Compare it with the avatar using reference, then show it in both hands. Ask before saving or installing.${style}`;
  }
  if (task === 'playtest') {
    const pick = game ? '' : ' List my drafts and ask me which one to check.';
    return `${start}${pick} Run a two-player playtest and inspect the world. Report what works, any problems and the steps to reproduce them. Leave the files unchanged.`;
  }
  if (task === 'code') {
    const change = 'Add a streak bonus for collecting two items within five seconds.';
    return game
      ? `${start} Find the scoring rules and explain them. ${change} Show me the diff. ${done}`
      : `${start} Create a new treasure hunt called Lantern Dash with eight lanterns. ${change} ${done}`;
  }
  if (task === 'world') {
    const layout = game ? 'Find a suitable spot clear of spawn.' : 'Create a new open world.';
    return `${start} ${layout} Build a coastal village with a market stall, a ferry dock and a guide who gives directions. ${done}`;
  }
  if (game) return `${start} Add a hidden route and a shared reward. ${done}${style}`;
  const goal = idea.trim() || 'Make Lantern Dash, a timed scavenger hunt with a combo bonus for fast pickups.';
  return `${start} Check my games and create a multiplayer draft with an available game ID.\n${goal}\n${done}${style}`;
}
