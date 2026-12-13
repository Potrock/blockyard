import { ArrowUpRight, Boxes, Check, ChevronRight, Folder, FolderOpen, Gamepad2, HardDrive, Radio } from 'lucide';
import { templateCover } from '../cover';
import { h } from '../ui/dom';
import { describe, postbirdIdea, slug, starter, templates, type Project, type Template } from './project';
import { icon, tool } from './source';
import './new-game.css';

interface Options {
  input?: NewGameInput;
  drafts: Project[];
  active?: Project;
  online: boolean;
  create(project: Project, prompt: string, play: boolean, preset?: 'postbird'): void;
  resume(project: Project): void;
  live(): void;
  connect(): void;
  importZip(): void;
}

const order: Template[] = ['isles', 'world', 'hunt', 'jumps', 'rover', 'sprint'];
type Choice = Template | 'postbird';
export interface NewGameInput {
  idea: string;
  chosen?: Choice;
}

export function starterIdea(input?: NewGameInput) {
  if (!input) return;
  const { idea, chosen } = input;
  const kind = chosen ?? (postbirdIdea(idea) ? 'postbird' : undefined);
  if (!kind) return idea.trim();
  const name = kind === 'postbird' ? 'Postbird Bay' : templates[kind].name;
  return `Start from the ${name} template ("${kind}").\n${idea}`.trim();
}

function unique(project: Project, drafts: Project[]) {
  const title = project.title;
  let n = 1;
  while (drafts.some((d) => d.id === project.id)) {
    const suffix = ' ' + ++n;
    project.title = title.slice(0, 42 - suffix.length).trimEnd() + suffix;
    project.id =
      slug(title)
        .slice(0, 32 - suffix.length)
        .replace(/-+$/, '') +
      '-' +
      n;
  }
  return project;
}

/** Do not write to the library or open a hosted game until the creator picks
 * an action. Thumbnail images replace the 3D viewport on this screen. */
export function newGame(options: Options) {
  let chosen = options.input?.chosen;
  let selected: Template = chosen && chosen !== 'postbird' ? chosen : 'jumps';
  const sidebar = h('aside.studio-sidebar.start-sidebar', {}, h('div.studio-panel-head', {}, icon(Folder, 15), h('h2', {}, 'Projects')));
  if (options.online) sidebar.append(tool(Radio, 'Live projects', options.live, 'Live projects'));
  sidebar.append(tool(FolderOpen, 'Open ZIP', options.importZip, 'Open ZIP'));
  const drafts = [...options.drafts].reverse();
  if (options.active) drafts.sort((a, b) => Number(b === options.active) - Number(a === options.active));
  sidebar.append(h('h3', {}, 'Local drafts'));
  if (!drafts.length) sidebar.append(h('p', {}, 'Projects you create on this device will appear here.'));
  for (const draft of drafts) {
    const label = draft.title || 'Untitled';
    sidebar.append(
      h<'button'>(
        'button.start-recent',
        { type: 'button', title: draft.id, onclick: () => options.resume(draft) },
        icon(HardDrive, 14),
        h('span', {}, label),
      ),
    );
  }
  const title = h('h1', {}, 'New game');
  const intro = options.online
    ? h(
        'p.start-live-link',
        {},
        'Using Codex or Claude Code? ',
        h<'button'>('button', { type: 'button', onclick: options.connect }, 'Connect MCP', icon(ArrowUpRight, 14)),
      )
    : null;
  const idea = h<'textarea'>('textarea.start-idea', {
    maxLength: 600,
    rows: 2,
    'aria-label': 'Describe a game',
    placeholder: 'Describe a game, like “A midnight race with 10 gates called Neon Run”…',
  });
  idea.value = options.input?.idea ?? '';
  const hint = h('p.start-hint', { role: 'status' });
  const badge = h('span.start-badge');
  const grid = h('div.start-grid', { 'aria-label': 'Starting templates' });
  const choices = new Map<Choice, HTMLButtonElement>();
  const selection = () => chosen ?? (postbirdIdea(idea.value) ? 'postbird' : undefined);
  const create = async (online: boolean) => {
    if (open.disabled) return;
    const description = idea.value.trim();
    const kind = selection();
    let base: Project;
    if (kind === 'postbird') {
      open.disabled = idea.disabled = true;
      if (play) play.disabled = true;
      for (const button of choices.values()) button.disabled = true;
      hint.textContent = 'Preparing the island and characters…';
      try {
        const { postbirdBay } = await import('./examples/postbird');
        if (!idea.isConnected) return;
        base = postbirdBay();
      } catch (e) {
        hint.classList.add('issue');
        hint.textContent = 'Could not load Postbird Bay. ' + (e as Error).message;
        return;
      } finally {
        open.disabled = idea.disabled = false;
        if (play) play.disabled = false;
        for (const button of choices.values()) button.disabled = false;
      }
    } else base = starter(selected);
    const project = description ? describe(base, description, kind === 'postbird' ? 'world' : kind) : base;
    if (!project) {
      hint.textContent = 'Try a theme, a number of goals, or “called” followed by your game title. For custom rules, connect an assistant.';
      hint.classList.add('issue');
      idea.focus();
      return;
    }
    options.create(unique(project, options.drafts), description, online, kind === 'postbird' && !description ? kind : undefined);
  };
  function update() {
    hint.classList.remove('issue');
    const pick = selection();
    const local =
      pick === 'postbird'
        ? describe({ ...starter('world'), testPreset: pick, title: 'Postbird Bay' }, idea.value, 'world')
        : describe(starter(selected), idea.value, pick);
    const kind = pick === 'postbird' ? pick : (local?.template ?? selected);
    for (const [key, button] of choices) button.setAttribute('aria-pressed', String(kind === key));
    if (kind === 'postbird') {
      badge.textContent = 'Story';
      hint.textContent = (local?.title ?? 'Postbird Bay') + ' · Deliver a letter and bring back a surprise.';
      return;
    }
    badge.textContent = templates[kind].name;
    hint.textContent = local ? local.title + ' · ' + templates[kind].goal : 'Local rules recognize templates, themes, outfits and counts.';
  }
  const story = h<'button'>(
    'button.start-template.start-story',
    {
      type: 'button',
      'aria-label': 'Postbird Bay',
      onclick: () => {
        chosen = 'postbird';
        update();
      },
    },
    h('img', { src: templateCover('postbird'), alt: '', decoding: 'async', draggable: false }),
    h('span.start-caption', {}, h('span', {}, 'Postbird Bay', h('small', {}, 'Story adventure · 2 characters · 3 stops')), icon(Check, 16)),
  );
  choices.set('postbird', story);
  grid.append(story);
  for (const kind of order) {
    const example = templates[kind];
    const tile = h<'button'>(
      'button.start-template',
      {
        type: 'button',
        title: example.goal,
        'aria-label': example.name,
        onclick: () => {
          selected = kind;
          chosen = kind;
          update();
        },
      },
      h('img', { src: templateCover(kind), alt: '', decoding: 'async', draggable: false }),
      h('span.start-caption', {}, h('span', {}, example.name), icon(Check, 15)),
    );
    choices.set(kind, tile);
    grid.append(tile);
  }
  idea.oninput = () => {
    update();
  };
  idea.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      create(false);
    }
  };
  const open = h<'button'>('button.start-open', { type: 'button', onclick: () => create(false) }, 'Open locally', icon(ChevronRight, 15));
  const play = options.online
    ? h<'button'>('button.start-play', { type: 'button', onclick: () => create(true) }, icon(Gamepad2, 16), 'Playtest online')
    : null;
  const note = h(
    'p.start-note',
    {},
    options.online
      ? 'Online playtests create a Live copy. Anyone with its link can play. You choose when to publish.'
      : 'Your project stays in this browser. You can download its source as a ZIP.',
  );
  const back = options.active ? tool(Folder, 'Back to project', () => options.resume(options.active!), 'Back to project') : null;
  const body = h(
    'main.studio-start',
    {},
    h(
      'section.start-inner',
      {},
      h('div.start-heading', {}, icon(Boxes, 23), title, back),
      intro,
      h('div.start-compose', {}, idea, h('div.start-tip', {}, badge, hint)),
      h('h2', {}, 'Choose a starting point'),
      grid,
      h('div.start-footer', {}, note, h('div.start-buttons', {}, open, play)),
    ),
  );
  update();
  return { sidebar, body, read: (): NewGameInput => ({ idea: idea.value, chosen }) };
}
