/**
 * The platform's client kits: what games show, built only from `@platform/client` (a game lists the
 * ones it uses in its `client.ts`, or copies one into its own folder and changes it).
 */
export * as firstPerson from './firstperson';
export * as figures from './figures';
export * as hud from './hud';
export * as effects from './effects';
export * as sounds from './sounds';
export * as items from './items';
export { voyageHud } from './voyage';
export { courseView, roverView, landscapeView } from './course';
export { courseHud } from './course-hud';
export { sidelineCamera, type SidelineOptions } from './sideline';
export { courtsideCamera, matchCamera } from './courtside';
export { soundscape,type AmbientSource,type AmbientSound,type Soundscape } from './soundscape';
export { sculptures, type Sculpture } from './sculptures';
