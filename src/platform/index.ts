/**
 * Voxel platform: public API for games.
 *
 * ```ts
 * import { defineShared, defineServer, Blueprint, Models } from '@platform';
 * export const shared = defineShared({ ...meta, world: { ... } });        // shared.ts
 * export default defineServer(shared, { setup(game) { ... } });          // server.ts
 * ```
 * See docs/PLATFORM.md for a guide.
 */
export * from './api/types';
export type * from './api/physics';
export * from './api/scene';
export * from './api/actors';
export * from './api/prefab';
export * from './api/logic';
export type { HandProp } from './api/hand-prop';
export { choiceWidget, counterWidget, counterData } from './api/logic-ui';
export { sailingControls } from './api/sailing';
export { defineGame, defineMeta, defineShared, defineServer } from './api/definitions';
export { readAssetPack, readAssetPacks, packModel, type AssetPack, type PackAsset, type PackModel, type AssetBox } from './api/asset-pack';
export { materials, type Finish, type MaterialRole } from './api/materials';
export * from './api/items';
export { Blueprint } from './api/blueprint';
export { PixelModel } from './api/pixel-model';
export { Landmarks, type Canopy, type BalloonColor } from './api/landmarks';
export { Models, Skins, HeldModels, HumanoidJoints, CHARACTER_STYLE } from './api/models';
export type { CharacterLook, Uniform, Emblem, GloveStyle, Outerwear, Neckwear, CharacterBuild, HairStyle, FacialHair, FaceDetail, TopStyle, BottomStyle, ShoeStyle, HeadWear } from './character/look';
export { Behaviors } from './api/behaviors';
export * as vec from './api/vec';
export * as math from './api/math';
