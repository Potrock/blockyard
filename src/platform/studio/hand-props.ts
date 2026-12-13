import { findModel, type AssetPack } from '../api/asset-pack';
import { handRecipe, type HandProp } from '../api/hand-prop';
import type { LogicGraph } from '../api/logic';
export { handRecipe, readHands, type HandProp } from '../api/hand-prop';
type Triple = [number, number, number];

type Kit = { packs?: AssetPack[]; hands?: HandProp[] };
// Match the actual generated call, including per-game options such as the hunt reward.
// Keep it in the protected span so manual changes to hand behaviour still stop a rewrite.
const kit = /\.\.\.firstPerson\.standard\([^()\r\n]*\),/;
const standard = '...firstPerson.standard(),';
const reward = '...firstPerson.standard({ reward: { model: heart } }),';
const tag = '/* @hand-props */';

export function withHands(client: string, p: Kit, logic?: LogicGraph) {
  // Linked instances have distinct action IDs but share one fitted model.
  const variants = new Map<string, { prop: HandProp; ids: string[] }>();
  for (const node of logic?.nodes ?? []) {
    if (node.type !== 'carry') continue;
    const key = JSON.stringify(node.prop);
    const existing = variants.get(key);
    if (existing) existing.ids.push(node.id);
    else variants.set(key, { prop: node.prop, ids: [node.id] });
  }
  if (!p.hands?.length && !variants.size) return client;
  const packs = p.packs ?? [];
  const imports: string[] = [];
  const symbols = new Map<string, string>();
  const slots = variants.size > 0 || p.hands?.some((prop) => prop.share);
  function fit({ asset, share, ...placement }: HandProp, ids?: string[]) {
    let model: string;
    let pivot: Triple | undefined;
    if (findModel(packs, asset)) {
      let id = slots ? symbols.get(asset) : undefined;
      if (!id) {
        id = slots ? 'heldQuest' + imports.length : 'held' + (placement.hand === 'right' ? 'Right' : 'Left');
        imports.push(`import ${id} from './packs/${asset}.glb?url';\n`);
        symbols.set(asset, id);
      }
      model = `{ parts: [], gltf: { url: ${id} } }`;
    } else {
      const recipe = handRecipe(packs, asset);
      model = JSON.stringify(recipe.model);
      placement.scale *= recipe.scale;
      pivot = recipe.pivot;
    }
    const options = JSON.stringify({ ...placement, pivot });
    if (!slots) return `firstPerson.attachment(${model}, ${options})`;
    const keys = ids ? `ids: ${JSON.stringify(ids)}, ` : share ? 'share: true, ' : '';
    return `{ ${keys}model: ${model}, options: ${options} }`;
  }
  const props = (p.hands ?? []).map((prop) => fit(prop));
  for (const { prop, ids } of variants.values()) props.push(fit(prop, ids));
  const calls = slots ? `firstPerson.questProps([${props.join(', ')}])` : props.join(', ');
  const anchor = kit.exec(client)?.[0];
  if (!anchor || client.indexOf(anchor) !== client.lastIndexOf(anchor)) throw Error('Expected one generated first-person kit.');
  return imports.join('') + client.replace(anchor, () => anchor + ' ' + tag + ' ' + calls + ', ' + tag);
}

/** Change only the generated attachment calls and imports. Refuse to guess
 * where they belong if a creator rewrote that part of the client. */
export function handSource(original: string, edited: string, next: string): string | undefined {
  if (original === next) return edited;
  if (original === edited) return next;
  const parts = (code: string) => {
    const anchor = kit.exec(code)?.[0];
    if (!anchor) return;
    const start = code.indexOf(anchor);
    const imports = code.match(/^(?:import held(?:Left|Right|Quest\d+) from '\.\/packs\/[a-z0-9-]+\/[a-z0-9-]+\.glb\?url';\n)*/)?.[0] ?? '';
    const end = code.lastIndexOf(tag);
    return { imports, calls: code.slice(start, end > start ? end + tag.length : start + anchor.length) };
  };
  const a = parts(original),
    b = parts(next);
  if (!a || !b) return;
  if (a.imports === b.imports && a.calls === b.calls) return edited;
  // Projects created before the animated reward retain their original standard kit.
  if (a.calls.startsWith(reward) && !edited.includes(a.calls) && edited.includes(standard)) {
    a.calls = a.calls.replace(reward, standard);
    b.calls = b.calls.replace(reward, standard);
  }
  const found = edited.indexOf(a.calls);
  if (
    found < 0 ||
    found !== edited.lastIndexOf(a.calls) ||
    !edited.startsWith(a.imports) ||
    edited.split(tag).length !== original.split(tag).length
  )
    return;
  return b.imports + edited.slice(a.imports.length).replace(a.calls, () => b.calls);
}
