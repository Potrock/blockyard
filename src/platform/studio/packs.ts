import { Award, Box, Boxes, Check, Cloud, CodeXml, Copy, Download, FileInput, Folder, Hand, Image, Palette, Ruler, Search, Store, Upload, X } from 'lucide';
import { avatarLook, type Avatar } from '../avatar';
import type { Project } from './project';
import type { Reward } from './reward';
import type { HandProp } from './hand-props';
import { assetGuide, inspectAsset, templates } from '../api/asset-guide';
import { packModel, readAssetPack, withHandFit, type AssetPack } from '../api/asset-pack';
import { renderAsset } from '../api/asset-preview';
import { finishes, materials, colors, type Finish } from '../api/materials';
import { encodeGlb, readGlb } from '../api/pack-glb';
import { h } from '../ui/dom';
import { icon, tool } from './source';
import { drawModel } from './stage';
import { packPreview } from './pack-prefabs';
import type { ModelTarget } from './model/pack';
import { compilePack, packSource } from './model/portable';
import { modelSource } from './model/format';
import { animationNames } from './model/design';
import './packs.css';

const button = (text: string, click: () => void, shape?: Parameters<typeof icon>[0]) =>
  h<'button'>('button.studio-button', { type: 'button', onclick: click }, shape && icon(shape, 14), text);

const studioExport = (glb: string) => atob(glb.slice(0, 256)).includes('Blockyard Model Studio 1');

function download(name: string, data: string) {
  const url = URL.createObjectURL(
    new Blob([data], { type: name.endsWith('.json') ? 'application/json' : name.endsWith('.md') ? 'text/markdown' : 'text/javascript' }),
  );
  h<'a'>('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(s: string) {
  const key = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return (/^[a-z]/.test(key) ? key : 'model-' + key).slice(0, 32);
}

type View = 'iso' | 'front' | 'back';
type Mode = 'Preview' | 'JSON' | 'Creator guide';
type Summary = { id: string; name: string; packRevision: string; origin?: import('../market').PackOrigin };

/** All edits stay in the dialog until explicitly added to a project or saved to the private shelf. */
interface PackOptions {
  project: Project;
  avatar?: Avatar;
  server?: string;
  market?: string;
  example?: string;
  newModel?: boolean;
  draft?: () => { game: string; revision: string } | undefined;
}

export function openPacks(
  studio: HTMLElement,
  { project, avatar, server, market, example, newModel, draft }: PackOptions,
  apply: (packs: AssetPack[], active?: AssetPack, prefab?: string, reward?: Reward, hands?: HandProp[]) => void,
) {
  const packs = project.packs ?? [];
  const modal = h<'dialog'>('dialog.pack-window', { 'aria-label': 'Asset packs' });
  const sidebar = h('div.pack-sidebar');
  const main = h('div.pack-work');
  const body = h('div.pack-body');
  const message = h('div.pack-message', { role: 'status' });
  const tabs = h('div.pack-tabs');
  const input = h<'input'>('input', {
    type: 'file',
    multiple: true,
    accept: '.glb,.json',
    hidden: true,
    'aria-label': 'Import pack files',
  });
  let readSource: (() => AssetPack) | undefined;
  const life = new AbortController();
  // Only shipped art is addressable by URL. Never look up an arbitrary
  // private pack, model path or external source from a public link.
  const sample = example !== undefined && Object.hasOwn(templates, example)
    ? example as keyof typeof templates
    : undefined;
  let current = sample ? readAssetPack(templates[sample]) : packs[0] ?? readAssetPack(templates.harbor);
  let from = sample ?? (packs.length ? 'project' : 'harbor');
  let mode: Mode = 'Preview',
    view: View = 'iso',
    finish = current.finish;
  let dirty = false,
    pending = false;
  let release: (() => void) | undefined;
  let selected: string | undefined;
  let cloud: Summary[] | undefined;
  const showError = (e: unknown) => {
    message.textContent = (e as Error).message;
    message.classList.add('error');
  };
  const run = async (fn: () => Promise<void>) => {
    if (pending) return;
    pending = true;
    modal.setAttribute('aria-busy', 'true');
    message.classList.remove('error');
    try {
      await fn();
    } catch (e) {
      showError(e);
    } finally {
      pending = false;
      modal.removeAttribute('aria-busy');
    }
  };
  const remote = async <T>(tool: string, args = {}): Promise<T> => {
    if (!server) throw Error('Connect to a server to use your private library.');
    const res = await fetch(server + '/uploads/editor', {
      method: 'POST',
      credentials: 'include',
      signal: life.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, arguments: args }),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error ?? 'Sign in to access your private library.');
    return result;
  };
  function summary() {
    const n = current.assets.length + (current.models?.length ?? 0);
    message.classList.remove('error');
    message.textContent = `${n} ${n === 1 ? 'asset' : 'assets'} · ${current.id}`;
    if (current.prefabs?.length)
      message.textContent += ' · ' + current.prefabs.length + (current.prefabs.length === 1 ? ' prefab' : ' prefabs');
    const origin = from === 'cloud' && cloud?.find((p) => p.id === current.id)?.origin;
    if (origin) message.textContent += ` · ${origin.creator} v${origin.number}${origin.edited ? ' (edited)' : ''}`;
  }
  function discard() {
    return !dirty || confirm('Discard your unsaved pack edits?');
  }
  function load(pack: AssetPack, origin: string) {
    current = pack;
    selected = undefined;
    from = origin;
    dirty = origin === 'import';
    mode = 'Preview';
    view = 'iso';
    finish = current.finish;
    draw();
  }
  async function openMail() {
    const { default: airmail } = await import('./model/airmail.json');
    if (modal.open) load(compilePack(airmail), 'airmail');
  }
  async function edit() {
    const loading = h('p', { role: 'status' }, 'Opening JSON editor…');
    body.replaceChildren(loading);
    const { jsonEditor } = await import('./code-editor');
    if (!modal.open || !loading.isConnected) return;
    // Large binary strings should never enter the editor or its undo history.
    const doc = jsonEditor('Pack JSON', modelSource(packSource(current)), () => {
      dirty = true;
    });
    // Exports can be followed by more edits, including a rename or undo.
    // Keep @ references bound to the snapshot that populated this document.
    const initial = current;
    readSource = () => compilePack(doc.read(), () => initial);
    release = () => {
      doc.dispose();
      readSource = undefined;
    };
    body.replaceChildren(
      h(
        'div.pack-code',
        {},
        h('p', {}, 'Keep @ references to retain original GLBs.'),
        tool(Search, 'Find in pack', doc.find),
        tool(CodeXml, 'Format pack', () => {
          try {
            doc.format(modelSource);
            summary();
          } catch (e) {
            showError(e);
          }
        }),
        tool(Copy, 'Copy pack JSON', async () => {
          try {
            await navigator.clipboard.writeText(doc.value);
            message.textContent = 'Copied editable source.';
          } catch {
            doc.select();
          }
        }),
        button(
          'Export source',
          () => attempt(() => download(current.id + '.source.json', modelSource(packSource(current, true)))),
          Download,
        ),
      ),
      doc.dom,
    );
  }
  function sync() {
    if (!readSource) return;
    current = readSource();
    finish = current.finish;
  }
  function attempt(task: () => void) {
    try {
      sync();
      summary();
      task();
    } catch (e) {
      showError(e);
    }
  }
  function model(target: ModelTarget) {
    if (target === 'new' && !discard()) return;
    void run(async () => {
      const { editPackModel } = await import('./model/pack');
      if (!modal.open) return;
      const ids = [...packs, ...(cloud ?? [])].map((p) => p.id);
      editPackModel(
        modal,
        current,
        ids,
        target,
        (pack) => {
          load(pack, target === 'new' ? 'import' : from);
          dirty = true;
          message.textContent = 'Model ready. Add it to the project, upload privately or export the pack.';
        },
        from === 'project' && !dirty ? draft : undefined,
      );
    });
  }
  async function shop(listing?: string) {
    if (!server) throw Error('Connect to a server to use the marketplace.');
    const { openMarket } = await import('./market');
    if (!modal.open) return;
    openMarket(server, {
      listing,
      open: (pack) => {
        if (discard()) load(pack, 'cloud');
      },
      close: () => {
        if (modal.open) void run(refresh);
      },
    });
  }
  function drawSidebar() {
    const link = (name: string, selected: boolean, click: () => void, glyph = Box) =>
      h(
        'button.pack-link',
        {
          'aria-pressed': String(selected),
          onclick: () => {
            if (discard()) click();
          },
        },
        icon(glyph, 15),
        name,
      );
    sidebar.replaceChildren(
      button('New model pack', () => model('new'), Boxes),
      h('h3', {}, 'Project'),
      ...(packs.length
        ? packs.map((p) => link(p.name, from === 'project' && current.id === p.id, () => load(p, 'project'), Folder))
        : [h('p', {}, 'Add a pack to place its models in this scene.')]),
      h('h3', {}, 'Examples'),
      link(
        'Clover’s air mail',
        from === 'airmail',
        () => void run(openMail),
        Boxes,
      ),
      ...(['crossing', 'harbor', 'wild', 'pocket', 'parcel', 'starter'] as const).map((id) =>
        link(templates[id].name, from === id, () => load(readAssetPack(templates[id]), id), Boxes),
      ),
      h('h3', {}, 'Private library'),
      button('Marketplace', () => void run(() => shop()), Store),
      button(cloud ? 'Refresh library' : 'Browse library', () => void run(refresh), Cloud),
      ...(cloud ?? []).map((p) =>
        link(
          p.name,
          from === 'cloud' && current.id === p.id,
          () =>
            void run(async () => {
              const data = await remote<{ pack: AssetPack; packRevision: string }>('read_asset_pack', { id: p.id });
              p.packRevision = data.packRevision;
              load(readAssetPack(data.pack), 'cloud');
            }),
          Cloud,
        ),
      ),
    );
  }
  async function refresh() {
    cloud = (await remote<{ packs: Summary[] }>('list_asset_packs')).packs;
    drawSidebar();
    summary();
    if (!cloud.length) message.textContent = 'Your private library is empty.';
  }
  function guide() {
    const details = assetGuide();
    const prompt = `Design an original set of props for my Blockyard game. Ask what visual direction I want. Keep existing GLBs and their materials intact. Use asset_pack_guide for the format. In preview_asset_pack, set reference to the local ID to show the prop beside the player. Give me the pack JSON. If connected to my Blockyard MCP, upload it to my private library when I ask.\n\n${JSON.stringify(details, null, 2)}`;
    body.replaceChildren(
      h(
        'div.pack-guide',
        {},
        h('h2', {}, 'Bring your own style'),
        h(
          'p',
          {},
          'Import self-contained GLB files with embedded textures. Models keep their own scale, pivot and materials. Set an animation in the preview. Compare size shows a model beside your avatar in metres. Use Voxel copy for a separate design you can sculpt or fit as a Locker reward. The scene uses Y up and +Z forward.',
        ),
        h('h2', {}, 'Share a complete interaction'),
        h(
          'p',
          {},
          'Try Clover’s air mail for a two-player delivery quest or Tidekeeper crossing for a working gate. Choose Use prefab to review the characters and rules, then place a copy and apply. In Prefabs, Export pack includes just the assets a design uses.',
        ),
        h('h2', {}, 'Design with a local model'),
        h(
          'p',
          {},
          'Give your assistant the editable GLB example to create a model in code, or copy a brief for a voxel design and paste the result into JSON. With Blockyard MCP, your assistant can preview, upload and install a pack.',
        ),
        h(
          'div.studio-row.wrap',
          {},
          h('a.studio-button.primary', { href: '/Blockyard-Creator-Kit.zip', download: 'Blockyard-Creator-Kit.zip' },
            icon(Download, 14), 'Get creator kit'),
          button(
            'Copy brief',
            () =>
              void run(async () => {
                await navigator.clipboard.writeText(prompt);
                message.textContent = 'Brief and example copied.';
              }),
            Copy,
          ),
          button(
            'Get art guide',
            () =>
              void run(async () => {
                const doc = await import('../../../docs/ART.md?raw');
                download('Blockyard-Art.md', doc.default);
                message.textContent = 'Saved the style guide and example game.';
              }),
            Download,
          ),
          button(
            'Get GLB example',
            () =>
              void run(async () => {
                const example = await import('../../../scripts/orrery.mjs?raw');
                download('orrery.mjs', example.default);
                message.textContent = 'In a new folder run npm install three@0.186.0 then node orrery.mjs.';
              }),
            Download,
          ),
          button(
            'Get upload script',
            () =>
              void run(async () => {
                const cli = await import('../../../scripts/assets.mjs?raw');
                download('assets.mjs', cli.default);
                message.textContent = 'Run node assets.mjs --help in a terminal. Use --authorize to approve one private pack in your browser.';
              }),
            Download,
          ),
        ),
        h('h2', {}, 'Optional Blockyard style'),
        h('p', {}, details.style.replace('Optional Blockyard style. ', '')),
        h(
          'p',
          {},
          'For voxel recipes, each box is [x, y, z, width, height, depth, material]. Try 8 cells per metre and change the finish to see the paint colours update. Each model can use 96 boxes.',
        ),
        h(
          'div.pack-swatches',
          {},
          ...Object.entries(materials(finish)).map(([role, block]) =>
            h('span', {}, h('i', { style: { background: '#' + colors[block].toString(16).padStart(6, '0') } }), role),
          ),
        ),
      ),
    );
  }
  function preview() {
    release?.();
    release = undefined;
    const views = h('div.pack-switch');
    for (const choice of ['iso', 'front', 'back'] as const)
      views.append(
        h(
          'button',
          {
            'aria-pressed': String(view === choice),
            onclick: () => {
              view = choice;
              preview();
            },
          },
          choice === 'iso' ? '3D' : choice === 'front' ? 'Front' : 'Back',
        ),
      );
    const select = h<'select'>(
      'select.studio-input',
      { 'aria-label': 'Pack finish' },
      ...Object.keys(finishes).map((key) => h('option', { selected: finish === key }, key)),
    );
    select.onchange = () => {
      finish = select.value as Finish;
      current = { ...current, finish };
      dirty = true;
      preview();
    };
    const grid = h('div.pack-grid');
    const card = (name: string, text: string) => {
      const canvas = h<'canvas'>('canvas', { width: 432, height: 386, 'aria-label': name });
      const details = h('div.pack-details', {}, h('strong', {}, name), h('span', {}, text));
      grid.append(h('div.pack-card', {}, canvas, details));
      return { canvas, details };
    };
    const add = button('Add model', () => model('add'), Box);
    add.disabled = current.assets.length + (current.models?.length ?? 0) >= 16;
    body.replaceChildren(h('div.pack-title', {}, h('h2', {}, current.name), views, current.assets.length ? select : null, add), grid);
    if (current.prefabs?.length)
      release = packPreview(
        grid,
        current,
        view,
        selected,
        (id) => {
          selected = id;
        },
        (id) => attempt(() => install(id)),
        showError,
        example !== undefined ? 'Create game with prefab' : 'Use prefab',
      );
    if (from === 'airmail' || Object.hasOwn(templates, from)) {
      body.append(
        h('div.pack-drop', {}, icon(FileInput, 18), 'Drop your own GLBs or a JSON pack here. Original models keep their materials.'),
      );
    }
    for (const item of current.models ?? []) {
      const info = readGlb(item.glb);
      const { canvas, details } = card(item.name, 'GLB · ' + info.triangles.toLocaleString() + ' triangles' + (item.handFit ? ' · Hand fit' : ''));
      void drawModel(canvas, item, view).catch((e) => {
        details.append(h('p', {}, (e as Error).message));
      });
      // Only inspect the short generator prefix here. Validate the complete
      // embedded design against the actual binary when opening the editor.
      if (studioExport(item.glb)) {
        details.append(button('Edit model', () => model({ edit: item.id }), Box));
        details.append(fitButton(current.id + '/' + item.id));
      } else if (!add.disabled && info.triangles) {
        details.append(
          button(
            'Voxel copy',
            () =>
              void run(async () => {
                const { openVoxelCopy } = await import('./model/copy-dialog');
                if (modal.open) openVoxelCopy(modal, current, item, (design) => model({ design }));
              }),
            Copy,
          ),
        );
      }
      if (info.triangles) details.append(compare(item.id),tryHand(current.id + '/' + item.id));
      if (info.animations.length) {
        const clips = h<'select'>(
          'select.studio-input',
          { 'aria-label': item.name + ' animation' },
          h('option', { value: '' }, 'No animation'),
          ...info.animations.map((a) => h('option', { selected: a === item.animation }, a)),
        );
        clips.onchange = () => {
          current = {
            ...current,
            models: current.models?.map((m) => (m.id === item.id ? { ...m, animation: clips.value || undefined } : m)),
          };
          dirty = true;
          const updated = current.models!.find((m) => m.id === item.id)!;
          void drawModel(canvas, updated, view).catch(showError);
        };
        details.append(clips);
      }
    }
    for (const item of current.assets) {
      const info = inspectAsset(item, finish);
      const dimensions = info.metres.map((n) => +n.toFixed(2)).join(' × ');
      const { canvas, details } = card(item.name, dimensions + ' m · ' + info.boxes + ' boxes' + (item.handFit ? ' · Hand fit' : ''));
      const ctx = canvas.getContext('2d')!;
      const image = ctx.createImageData(canvas.width, canvas.height);
      image.data.set(renderAsset(packModel(item, finish), canvas.width, canvas.height, view));
      ctx.putImageData(image, 0, 0);
      if (info.warnings.length) details.append(h('p', {}, info.warnings.join(' ')));
      if (!add.disabled) details.append(button('Animate a copy', () => model({ copy: item.id }), Copy));
      const key = current.id + '/' + item.id + ' ' + finish;
      details.append(compare(item.id),fitButton(key), tryHand(key));
    }
  }
  function draw() {
    summary();
    drawSidebar();
    tabs.replaceChildren(
      ...(['Preview', 'JSON', 'Creator guide'] as const).map((tab, i) =>
        h(
          'button',
          {
            'aria-pressed': String(mode === tab),
            onclick: () => {
              if (tab !== mode)
                attempt(() => {
                  mode = tab;
                  draw();
                });
            },
          },
          icon([Image, CodeXml, Palette][i], 15),
          tab,
        ),
      ),
    );
    if (mode === 'Preview') preview();
    else {
      release?.();
      release = undefined;
      if (mode === 'JSON') void edit().catch(showError);
      else guide();
    }
    const own = packs.some((p) => p.id === current.id);
    submit.textContent = example !== undefined ? 'Create local game' : own ? 'Update project' : 'Add to project';
    remove.hidden = !own || from !== 'project';
  }
  async function read(files: File[]) {
    if (!files.length || !discard()) return;
    const manifests = files.filter((f) => /\.json$/i.test(f.name));
    if (manifests.length > 1 || files.some((f) => !/\.(glb|json)$/i.test(f.name))) throw Error('Choose one JSON pack and/or GLB files.');
    if (files.reduce((sum, f) => sum + f.size, 0) > 14 * 1024 * 1024) throw Error('Select files up to 14 MiB combined.');
    const name = files[0].name.replace(/\.glb$/i, '').slice(0, 48);
    const data = manifests[0] ? JSON.parse(await manifests[0].text()) : { id: slug(name), name };
    if (Array.isArray(data?.parts)) {
      if (files.length !== 1) throw Error('Import a Model Studio design on its own.');
      const { packFromSource } = await import('./model/pack');
      load(
        packFromSource(
          data,
          [...packs, ...(cloud ?? [])].map((p) => p.id),
        ),
        'import',
      );
      return;
    }
    for (const f of files.filter((file) => file !== manifests[0])) {
      const label = f.name.slice(0, -4).slice(0, 48);
      const glb = encodeGlb(new Uint8Array(await f.arrayBuffer()));
      const design = studioExport(glb) ? (await import('./model/glb')).editableDesign(glb) : undefined;
      const animation = design && animationNames(design)[0];
      (data.models ??= []).push({
        id: design?.id ?? slug(label),
        name: design?.name ?? label,
        glb,
        ...(animation ? { animation } : {}),
      });
    }
    load(compilePack(data), 'import');
  }
  input.onchange = () => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    void run(() => read(files));
  };
  const close = () => {
    if (discard()) modal.close();
  };
  const remove = button('Remove pack', () => {
    try {
      if (!confirm('Remove this pack from the project?')) return;
      apply(packs.filter((p) => p.id !== current.id));
      modal.close();
    } catch (e) {
      showError(e);
    }
  });
  function installation() {
    const old = packs.find((p) => p.id === current.id);
    const same = old === current || (old && JSON.stringify(old) === JSON.stringify(current));
    const list = same ? packs : old ? packs.map((p) => (p === old ? current : p)) : [...packs, current];
    const accept = () =>
      !old || same || confirm('Update this pack and its placements in this project? Local prefab definitions keep their edits.');
    const label = example !== undefined ? 'Create local game' : same ? 'Apply' : old ? 'Update pack & apply' : 'Install pack & apply';
    return { list, same, accept, label };
  }
  function compare(id:string) {
    return button('Compare size', () => void run(async () => {
      const { compareSize } = await import('./model/size-dialog');
      if (modal.open) compareSize(modal,current,id,avatarLook(avatar,project.uniform),view);
    }),Ruler);
  }
  function tryHand(asset: string) {
    return button('Try in hand', () => void run(() => openHand(asset)), Hand);
  }
  async function openHand(asset: string) {
    const { fitHands } = await import('./hand-fit');
    if (!modal.open) return;
    const { list, label, accept } = installation();
    fitHands(
      studio,
      { ...project, packs: list },
      avatar,
      (chosen, hands) => {
        if (!accept()) return false;
        apply(chosen, current, undefined, undefined, hands);
        modal.close();
      },
      false,
      {
        asset, label,
        remember: (fit) => {
          const id = asset.split('/')[1].split(' ')[0];
          current = withHandFit(current, id, fit);
          dirty = true;
          draw();
          message.textContent = (fit ? 'Hand fit saved.' : 'Hand fit cleared.') + ' Export, upload or add the pack to your project to keep it.';
        },
      },
    );
  }
  function fitButton(asset: string) {
    return button(
      'Fit reward',
      () =>
        void run(async () => {
          const { fitReward, defaultSize } = await import('./reward-fit');
          if (!modal.open) return;
          const { list, label, accept } = installation();
          const previous = project.reward;
          const reward: Reward =
            typeof previous === 'object' && previous.asset === asset
              ? previous
              : { slot: 'back', asset, turn: 0, offset: [0, 0, 0], size: defaultSize('back') };
          fitReward(
            studio,
            { ...project, packs: list, reward },
            avatar,
            (value) => {
              if (!accept()) return false;
              apply(list, current, undefined, value);
              modal.close();
            },
            label,
          );
        }),
      Award,
    );
  }
  function install(prefab?: string) {
    const { list, same, accept } = installation();
    if (!accept()) return;
    if (!same || prefab) apply(list, current, prefab);
    modal.close();
  }
  const submit = button('Add to project', () => attempt(() => install()), Check);
  submit.classList.add('primary');
  const save = button(
    'Upload privately',
    () =>
      attempt(
        () =>
          void run(async () => {
            const old = cloud?.find((p) => p.id === current.id);
            if (old && !confirm('Replace the private copy of ' + old.name + '? Installed copies stay unchanged.')) return;
            await remote('upload_asset_pack', { pack: current, packRevision: old?.packRevision });
            dirty = false;
            await refresh();
            message.textContent = 'Saved to your private library.';
          }),
      ),
    Upload,
  );
  const actions = h(
    'div.pack-actions',
    {},
    message,
    remove,
    button('Export', () => attempt(() => download(current.id + '.json', JSON.stringify(current, null, 2))), Download),
    save,
    submit,
  );
  main.append(tabs, body, actions);
  modal.append(
    h(
      'div.pack-heading',
      {},
      icon(Boxes, 19),
      h('h2', {}, 'Asset packs'),
      button('Import GLB or JSON', () => input.click(), FileInput),
      tool(X, 'Close asset packs', close),
    ),
    h('div.pack-split', {}, sidebar, main),
    input,
  );
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.addEventListener('cancel', (e) => {
    if (!discard()) e.preventDefault();
  });
  modal.addEventListener(
    'close',
    () => {
      release?.();
      life.abort();
      modal.remove();
    },
    { once: true },
  );
  modal.ondragover = (e) => e.preventDefault();
  modal.ondrop = (e) => {
    e.preventDefault();
    void run(() => read(Array.from(e.dataTransfer?.files ?? [])));
  };
  studio.append(modal);
  draw();
  modal.showModal();
  if (newModel) model('new');
  if (market !== undefined) void run(() => shop(market || undefined));
  if (example === 'airmail') void run(openMail);
  else if (example !== undefined && !sample) message.textContent = 'Unknown example. Choose a pack from Examples.';
  if (sample === 'pocket' || sample === 'parcel') void run(() => openHand(current.id + '/' + current.assets[0].id + ' ' + finish));
  return modal;
}
