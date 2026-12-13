import { editableDesign, editableRig, saveModel } from '../studio/model/glb';
import { compileModel, withClip } from '../studio/model/rig';
import { example, type Example } from '../studio/model/examples';
import { animationNames, limits, roles } from '../studio/model/design';
import { finishes } from '../api/materials';
import { DraftError, type Drafts, type EditorAccess } from './drafts';
import { modelSheet } from './model-sheet';
import { sculptModel, type Stroke } from '../studio/model/sculpt';
import { readScene } from '../api/scene';
import { actorBody, actorIdle, actorClips, type ActorClip, type ActorProgram } from '../api/actors';
import { findModel } from '../api/pack-model';
import { withHandFit, type AssetPack } from '../api/asset-pack';
import { readGlb } from '../api/pack-glb';
import { copyIdentity } from '../studio/model/voxel-copy';
import type { CopyJob } from './voxel-worker';
import { handInputs, type HandJob } from './hand-sheet';
import { sizeSource, type SizeOptions } from '../studio/model/size-source';
import { avatarLook } from '../avatar';
import type { GloveStyle } from '../character/look';

type Source = { pack?: string; id?: string; example?: Example; game?: string };

function checked<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof DraftError) throw e;
    throw new DraftError(e instanceof Error ? e.message : 'Could not open that model.');
  }
}

export function modelTools(d: Drafts, a: EditorAccess) {
  const lookup = (pack: string, id: string, game?: string) => {
    const scene = game ? d.scene(a, game, true) : undefined;
    const library = scene ? undefined : d.readPack(a, pack);
    const source = scene ? scene.packs?.find((p) => p.id === pack) : library?.pack;
    const model = source?.models?.find((m) => m.id === id);
    if (!model || !source) throw new DraftError('No such model in that pack.', 404);
    return { model, source, scene, library };
  };
  const read = ({ pack, id, example: style, game }: Source) => {
    if (style && !pack && !id && !game)
      return {
        design: example(style),
        limits,
        roles,
        finishes: Object.keys(finishes),
        help: 'Read model_studio in read_api. Use a role or #rrggbb for paint. Use parts[].keys for Loop and clips:[{name,duration,tracks:[{part,keys}]}] for independent motions. Pass clip to preview_model.',
      };
    if (!pack || !id || style) throw new DraftError('Choose an example or give a pack and model ID.');
    const {scene,library,model}=lookup(pack,id,game);
    const design = editableDesign(model.glb);
    if (!design) throw new DraftError('This file was imported or modified outside Model Studio. Use read_asset_pack for the original GLB or preview_voxel_copy for a separate editable draft.');
    return {
      pack,
      ...(scene
        ? { game, revision: scene.revision, placements: scene.objects.filter((o) => o.asset === pack + '/' + id).map((o) => o.id) }
        : { packRevision: library!.packRevision }),
      design: { ...design, id: model.id, name: model.name },
      animations: animationNames(design),
      animation: model.animation ?? null,
      ...(model.handFit ? { handFit: model.handFit } : {}),
    };
  };
  return {
    read,
    saveFit({ pack, id, fit, packRevision }: { pack: string; id: string; fit: unknown; packRevision: string }) {
      const current = d.readPack(a, pack, packRevision);
      const next = checked(() => withHandFit(current.pack, id, fit));
      return d.savePack(a, next, packRevision);
    },
    character(input: {
      asset: string;
      game?: string;
      actor: ActorProgram;
      image?: boolean;
      pose?: ActorClip;
      time?: number;
      view?: 'front' | 'back' | 'iso' | 'side';
      options?: boolean;
    }) {
      const { asset, game, actor, pose } = input;
      const [key] = asset.split('/');
      const scene = game ? d.scene(a, game, true) : undefined;
      const privatePack = scene ? undefined : d.readPack(a, key);
      const packs = scene ? (scene.packs ?? []) : [privatePack!.pack];
      const file = findModel(packs, asset);
      if (!file) throw new DraftError('Choose an installed GLB with game and asset, or a model from your library.', 404);
      return checked(() => {
        readScene([{ id: 'preview', asset, x: 0, y: 0, z: 0, yaw: 0, scale: 1, components: [], actor }], packs);
        const clips = actor.model?.clips;
        const idle = actorIdle(actor, file.animation);
        const motion = pose && pose !== 'idle' ? clips?.[pose] : idle;
        const info = readGlb(file.glb);
        const meta = {
          asset,
          actor,
          ...(scene ? { game, revision: scene.revision } : { packRevision: privatePack!.packRevision }),
          ...info,
          body: actorBody(actor),
          idle,
          motion,
          ...(input.options ? { slots: actorClips } : {}),
          ...(pose && !motion ? { warning: 'Assign a clip to ' + pose + ' to play that motion.' } : {}),
        };
        if (input.image === false) return meta;
        const rig = editableRig(file.glb);
        if (!rig) return { ...meta, preview: 'Inspect this original GLB and its clips in Studio.' };
        return { ...meta, ...modelSheet(withClip(rig, motion ?? null), input.view, motion ? input.time : 0) };
      });
    },
    async size(pack: AssetPack, id: string, options: SizeOptions, finish = pack.finish) {
      const source = checked(() => sizeSource(pack, id, finish));
      if (!a.allowed()) throw new DraftError('Reconnect to the editor.');
      try {
        const result = await d.copies.run(a.account, { kind: 'size', source, look: avatarLook(undefined), ...options });
        if (!a.allowed()) throw new DraftError('Reconnect to the editor.');
        return { id: pack.id, reference: id, ...result };
      } catch (e) {
        throw new DraftError(e instanceof Error ? e.message : 'Could not compare the model with an avatar.');
      }
    },
    async hands(input: Pick<HandJob, 'pose' | 'time' | 'image' | 'portrait'> & {
      game?: string;
      hands?: { asset: string }[];
      fit?: boolean;
      build?: 'slim' | 'broad' | 'heavy';
      gloves?: GloveStyle;
      ownClothes?: boolean;
    }, inline?: AssetPack) {
      const { game, hands, fit, build, gloves, ownClothes, ...settings } = input;
      const scene = game ? d.scene(a, game, true) : undefined;
      const proposed = hands ?? scene?.hands ?? [];
      const sources = scene || inline ? [] : [...new Set(proposed.map((h) => h.asset.split('/')[0]))].map((key) => d.readPack(a, key));
      const packs = inline ? [inline] : scene ? (scene.packs ?? []) : sources.map((source) => source.pack);
      const look = avatarLook(undefined, ownClothes ? undefined : scene?.settings.uniform);
      if (build) look.build = build;
      if (gloves) look.gloves = gloves;
      const entries = checked(() => handInputs(packs, proposed, fit));
      if (!a.allowed()) throw new DraftError('Reconnect to the editor.');
      try {
        const result = await d.copies.run(a.account, { kind: 'hands', entries, look, ...settings });
        if (!a.allowed()) throw Error('Reconnect to the editor.');
        return {
          ...(inline ? { pack: inline.id, saved: false } : scene ? { game, revision: scene.revision } : {
            packs: sources.map(({ pack, packRevision }) => ({ id: pack.id, packRevision })),
          }),
          ...result,
        };
      } catch (e) {
        throw new DraftError(e instanceof Error ? e.message : 'Could not preview the hand props.');
      }
    },
    async copy(input: CopyJob['settings'] & { pack: string; id: string; game?: string }) {
      const { pack, id, game, ...settings } = input;
      const { scene, library, source, model } = lookup(pack, id, game);
      try {
        const result = await d.copies.run(a.account, { glb: model.glb, identity: copyIdentity(source, model), settings });
        if (!a.allowed()) throw Error('Reconnect to the editor.');
        return {
          ...result,
          pack,
          source: id,
          ...(scene ? { game, revision: scene.revision } : { packRevision: library!.packRevision }),
        };
      } catch (e) {
        throw new DraftError(e instanceof Error ? e.message : 'Could not make a voxel copy.');
      }
    },
    preview(
      input: Source & { design?: object; clip?: string; view?: 'front' | 'back' | 'iso' | 'side'; time?: number; sculpt?: Stroke[] },
    ) {
      const { design, pack, id, example } = input;
      if (design && (pack || id || example || input.game)) throw new DraftError('Choose a design, an example or a saved model.');
      return checked(() => {
        const file = design ? undefined : read(input);
        const source = design ?? file!.design;
        const edit = input.sculpt && sculptModel(source, input.sculpt);
        const compiled = compileModel(edit?.design ?? source);
        const clip = input.clip ?? (file && 'animation' in file ? file.animation : undefined);
        const rig = clip === undefined ? compiled : withClip(compiled, clip);
        return {
          ...modelSheet(rig, input.view, input.time),
          ...(edit ? { design: rig.design, changedCells: edit.changed } : {}),
        };
      });
    },
    update(input: { createOnly?: boolean; game: string; revision: string; pack: string; design: object; preview?: boolean }) {
      const { game, revision, pack } = input;
      const scene = d.scene(a, game, true);
      if (scene.revision !== revision) throw new DraftError('Draft changed. Call read_model again first.', 409);
      const installed = scene.packs?.find((p) => p.id === pack);
      if (!installed) throw new DraftError('No such pack in this game.', 404);
      const updated = checked(() => {
        const rig = compileModel(input.design);
        const exists = installed.models?.some((m) => m.id === rig.design.id);
        if (input.createOnly && (exists || installed.assets.some((a) => a.id === rig.design.id)))
          throw new DraftError('That ID is in use. Choose a new ID for this model.');
        if (!input.createOnly && !exists) throw new DraftError('Keep the same model ID when updating an installed model.');
        return saveModel(installed, rig);
      });
      return d.setScene(a, game, revision, {
        packs: scene.packs!.map((p) => (p.id === pack ? updated : p)),
        preview: input.preview,
      });
    },
    save(input: { pack: string; name?: string; design: object; packRevision?: string }) {
      const { pack: id, packRevision, name } = input;
      if (packRevision && name) throw new DraftError('Omit name when editing an existing pack.');
      return checked(() => {
        const pack = packRevision ? d.readPack(a, id, packRevision).pack : undefined;
        const rig = compileModel(input.design);
        const next = saveModel(pack ?? { version: 1, id, name: name ?? rig.design.name, finish: rig.design.finish, assets: [] }, rig);
        const summary = d.savePack(a, next, packRevision);
        return {
          ...summary,
          key: id + '/' + rig.design.id,
          triangles: rig.triangles,
          animated: rig.animated,
          animations: animationNames(rig.design),
        };
      });
    },
  };
}
