import {
  castLook,
  componentChoices,
  assetModel,
  families,
  components,
  cuts,
  finishes,
  readScene,
  sceneLimit,
  type SceneObject,
  type ComponentName,
} from '../api/scene';
import type { Avatar } from '../avatar';
import { h } from '../ui/dom';
import { readLogic } from '../api/logic';
import { characterView } from '../ui/characterview';
import { islandPlan } from './isles';
import { landscapeHeight } from '../art/landscape';
import { landscapeGround, type Ground } from '../art/landscape/plan';
import { inside } from '../art/landscape/settings';
import { updateProps, updateReward, type Project } from './project';
import { drawModel, type Stage } from './stage';
import { findModel, readAssetPacks, type AssetPack } from '../api/asset-pack';
import { renderAsset } from '../api/asset-preview';
import { editPrefabs, linkedGroup, validateLinks, type PrefabEdit, type SceneContent, type RootChanges } from './prefabs';
import { placement } from './prefab/placement';
import type { PrefabGroup, Placement } from '../api/prefab';

type SceneState = SceneContent & { selection?: string };
type Point = Pick<Placement, 'x' | 'y' | 'z'>;

const action = (text: string, onclick: () => void, disabled = false) =>
  h('button.studio-button', { type: 'button', onclick, disabled }, text);
const row = (...items: HTMLElement[]) => h('div.studio-row.wrap', {}, ...items);
const choice = (label: string, items: string[], current: string, onchange: (val: string) => void) => {
  const input = h<'select'>(
    'select.studio-input',
    { 'aria-label': label },
    ...items.map((i) => h('option', { value: i, selected: current === i }, i)),
  );
  input.onchange = () => onchange(input.value);
  return input;
};
const input = (label: string, value: number, change: (n: number) => void, step = 0.25) => {
  const field = h<'input'>('input.studio-input', { type: 'number', step, value, 'aria-label': label });
  field.onchange = () => {
    const n = field.valueAsNumber;
    field.valueAsNumber = value;
    if (Number.isFinite(n)) change(n);
  };
  return h('label.studio-field', {}, h('span', {}, label), field);
};

// Reuse a small number of painted swatches while typing in the search box.
// Portraits use the same rig and single WebGL context as the wardrobe.
const swatches = new Map<string, HTMLCanvasElement>();
function swatch(key: string) {
  const old = swatches.get(key);
  if (old) return old;
  if (swatches.size >= 72) swatches.delete(swatches.keys().next().value!);
  const tile = thumbnail(key);
  swatches.set(key, tile);
  return tile;
}
export function thumbnail(key: string, packs: AssetPack[] = []) {
  const canvas = h<'canvas'>('canvas', { width: 144, height: 100 });
  const actor = castLook(key);
  if (actor && characterView().draw(canvas, actor, [], { focus: 'face', yaw: 0.38, time: 0.38 })) return canvas;
  const model = findModel(packs, key);
  if (model) {
    void drawModel(canvas, model).catch(() => { canvas.title = 'Model preview unavailable'; });
    return canvas;
  }
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  pixels.data.set(renderAsset(assetModel(key, packs), canvas.width, canvas.height));
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export type PrefabStart = { packs: AssetPack[]; pack: string; prefab: string };

export class SceneEditor {
  readonly prefabs: (initial?: PrefabStart) => Promise<void>;
  readonly character: (object?: SceneObject) => Promise<void>;
  readonly terrain?: () => Promise<void>;
  private ground?: Ground;
  readonly logic: (script?: boolean) => Promise<void>;
  readonly packs: (market?: string, newModel?: boolean) => Promise<void>;
  private harbor?: { x: number; y: number; z: number };
  private history: SceneState[] = [];
  private future: SceneState[] = [];
  private counts: () => void;
  private selected?: string;
  private dragging?: { x: number; z: number; y: number; before: SceneState; group?: PrefabGroup };
  private inspector = h('div.studio-section');
  private notice = h('div.live-note');
  private cut = 'Classic';
  private finish = 'Orchard';
  private step = 0.25;
  private list = h('div.scene-tiles');
  private custom = h('div.scene-packs');
  private search = h<'input'>('input.studio-input', { type: 'search', placeholder: 'Search objects', 'aria-label': 'Search objects' });
  constructor(
    private p: Project,
    tools: HTMLElement,
    private stage: () => Stage,
    private commit: (rebuild: boolean) => void,
    private focus: (o?: Pick<SceneObject, 'x' | 'y' | 'z'>, range?: number) => void,
    server?: string,
    avatar?: Avatar,
    private revision?: () => string | undefined,
    mapEditable = true,
    lean = false,
    private ask?: (message: string, object: string, instance?: string) => void,
  ) {
    this.finish = this.p.packs?.find((pack) => pack.assets.length)?.finish ?? 'Orchard';
    this.search.oninput = () => this.browse();
    const finish = choice('Finish', Object.keys(finishes), this.finish, (v) => {
      this.finish = v;
      this.browse();
    });
    const places: HTMLElement[] = [];
    if (p.template === 'world' && p.landscape) {
      const refresh = () => {
        const l=p.landscape!;
        this.ground=landscapeGround(l);
        this.harbor={x:l.spawn.x,y:landscapeHeight(this.ground,l.spawn.x,l.spawn.z),z:l.spawn.z};
      };
      refresh();
      if (mapEditable) {
        const sculpt=action('Sculpt terrain',()=>void this.terrain?.());
        this.terrain = async () => {
          const {openTerrain}=await import('./land/editor');
          const studio=tools.closest<HTMLElement>('.studio');
          if(!studio||!sculpt.isConnected)return;
          openTerrain(studio,p,lean,(next)=>{
            if(!sculpt.isConnected)throw Error('Reopen the editor to change the latest map.');
            p.theme=next.theme;
            p.landscape=next.landscape;
            p.scene=next.scene;
            p.prefabs=next.prefabs;
            refresh();
            this.history=[];
            this.future=[];
            this.commit(true);
            this.draw();
          },this.revision);
        };
        places.push(row(sculpt,action('Frame spawn',()=>this.focus(this.harbor,14))));
      }else places.push(h('p.studio-hint',{},'This world uses custom terrain in shared.ts. Edit its source to change the map.'));
    }
    if (p.template === 'isles') {
      const route = islandPlan(p).islands;
      const names = route.map((i) => i.index + ' · ' + i.name);
      const choose = (name: string) => {
        const island = route[names.indexOf(name)];
        this.harbor = { x: island.x + 0.5, y: 65, z: island.z + (island.index ? 6 : 17) };
        this.focus({ ...this.harbor, y: 67.5, z: island.z + (island.index ? 1 : 11) }, 24);
      };
      const location = choice('Place objects near', names, names[0], choose);
      places.push(h('label.studio-field', {}, h('span', {}, 'Place objects near'), location),
        action('Frame island', () => choose(location.value)));
      choose(names[0]);
    }
    this.packs = async (market, newModel) => {
      const { openPacks } = await import('./packs');
      const studio = tools.closest<HTMLElement>('.studio');
      if (!studio) return;
      openPacks(studio, {
        project:this.p, avatar, server, market, newModel,
        draft: () => {
          const revision = this.revision?.();
          return revision ? { game:this.p.id, revision } : undefined;
        },
      }, (list, active, prefab, reward, hands) => {
        if (!library.isConnected) throw Error('Reopen the editor to edit the latest scene.');
        const next = list===this.p.packs ? list : readAssetPacks(list);
        readScene(this.p.scene, next);
        if(prefab && active){
          void this.prefabs({packs:next,pack:active.id,prefab});
          return;
        }
        if (reward && next === this.p.packs) {
          updateReward(this.p, reward);
          this.commit(false);
          return;
        }
        updateProps(this.p, next, hands ?? this.p.hands, reward ? {...this.p, reward} : this.p);
        if (active) {
          if (active.assets.length) this.finish = active.finish;
          finish.value = this.finish;
          this.search.value = '';
        }
        // Old undo entries may refer to a pack that has just been removed.
        this.history = [];
        this.future = [];
        this.commit(true);
        this.draw();
        this.browse();
      });
    };
    const library = action('Prefabs', () => void this.prefabs());
    this.character = async (object) => {
      const {openCharacter}=await import('./actors/editor');
      const studio=tools.closest<HTMLElement>('.studio');
      if(!studio||!library.isConnected)return;
      let draft=this.p;
      if(!object){
        if(this.p.scene.length>=sceneLimit){
          this.notice.textContent='Remove an object to make room for a new character.';
          return;
        }
        const anchor=this.harbor??{x:.5,y:70,z:.5};
        let i=1;
        while(this.p.scene.some(o=>o.id==='guide-'+i))i++;
        const person:SceneObject={id:'guide-'+i,asset:'Guide Classic Orchard',x:0,y:0,z:0,yaw:0,scale:1,components:[{type:'Greet',value:4}]};
        const at=placement({x:anchor.x+1,y:anchor.y,z:anchor.z-2},[person],this.p.scene,this.stage());
        object={...person,...at};
        draft={...this.p,scene:[...this.p.scene,object]};
      }
      openCharacter(studio,draft,object.id,{lean,avatar,creating:draft!==this.p,revision:this.revision},(next,logic)=>{
        if(!library.isConnected)throw Error('Reopen the editor to edit the latest scene.');
        const scene=draft.scene.map(o=>o.id===next.id?next:o);
        if(!this.apply(scene,next.id,true,{...draft,logic}))throw Error(this.notice.textContent!);
        this.focus(next,4);
      });
    };
    this.prefabs = async (initial) => {
      const { openPrefabs } = await import('./prefab/editor');
      const studio = tools.closest<HTMLElement>('.studio');
      if (!studio || !library.isConnected) return;
      const anchor = this.harbor ?? { x: .5, y: 70, z: .5 };
      const origin = { x: anchor.x + 3.5, z: anchor.z - 2, y: anchor.y };
      origin.y = this.follow(anchor, origin.x, origin.z);
      openPrefabs(studio, this.p, this.selected, origin, { obstacles: [...this.stage().obstacles, {...anchor,radius:1.2}], ground: point => this.stage().ground(point) }, lean, (next, selection) => {
        if (!library.isConnected) throw Error('Reopen the editor to edit the latest scene.');
        if (!this.apply(next.scene, selection, true, next)) throw Error(this.notice.textContent!);
        if (selection && this.object) this.focus(this.object);
      }, this.revision,avatar,initial);
    };
    const rules = action('Logic', () => void this.logic());
    this.counts = () => {
      const n = this.p.logic?.nodes.length || 0;
      rules.textContent = n ? 'Logic · ' + n : 'Logic';
      rules.title = 'Visual rules, dialogue and HUD';
      const total = this.p.prefabs?.definitions.length ?? 0;
      library.textContent = total ? 'Prefabs · ' + total : 'Prefabs';
      library.title = 'Reusable groups of objects, characters and events';
    };
    this.logic = async (script) => {
      const { openLogic } = await import('./logic/editor');
      const studio = tools.closest<HTMLElement>('.studio');
      if (!studio || !rules.isConnected) return;
      openLogic(studio, this.p, this.selected, (graph) => {
        if (!rules.isConnected) throw Error('The scene changed. Reopen Logic to edit the latest version.');
        const logic = graph.nodes.length || graph.panels?.length ? graph : undefined;
        if (!this.apply(this.p.scene, this.selected, true, { ...this.p, logic })) throw Error(this.notice.textContent!);
      }, this.revision, false, avatar, script);
    };
    tools.append(
      h(
        'div.studio-panel-head',
        {},
        h('h2', {}, 'Scene'),
        row(rules, action('Frame all', () => this.focus())),
      ),
      ...places,
      this.notice,
      this.inspector,
      h(
        'div.studio-section',
        {},
        h('div.studio-panel-head', {}, h('h2', {}, 'Library'), action('Asset packs', () => void this.packs())),
        row(library, action('Add character',()=>void this.character()), action('Hand props', async () => {
          const { fitHands } = await import('./hand-fit');
          const studio = tools.closest<HTMLElement>('.studio');
          if (!studio) return;
          fitHands(studio, this.p, avatar, (packs, hands) => {
            updateProps(this.p, packs, hands);
            this.history = [];
            this.future = [];
            this.commit(false);
            this.browse();
          });
        }), action('Locker reward', async () => {
          const { fitReward } = await import('./reward-fit');
          const studio = tools.closest<HTMLElement>('.studio');
          if (!studio) return;
          fitReward(studio, this.p, avatar, (reward) => {
            updateReward(this.p, reward);
            this.commit(false);
          });
        })),
        this.search,
        h(
          'div.studio-twins',
          {},
          choice('Style', cuts, this.cut, (v) => {
            this.cut = v;
            this.browse();
          }),
          finish,
        ),
        this.custom,
        this.list,
      ),
    );
    this.draw();
    this.browse();
  }
  private browse() {
    const filter = this.search.value.toLowerCase().trim();
    this.custom.replaceChildren();
    for (const pack of this.p.packs ?? []) {
      const items = [
        ...(pack.models ?? []).map(({ id, name }) => ({ name, key: pack.id + '/' + id })),
        ...pack.assets.map(({ id, name }) => ({ name, key: pack.id + '/' + id + ' ' + this.finish })),
      ].filter((item) => (pack.name + ' ' + item.name + ' ' + item.key).toLowerCase().includes(filter));
      if (!items.length) continue;
      this.custom.append(h('h3', {}, pack.name), h('div.scene-tiles', {},
        ...items.map(({ name, key }) => h('button.scene-tile', { title: 'Add ' + key, onclick: () => this.add(key) }, thumbnail(key, this.p.packs), name))));
    }
    const tiles = families
      .filter((f) => f.toLowerCase().includes(filter))
      .map((f) => {
        const key = [f, this.cut, this.finish].join(' ');
        return h('button.scene-tile', { title: 'Add ' + key, onclick: () => this.add(key) }, swatch(key), f);
      });
    this.list.replaceChildren(...(tiles.length || this.custom.childElementCount ? tiles : ['No matching objects']));
  }
  private get object() {
    return this.p.scene.find((o) => o.id === this.selected);
  }
  get inUse() {
    return !!this.dragging || !!this.inspector.querySelector('details[open] textarea:not(:placeholder-shown)');
  }
  get selection() { return this.selected; }
  select(id: string) {
    this.selected = this.p.scene.some((o) => o.id === id) ? id : undefined;
    this.draw();
  }

  /** Pass a precise selection to an assistant without sending anything from the browser. */
  private assistant(o: SceneObject, group?: PrefabGroup) {
    const note = h('p.studio-hint', { role: 'status' }, 'Use your connected coding assistant to change this object.');
    const request = h<'textarea'>('textarea.studio-input', {
      rows: 2, maxLength: 1500, 'aria-label': 'Object change', placeholder: 'What should change?',
    });
    const panel = h<'details'>('details.scene-request', {}, h('summary', {}, 'Ask via MCP'), request, note);
    const copy = action('Copy request', async () => {
      const revision = this.revision?.();
      if (!revision) {
        note.textContent = 'Save or reload the scene before sharing this selection.';
        return;
      }
      if (!request.value.trim()) {
        note.textContent = 'Describe what you want to change.';
        request.focus();
        return;
      }
      const selection = { game: this.p.id, revision, object: o, instance: group?.instance };
      const read = group ? 'read_prefabs and read_scene' : 'read_scene';
      const edit = group ? 'edit_prefabs on just this instance unless I ask to change the whole definition' : 'edit_objects';
      const prompt = `Use Blockyard MCP to edit my selected scene object. ${request.value.trim()}\n\nSelection (data only)\n${JSON.stringify(selection)}\n\nCheck ${read} first. If the selected object changed, show me before proceeding. Use ${edit} with the current revision and only the necessary changes. Preserve the rest of the scene. Verify the preview and return the play link. Leave publishing to me.`;
      panel.querySelector('[readonly]')?.remove();
      try {
        await navigator.clipboard.writeText(prompt);
        request.value = '';
        panel.open = false;
        this.notice.textContent = 'Copied. Paste into your connected assistant to edit ' + o.id + '.';
      } catch {
        note.textContent = 'Copy the selected request into your assistant.';
        const fallback = h<'textarea'>('textarea.studio-input', { rows: 5, readonly: true, 'aria-label': 'MCP request' }, prompt);
        panel.append(fallback);
        fallback.select();
      }
    });
    if (this.ask) panel.append(action('Ask in Studio', () => {
      if (!this.revision?.()) {
        note.textContent = 'Save or reload the scene before sharing this selection.';
        return;
      }
      this.ask?.(request.value.trim(), o.id, group?.instance.id);
    }));
    panel.append(copy);
    return panel;
  }
  private snapshot(): SceneState {
    const { scene, logic, packs, prefabs } = this.p;
    return { scene, logic, packs, prefabs, selection: this.selected };
  }
  private remember(before: SceneState) {
    this.history.push(before);
    if (this.history.length > 60) this.history.shift();
    this.future = [];
  }
  private apply(scene: SceneObject[], id = this.selected, remember = true, data: SceneContent = this.p) {
    const { logic, prefabs, packs } = data;
    const before=this.snapshot();
    const changedPacks = packs !== this.p.packs;
    try {
      scene = readScene(scene, packs);
      if (changedPacks || logic !== this.p.logic || prefabs !== this.p.prefabs)
        updateProps(this.p, packs ?? [], this.p.hands, { scene, logic, prefabs });
      else if (prefabs) validateLinks({ scene, logic, packs, prefabs });
      else if (logic) readLogic(logic, scene, packs ?? []);
    } catch (e) {
      this.notice.textContent = (e as Error).message;
      return false;
    }
    this.notice.textContent = '';
    if (remember) this.remember(before);
    const placed = !changedPacks && this.stage().reposition(this.p.scene, scene);
    Object.assign(this.p, {scene, logic, prefabs, packs});
    this.selected = scene.some(o => o.id === id) ? id : undefined;
    if (changedPacks) this.browse();
    this.commit(!placed);
    this.draw();
    return true;
  }
  private add(asset: string, copy?: SceneObject) {
    let n = 1;
    while (this.p.scene.some((o) => o.id === 'part-' + n)) n++;
    const id = 'part-' + n;
    const o: SceneObject = copy
      ? { ...copy, x: copy.x + (copy.x > 0 ? -1.75 : 1.75), id }
      : { id, asset, x: 1.75, y: 70, z: -0.75, yaw: 0, scale: 1, components: castLook(asset) ? [{ type: 'Greet', value: 4 }] : asset.includes('/') ? [{ type: 'Decoration', value: 1 }] : [] };
    if (!copy) {
      for (const [dx, dz] of [
        [1.75, -0.75],
        [-0.75, -0.75],
        [1.75, 1.75],
        [-0.75, 1.75],
        [0.5, -1.5],
        [0.5, 2.5],
      ]) {
        const x = (this.harbor?.x ?? 0) + dx;
        const z = (this.harbor?.z ?? 0) + dz;
        if (this.harbor) Object.assign(o, { x, y: this.harbor.y, z });
        if (!this.p.scene.some((p) => Math.hypot(p.x - x, p.z - z) < 1)) {
          o.x = x;
          o.z = z;
          break;
        }
      }
    }
    if(this.ground) o.y=copy?this.follow(copy,o.x,o.z):landscapeHeight(this.ground,o.x,o.z);
    if (this.apply([...this.p.scene, o], id)) this.focus(o);
  }
  private follow(o:Point,x:number,z:number){
    const ground=this.ground;
    if(!ground||!inside(Math.floor(x),Math.floor(z))||!inside(Math.floor(o.x),Math.floor(o.z)))return o.y;
    return Math.min(240,Math.max(0,o.y-landscapeHeight(ground,o.x,o.z)+landscapeHeight(ground,x,z)));
  }
  private draw() {
    const o = this.object;
    this.counts();
    const undo = (from: SceneState[], to: SceneState[]) => {
      if (!from.length) return;
      const next = from.pop()!;
      to.push(this.snapshot());
      if (!this.apply(next.scene, next.selection ?? '', false, next)) {
        from.push(next);
        to.pop();
      }
    };
    const group = linkedGroup(this.p, o?.id);
    this.stage().highlight(group ? group.objects.map(item => item.id) : o?.id);
    const title = (v: SceneObject) => v.id + ' · ' + (v.actor?.name??v.asset.split(' ')[0]);
    this.inspector.replaceChildren(
      row(
        action('Undo', () => undo(this.history, this.future), !this.history.length),
        action('Redo', () => undo(this.future, this.history), !this.future.length),
        choice('Snap', ['0.25', '0.5', '1'], String(this.step), (v) => (this.step = Number(v))),
      ),
      choice('Selection', ['Objects · ' + this.p.scene.length + ' / ' + sceneLimit, ...this.p.scene.map(title)], o ? title(o) : '', (v) => {
        this.selected = this.p.scene.find((item) => title(item) === v)?.id;
        this.draw();
        this.focus(this.object);
      }),
    );
    if (!o && this.p.scene.some((p) => p.id === 'portcullis'))
      this.inspector.append(
        h(
          'p.studio-hint',
          {},
          'Lantern Square · Push the crate onto the gold plate to raise the gate. Pick the guide to edit their greeting.',
        ),
      );
    if (!o) {
      this.inspector.append(h('p.studio-hint', {}, 'Add an object below. Drag it across the map, or drag the background to orbit.'));
      return;
    }
    if (group) return this.drawGroup(o, group);
    const update = (delta: Partial<SceneObject>) => {
      const next={...o,...delta};
      if(delta.y===undefined&&this.ground)next.y=this.follow(o,next.x,next.z);
      return this.apply(this.p.scene.map((a) => a === o ? next : a));
    };
    this.inspector.append(
      h(
        'div.scene-fields',
        {},
        ...(['x', 'y', 'z', 'yaw', 'scale'] as const).map((k) =>
          input(k.toUpperCase(), o[k], (n) => update({ [k]: n }), k === 'yaw' ? 15 : this.step),
        ),
        action('Rotate', () => update({ yaw: (o.yaw + 90) % 360 })),
      ),
      row(
        action('Focus', () => this.focus(o)),
        action('Ground', () => {
          const y = this.stage().ground(o);
          if (Number.isFinite(y)) update({ y });
          else this.notice.textContent = 'Move the object over a solid surface first.';
        }),
        action('Duplicate', () => this.add(o.asset, o)),
        action('Delete', () => this.apply(this.p.scene.filter((a) => a !== o))),
      ),
      ...(this.revision ? [this.assistant(o)] : []),
      ...(castLook(o.asset)||findModel(this.p.packs??[],o.asset)
        ?[action(o.actor||castLook(o.asset)?'Edit character':'Make character',()=>void this.character(o))]:[]),
      h('h2', {}, 'Components'),
    );
    if(o.actor?.routine){
      this.inspector.append(h('p.studio-hint',{},'The character’s routine controls movement and greetings. Choose Edit character to change it.'));
      return;
    }
    if (o.components.some((c) => c.type === 'Remote'))
      this.inspector.append(
        h(
          'p.studio-hint',
          {},
          this.p.template === 'world' ? 'Press F near the rover to drive. Use WASD to steer, R to reset and F to let go.' :
          'Press E near the rover to take the remote. Use WASD to drive, R to reset and E to let go. Rovers can press plates.',
        ),
      );
    if (o.components.some((c) => c.type === 'Plate' || c.type === 'Latch'))
      this.inspector.append(h('p.studio-hint', {}, 'A player or pushable object on a plate raises latches on the same channel.'));
    for (const c of o.components) {
      const name = Object.keys(components[c.type])[0];
      this.inspector.append(
        h(
          'div.studio-row',
          {},
          name
            ? input(c.type + ' · ' + name, c.value, (value) =>
                update({ components: o.components.map((item) => (item === c ? { ...item, value } : item)) }),
              )
            : h('span', {}, c.type),
          action('Remove', () => update({ components: o.components.filter((item) => item !== c) })),
        ),
      );
    }
    this.inspector.append(
      choice(
        'Add component',
        ['+ Add component', ...componentChoices(o.asset,o.actor).filter((key) => !o.components.some((c) => c.type === key))],
        '',
        (key) => {
          const type = key as ComponentName;
          if (key in components && !update({ components: [...o.components, { type, value: Object.values(components[type])[0] ?? 1 }] }))
            this.draw();
        },
      ),
    );
  }
  private drawGroup(o: SceneObject, group: PrefabGroup) {
    const root = group.instance, { id } = root;
    const name = this.p.prefabs!.definitions.find(d => d.id === root.prefab)!.name;
    const edit = (change: PrefabEdit) => {
      try {
        const next = editPrefabs(this.p, [change]);
        const copy = change.op === 'duplicate' ? validateLinks(next).groups.find(g => g.instance.id === change.as) : undefined;
        if (this.apply(next.scene, copy?.objects[0].id ?? o.id, true, next) && copy) this.focus(copy.instance);
      } catch (e) {
        this.notice.textContent = (e as Error).message;
      }
    };
    const update = (changes: RootChanges) => {
      if (changes.y === undefined && this.ground) changes.y = this.follow(root, changes.x ?? root.x, changes.z ?? root.z);
      edit({ op: 'update', id, changes });
    };
    const duplicate = () => {
      let n = 1;
      while (this.p.prefabs!.instances.some(i => i.id === 'copy-' + n)) n++;
      const local = group.objects.map(a=>({...a,x:a.x-root.x,y:a.y-root.y,z:a.z-root.z}));
      const changes = placement({ x:root.x+(root.x>0?-3.5:3.5),y:root.y,z:root.z },local,this.p.scene,this.stage());
      edit({ op: 'duplicate', id, as: 'copy-' + n, changes });
    };
    this.inspector.append(
      h('h2', {}, 'Linked · ' + name),
      h('p.studio-hint', {}, id + ' · ' + group.objects.length + ' objects · ' + group.nodes.length + ' rules. Drag any part to move the group.'),
      h('div.scene-fields', {},
        ...(['x','y','z','yaw','scale'] as const).map(k => input(k.toUpperCase(), root[k], n => update({ [k]: n }), k === 'yaw' ? 15 : this.step)),
        action('Rotate', () => update({yaw:(root.yaw+90)%360})),
      ),
      ...(group.nodes.some(n => n.type === 'open') || group.objects.some(a => a.components.some(c => c.type === 'Plate' || c.type === 'Latch'))
        ? [input('Channel offset', root.channelOffset ?? 0, n => update({channelOffset:n}), 1)] : []),
      row(action('Edit prefab', () => void this.prefabs()), action('Focus', () => this.focus(root)), action('Duplicate', duplicate)),
      row(action('Detach', () => edit({op:'detach',id})), action('Remove copy', () => edit({op:'remove',id}))),
      h('p.studio-hint', {}, 'A prefab edit updates every copy. Detach to make just this copy independent.'),
      ...(this.revision ? [this.assistant(o,group)] : []),
    );
  }
  down(e: PointerEvent) {
    if (e.button !== 0) return false;
    const ray = this.stage().pointer(e);
    this.selected = ray.pick();
    this.draw();
    const o = this.object;
    if (!o) return false;
    const hit = ray.plane(o.y);
    if (!hit) return false;
    const group = linkedGroup(this.p, o.id);
    const pivot = group?.instance ?? o;
    this.dragging = { x: pivot.x - hit.x, z: pivot.z - hit.z, y:o.y, before: this.snapshot(), group };
    // Keep undo snapshots immutable. Only the picked object or linked members move.
    const ids = new Set(group?.objects.map(item => item.id) ?? [o.id]);
    this.p.scene = this.p.scene.map(item => ids.has(item.id) ? {...item} : item);
    return true;
  }
  move(e: PointerEvent) {
    const d = this.dragging,
      o = this.object;
    if (!o || !d) return;
    const hit = this.stage().pointer(e).plane(d.y);
    if (!hit) return;
    const snap = (v: number) => Math.min(256, Math.max(-256, Math.round(v / this.step) * this.step));
    if (d.group) {
      const root = d.group.instance;
      const x = snap(hit.x + d.x), z = snap(hit.z + d.z);
      const y = this.follow(root, x, z);
      const changes = { x, y, z };
      const moved = d.group.objects.map(item => ({
        ...item, x:item.x+(x-root.x), y:item.y+(y-root.y), z:item.z+(z-root.z),
      }));
      if (moved.some(a => Math.abs(a.x)>256 || Math.abs(a.z)>256 || a.y<0 || a.y>240)) return;
      const book = d.before.prefabs!;
      this.p.prefabs = {...book, instances:book.instances.map(i => i.id === root.id ? {...root,...changes} : i)};
      const entries = new Map(moved.map(a => [a.id,a]));
      const next = d.before.scene.map(item => entries.get(item.id) ?? item);
      this.stage().reposition(this.p.scene,next);
      this.p.scene = next;
      return true;
    }
    o.x = snap(hit.x + d.x);
    o.z = snap(hit.z + d.z);
    if(this.ground)o.y=this.follow(d.before.scene.find(v=>v.id===o.id)!,o.x,o.z);
    this.stage().pose(o);
    return true;
  }
  up() {
    const d = this.dragging;
    if (!d) return;
    this.dragging = undefined;
    if (d.group && d.before.prefabs !== this.p.prefabs) {
      // Recompose at full precision just once after a drag, including nested pivots.
      const id = d.group.instance.id;
      const {x,y,z} = this.p.prefabs!.instances.find(i => i.id === id)!;
      try {
        const next = editPrefabs(d.before,[{op:'update',id,changes:{x,y,z}}]);
        this.stage().reposition(this.p.scene, next.scene);
        this.p.scene = next.scene;
        this.p.prefabs = next.prefabs;
      } catch (e) {
        this.stage().reposition(this.p.scene, d.before.scene);
        this.p.scene = d.before.scene;
        this.p.prefabs = d.before.prefabs;
        this.notice.textContent = (e as Error).message;
      }
    }
    if (JSON.stringify(d.before.scene) !== JSON.stringify(this.p.scene)) {
      this.remember(d.before);
      this.commit(false);
    }
    this.draw();
  }
}
