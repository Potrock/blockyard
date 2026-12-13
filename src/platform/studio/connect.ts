import { Box, Braces, CircleCheck, Copy, Download, Gamepad2, Map as MapIcon, Play, Plug, RefreshCw, RotateCcw, Terminal } from 'lucide';
import { PREVIEW_ID } from '../package/link';
import { h } from '../ui/dom';
import { icon, tool } from './source';
import { importPrompt, kickoff, setupCommand, setupTask, styleRequest, tasks, validDraft, type Assistant, type Task } from './mcp-start';
import './connect.css';

type Draft = { game: string; previewId: string; play: string | null; ready: boolean };
export interface StartingPoint {
  idea?: string;
  draft?: string;
}
interface Options extends StartingPoint {
  server: string;
  refresh(): void;
  explorer(): void;
  copy(text: string): Promise<boolean>;
  open(game: string, preview: string): void;
  signIn?: () => void;
}
const labels = {
  game: ['Game', Gamepad2],
  art: ['Art', Box],
  world: ['World', MapIcon],
  code: ['Code', Braces],
  playtest: ['Test', CircleCheck],
} as const;
const names = { game: 'All tools', art: 'Art and models', world: 'World building', code: 'Code', playtest: 'Playtesting' };
const hint = (value: string) => h('p.studio-hint', {}, value);
const action = (text: string, click: () => void, cls = '') =>
  h<'button'>('button.studio-button' + cls, { type: 'button', onclick: click }, text);

/** Prompts stay in memory, scoped to this visit, task and preview id. No
 * URL parameters, source files or saved account data become prompt text. */
export function connectionSetup(options: Options) {
  let assistant: Assistant = 'Codex';
  const requested = new URL(location.href).searchParams.get('focus');
  let task: Task = options.idea ? 'game' : setupTask(requested);
  let useFiles = false;
  let preferred = options.draft;
  let projects: Draft[] = [];
  const edits = new Map<string, string>();
  const guided = new Set<string>();
  const status = h('span.connect-grants', { role: 'status' }, 'Checking access…');
  const update = tool(RefreshCw, 'Check connection', options.refresh, 'Refresh');
  const login = action('Sign in', () => options.signIn?.());
  login.hidden = true;
  const tabs = (['Codex', 'Claude Code'] as const).map((name) =>
    action(name, () => {
      assistant = name;
      showCommand();
    }),
  );
  const command = h('code', { 'aria-label': 'Setup command' });
  const instructions = hint('');
  const tools = h<'select'>(
    'select.studio-input',
    { 'aria-label': 'MCP tool set' },
    ...tasks.map((t) => h('option', { value: t === 'game' ? '' : t }, names[t])),
  );
  tools.value = task === 'game' ? '' : task;
  const narrow = hint('Fewer tools, same account permissions.');
  const project = h<'select'>('select.studio-input', { 'aria-label': 'Prompt project' });
  const editor = h<'textarea'>('textarea.connect-prompt', { 'aria-label': 'First prompt', rows: 4, spellcheck: true });
  const guide = h<'input'>('input', { type: 'checkbox' });
  const style = h('label.connect-guide', {}, guide, 'Use Blockyard art guide');
  const sourceButtons = ['Design a prop', 'Use my GLB'].map((label, i) =>
    action(label, () => {
      useFiles = i === 1;
      showPrompt();
    }),
  );
  const sources = h('div.studio-modes.connect-sources', { role: 'group', 'aria-label': 'Art source' }, ...sourceButtons);
  const promptHint = hint('');
  const tryProp = (id: 'pocket' | 'parcel', label: string) =>
    h('a', { href: '/?studio=example&pack=' + id, target: '_blank', rel: 'noopener' }, label);
  const reset = tool(RotateCcw, 'Restore suggested prompt', () => {
    edits.delete(key());
    showPrompt();
  });
  const open = action('Open draft', () => {
    const draft = current();
    if (draft) options.open(draft.game, draft.previewId);
  });
  const play = h<'a'>('a.studio-button', { target: '_blank', rel: 'noopener noreferrer' }, icon(Play, 12), 'Play');
  const starters = tasks.map((t) => {
    const [name, shape] = labels[t];
    const b = tool(
      shape,
      name,
      () => {
        task = t;
        if (tools.value) tools.value = t === 'game' ? '' : t;
        showCommand();
        showPrompt();
      },
      name,
    );
    b.classList.add('connect-starter');
    return b;
  });
  function copier(name: string, get: () => string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      b.replaceChildren(icon(Copy, 14), name);
    };
    const b = action(name, async () => {
      const text = get();
      if (!text) return;
      if ((await options.copy(text)) && get() === text) {
        b.replaceChildren(icon(CircleCheck, 14), 'Copied');
        clearTimeout(timer);
        timer = setTimeout(reset, 1400);
      }
    });
    b.setAttribute('aria-label', name);
    b.prepend(icon(Copy, 14));
    return Object.assign(b, { reset });
  }
  const copyCommand = copier('Copy command', () => command.textContent ?? '');
  const copyPrompt = copier('Copy prompt', () => editor.value.trim());
  copyPrompt.classList.add('primary');
  function showCommand() {
    const value = setupCommand(options.server, assistant, setupTask(tools.value));
    if (command.textContent !== value) copyCommand.reset();
    copyCommand.disabled = !value;
    command.textContent = value ?? 'Choose a valid game server to connect.';
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === Number(assistant === 'Claude Code'))));
    narrow.hidden = !tools.value;
    instructions.textContent =
      assistant === 'Codex'
        ? 'Sign in to Codex with ChatGPT. Run this in a terminal and approve access in your browser.'
        : 'Run the command in a terminal. Open /mcp in Claude Code and authenticate Blockyard.';
  }
  const current = () => projects.find((d) => d.previewId === project.value);
  const importing = () => task === 'art' && useFiles;
  const key = () => (importing() ? 'files' : task) + '/' + project.value;
  const suggested = () => importing()
    ? importPrompt(options.server, current()?.game, guide.checked)
    : kickoff(task, current()?.game, project.value ? '' : options.idea, guide.checked);
  function changed() {
    copyPrompt.reset();
    preferred = undefined;
    if (editor.value === suggested()) edits.delete(key());
    else edits.set(key(), editor.value);
    reset.disabled = !edits.has(key());
    copyPrompt.disabled = !editor.value.trim();
  }
  function showPrompt() {
    const draft = current();
    starters.forEach((b, i) => b.setAttribute('aria-pressed', String(tasks[i] === task)));
    style.hidden = task !== 'game' && task !== 'art';
    sources.hidden = task !== 'art';
    sourceButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(useFiles === (i === 1))));
    promptHint.textContent = importing()
      ? 'Run your assistant in the folder with your models. Approve the named pack in a browser on that computer.'
      : task === 'art' ? 'Paste into a new chat. Try ' : 'Paste into a new chat. Refresh to see new drafts.';
    if (task === 'art' && !importing())
      promptHint.append(tryProp('pocket', 'a lantern'), ' or ', tryProp('parcel', 'a two-handed parcel'), ' in Studio.');
    guide.checked = guided.has(key());
    project.options[0].text = importing() ? 'New private pack' : task === 'art' ? 'Unsaved pack' : task === 'playtest' ? 'Choose in chat' : 'New draft';
    const value = edits.get(key()) ?? suggested();
    if (editor.value !== value) {
      copyPrompt.reset();
      editor.value = value;
    }
    reset.disabled = !edits.has(key());
    copyPrompt.disabled = !value.trim();
    open.hidden = !draft;
    play.hidden = true;
    play.removeAttribute('href');
    if (draft?.ready && draft.play && URL.canParse(draft.play)) {
      const url = new URL(draft.play);
      if (url.origin === location.origin && url.searchParams.get('game') === draft.previewId) {
        play.href = url.href;
        play.hidden = false;
      }
    }
  }
  tools.onchange = () => {
    if (tools.value) task = setupTask(tools.value);
    showCommand();
    showPrompt();
  };
  project.onchange = () => {
    preferred = undefined;
    showPrompt();
  };
  editor.oninput = changed;
  guide.onchange = () => {
    const id = key();
    if (guide.checked) guided.add(id);
    else guided.delete(id);
    if (edits.has(id)) {
      if (guide.checked && !editor.value.includes(styleRequest)) editor.value += styleRequest;
      if (!guide.checked) editor.value = editor.value.replace(styleRequest, '');
      changed();
    }
    showPrompt();
  };
  function list(available: Draft[]) {
    const desired = preferred ?? project.value;
    projects = available.filter((d) => validDraft(d.game) && PREVIEW_ID.test(d.previewId));
    project.replaceChildren(h('option', { value: '' }, 'New draft'), ...projects.map((d) => h('option', { value: d.previewId }, d.game)));
    if (projects.some((d) => d.previewId === desired)) project.value = desired;
    project.disabled = !projects.length;
    showPrompt();
  }
  function grants(count: number | null) {
    login.hidden = count !== null || !options.signIn;
    status.textContent =
      count === null ? 'Signed out' : count === 0 ? 'No apps linked' : count === 1 ? '1 app linked' : count + ' apps linked';
    status.title = 'Authorized apps for this account. Manual tokens are separate.';
    status.classList.toggle('active', !!count);
  }
  function offline() {
    status.classList.remove('active');
    status.textContent = 'Offline';
    status.title = 'Refresh to check access again.';
  }
  const root = h(
    'div.live-setup-scroll',
    {},
    h(
      'div.live-setup',
      {},
      h('div.connect-top', {}, h('span.live-kicker', {}, icon(Plug, 15), 'MCP SETUP'), status, update, login),
      h('h2', {}, 'Build with your assistant'),
      hint('Use your own AI plan. Blockyard hosts your preview.'),
      h('div.connect-row', {}, h('div.studio-modes', { role: 'group', 'aria-label': 'Coding assistant' }, ...tabs), tools),
      h('div.connect-terminal', {}, icon(Terminal, 15), command, copyCommand),
      instructions,
      narrow,
      h('div.connect-target', {}, h('h3', {}, 'First prompt'), project),
      h('div.connect-starters', { role: 'group', 'aria-label': 'Prompt examples' }, ...starters),
      sources,
      h('div.connect-compose', {}, editor, h('div.connect-footer', {}, style, reset, copyPrompt)),
      promptHint,
      h(
        'div.connect-links',
        {},
        h('a', { href: '/Blockyard-Creator-Kit.zip', download: 'Blockyard-Creator-Kit.zip' }, icon(Download, 14), 'Creator kit'),
        action('Show explorer', options.explorer),
        open,
        play,
      ),
    ),
  );
  list([]);
  showCommand();
  return { root, grants, offline, list, selected: () => current()?.previewId };
}
