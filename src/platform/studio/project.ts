import { rewardConflict, sceneMeta } from './scene-meta';
import { fittedReward, readReward, type Reward } from './reward';
import { prizeCrown, prizePack } from './reward-art';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { decodeGlb, encodeGlb } from '../api/pack-glb';
import { handSource, readHands, withHands, type HandProp } from './hand-props';
import { readAssetPacks, type AssetPack } from '../api/asset-pack';
import { readScene, sceneLimit, type SceneObject } from '../api/scene';
import { readLogic, storyGoal, type LogicGraph } from '../api/logic';
import type { Prefabs } from '../api/prefab';
import { validateLinks } from './prefabs';
import type { CosmeticDef } from '../api/types';
import { uniformOver, type Uniform } from '../character/look';
import { islandSettings, islandPlan, islandSource, islandLayout, type IslandSettings } from './isles';
import { coursePlan, type CoursePlan } from '../art/courses/plan';
import { readCourseOptions, type CourseOptions } from '../art/courses/options';
import { courseSource } from './course';
import { worldSource } from './world';
import { teamOutfits } from './team-outfits';
import { landscapeBoxes, landscapePlan, readLandscape, editLandscape, type Landscape, type LandscapePlan } from '../art/landscape';
import { GAME_ID } from '../package/link';
import { checkCover, coverBytes, coverFile } from '../cover';

export const templates = {
  world: { name: 'Open world', target: 'blocks', goal: 'Explore the landscape together', title: 'Willow Vale' },
  isles: { name: 'Island voyage', target: 'islands', goal: 'Sail from the pier and light each beacon with your crew', title: 'Golden Tides' },
  hunt: { name: 'Treasure hunt', target: 'hearts', goal: 'Collect every heart together', title: 'Heartwood' },
  jumps: { name: 'Sky parkour', target: 'jumps', goal: 'Jump the gaps and land on each light', title: 'Cloud Steps' },
  sprint: { name: 'Gate race', target: 'gates', goal: 'Race through the gates in order', title: 'Jetstream' },
  rover: { name: 'Rover relay', target: 'pads', goal: 'Drive the rover to each marked pad in order', title: 'Rover Rally' },
};

export const themes = {
  meadow: { name: 'Meadow', floor: 'oak_planks', marker: 'green_wool', accent: '#57dda1', sky: '#88ceeb', time: 0.55 },
  canyon: { name: 'Sunset', floor: 'end_stone', marker: 'red_wool', accent: '#ff815a', sky: '#ffac79', time: 0.72 },
  midnight: { name: 'Midnight', floor: 'obsidian', marker: 'blue_wool', accent: '#91bdff', sky: '#233461', time: 0.96 },
};

export const uniforms = {
  Explorer: {
    top: 'jacket',
    topColor: '#26796c',
    accent: '#ffb641',
    gloves: 'fingerless',
    gloveColor: '#5a3330',
    hat: 'beanie',
    hatColor: '#e1542a',
    neckwear: 'scarf',
  },
  Courier: {
    top: 'track',
    topColor: '#353551',
    accent: '#45dbdd',
    outerwear: 'varsity',
    gloves: 'padded',
    gloveColor: '#233553',
    hat: 'pilot',
    hatColor: '#3f4a89',
    trim: '#68f4c9',
  },
  Ranger: {
    top: 'shirt',
    topColor: '#c45128',
    accent: '#38c2af',
    outerwear: 'poncho',
    neckwear: 'bandana',
    hat: 'brim',
    hatColor: '#482632',
    gloves: 'leather',
    gloveColor: '#88412b',
    trim: '#fcb63c',
  },
  Navigator: {
    top: 'camp', topColor: '#13677b', accent: '#f46b3e', emblem: 'compass', gloves: 'fingerless',
    gloveColor: '#743e34', neckwear: 'bandana', trim: '#ffdb7e', bottom: 'shorts', bottomColor: '#263653', shoes: 'boots',
  },
  ...teamOutfits,
  'Own clothes': {},
} satisfies Record<string, Uniform>;

export type Template = keyof typeof templates;
export const files = ['meta.ts', 'shared.ts', 'server.ts', 'client.ts'] as const;
export type SourceFile = (typeof files)[number];
export type Sources = Record<SourceFile, string>;

export interface Project {
  /** Seed a private scenario when first creating a Live copy. Saved tests never enter the source tree. */
  testPreset?: 'postbird';
  /** Absence preserves the exact source, collision layout and scene edits of older courses. */
  courseVersion?: 2;
  /** Older archives keep the exact prize art used to generate their meta.ts. */
  rewardArt?: 2;
  course?: CourseOptions;
  /** Kept as separate files in a ZIP, never embedded in the runtime setup. */
  cover?: string;
  credits?: Record<string,string>;
  scene: SceneObject[];
  prefabs?:Prefabs;
  logic?: LogicGraph;
  packs?: AssetPack[];
  hands?: HandProp[];
  template: Template;
  islands?: IslandSettings;
  landscape?: Landscape;
  theme: keyof typeof themes;
  title: string;
  id: string;
  count: number;
  uniform: Uniform;
  outfitName: string;
  alternatives: { name: string; uniform: Uniform }[];
  reward: Reward;
  edits: Partial<Sources>;
}

export function slug(title: string) {
  const words = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return (/^[a-z]/.test(words) && words.length > 1 ? words : 'game-' + (words || 'one')).slice(0, 32).replace(/-$/, '');
}

const racer = (id: string): SceneObject => ({
  id,
  asset: 'Rover Classic Festival',
  x: 0.5,
  y: 70,
  z: -2.26,
  yaw: 0,
  scale: 0.82,
  components: [{ type: 'Remote', value: 4 }],
});
export function starter(template: Template = 'jumps'): Project {
  const title = templates[template].title;
  const outfit = template === 'world' ? uniforms['Own clothes'] : template === 'isles' ? uniforms.Navigator : template === 'jumps' ? uniforms.Courier : template === 'hunt' ? uniforms.Explorer : uniforms.Ranger;
  return {
    title,
    id: slug(title),
    count: template === 'isles' ? 6 : 8,
    ...(template==='isles'||template==='world'?{}:{ courseVersion: 2 as const }),
    ...(template==='world'?{landscape:readLandscape({backdrop:'auto'})}:{}),
    ...(template === 'isles' ? { islands: islandSettings() } : {}),
    scene: template === 'rover' ? [racer('driver')] : [],
    template,
    theme: template === 'world' || template === 'hunt' || template === 'isles' ? 'meadow' : template === 'jumps' ? 'midnight' : 'canyon',
    uniform: { ...outfit },
    outfitName: 'Starting look',
    alternatives: template === 'isles' ? [{ name: 'My clothes', uniform: {} }] : [],
    reward: 'title',
    rewardArt: 2,
    edits: {},
  };
}

export function lanternSquare(): Project {
  const p = starter('hunt');
  p.id = 'lantern-square';
  p.title = 'Lantern Square';
  p.reward = 'pack';
  p.outfitName = 'Explorer';
  p.alternatives = [
    { name: 'Courier', uniform: uniforms.Courier },
    { name: 'Own clothes', uniform: {} },
  ];
  const put = (id: string, asset: string, x: number, z: number, yaw = 0, scale = 1, components: SceneObject['components'] = [], y = 70) => {
    p.scene.push({ id, asset, x, z, y, yaw, scale, components });
  };
  put('welcome', 'Guide Classic Festival', 2.4, -1, -25, 1, [{ type: 'Greet', value: 4 }]);
  put('supply', 'Crate Classic Ember', 0.5, -2.5, 0, 0.85, [{ type: 'Pushable', value: 1.4 }]);
  put('switch', 'Platform Petite Midnight', 0.5, -5, 0, 0.68, [{ type: 'Plate', value: 1 }]);
  put('portcullis', 'Gate Slim Festival', 0.5, -7.5, 0, 1, [{ type: 'Latch', value: 1 }]);
  put('keeper', 'Keeper Slim Harbor', -4, -4, 12, 1, [
    { type: 'Greet', value: 4 },
    { type: 'Patrol', value: 1 },
  ]);
  put('bakery', 'Stall Grand Festival', -5, -5.7, 26, 1.18);
  put('flowers', 'Stall Classic Garden', 6, -5, -52, 1.3);
  put('garden', 'Planter Wide Festival', 6, -2.9, -25, 1);
  put('home', 'Cottage Classic Coast', -4.5, -13, 30, 1.18);
  put('tower', 'Tower Classic Ember', 5, -13.8, -15, 1.15);
  put('seat', 'Bench Classic Orchard', -3, 0, -35, 1);
  put('courier', 'Courier Low Midnight', 3, -11, 5, 1, [{ type: 'Patrol', value: 3 }]);
  put(
    'prize',
    'Crystal Petite Coast',
    0.5,
    -12,
    0,
    0.8,
    [
      { type: 'Pickup', value: 6 },
      { type: 'Spin', value: 65 },
    ],
    70.5,
  );
  put('spring', 'Platform Low Coast', -5.5, -9, 0, 0.72, [{ type: 'Spring', value: 13 }]);
  put('elevator', 'Platform Low Orchard', 5.5, -9, 0, 0.68, [{ type: 'Lift', value: 2.5 }]);
  for (const side of [-1, 1]) {
    put('lantern' + side, 'Lamp Slim Midnight', 0.5 + side * 2.25, -5.5, 0, 0.84);
    put('pine' + side, 'Pine Tall Orchard', 0.5 + side * 5.25, -0.25, 0, 1.2);
    put('pineback' + side, 'Pine Grand Orchard', 0.5 + side * 2.35, -15.8);
  }
  p.scene = readScene(p.scene);
  return p;
}

export function switchTemplate(p: Project, template: Template): Project {
  const previous = starter(p.template);
  const next = starter(template);
  let scene = p.scene;
  if (
    template === 'rover' &&
    p.template !== template &&
    scene.length < sceneLimit &&
    !scene.some((o) => o.components.some((c) => c.type === 'Remote'))
  ) {
    let id = 'driver';
    for (let n = 2; scene.some((o) => o.id === id); n++) id = 'driver-' + n;
    scene = [racer(id), ...scene];
  }
  const custom =
    p.alternatives.length > 0 ||
    p.outfitName !== previous.outfitName ||
    JSON.stringify(uniformOver(p.uniform)) !== JSON.stringify(uniformOver(previous.uniform));
  return {
    ...p,
    scene,
    template,
    ...(template !== p.template ? {testPreset:undefined} : {}),
    ...(p.template!==template ? {courseVersion:next.courseVersion,course:undefined}:{}),
    ...(template === 'world' ? {landscape:p.landscape??next.landscape}:{}),
    ...(template === 'isles' ? { islands: p.islands ?? islandSettings() } : {}),
    count: p.count === previous.count ? next.count : Math.max(template === 'isles' ? 1 : 4, p.count),
    alternatives: custom ? p.alternatives : next.alternatives,
    theme: template === p.template ? p.theme : next.theme,
    title: p.title === previous.title ? next.title : p.title,
    id: p.id === previous.id && p.title === previous.title ? next.id : p.id,
    uniform: custom ? { ...p.uniform } : next.uniform,
  };
}

/** Shared by Studio and create_game. Only choose the story automatically
 * when a creator hasn't already requested a specific template. */
export function postbirdIdea(text: string) {
  return /\b(postbird|mail (route|carrier|delivery)|post office|delivery (game|story|quest|adventure)|courier (game|quest)|deliver (a |the )?(parcel|letter|mail))\b/i.test(text);
}

/** Local, deterministic suggestions. Phrases change project data only. */
export function describe(original: Project, text: string, chosen?: Template): Project | null {
  const s = text.trim().toLowerCase();
  let p = { ...original, uniform: { ...original.uniform } };
  const inferred = /\b(open[ -]world|blank|sandbox|flat world|world builder|landscape|sculpt|terrain)\b/.test(s)
    ? 'world'
    : /\b(islands?|isles?|archipelago|sail(?:boat|ing)?|pirates?|voyage|harbou?r|seafarers?)\b/.test(s)
    ? 'isles'
    : /\b(rovers?|rc car)\b/.test(s)
    ? 'rover'
    : /\b(hunt|hearts?|collect|treasure)\b/.test(s)
      ? 'hunt'
      : /\b(parkour|obby|jump|jumps|platformer)\b/.test(s)
        ? 'jumps'
        : /\b(race|racing|sprint|gates?)\b/.test(s)
          ? 'sprint'
          : null;
  const template = chosen ?? inferred;
  let matched = !!template;
  if (template && template !== original.template) {
    p = switchTemplate(original, template);
  }
  if (/\b(night|midnight|dark|moonlight)\b/.test(s)) {
    p.theme = 'midnight';
    matched = true;
  } else if (/\b(sunset|canyon|desert|dusk)\b/.test(s)) {
    p.theme = 'canyon';
    matched = true;
  } else if (/\b(meadow|forest|garden|daylight|day)\b/.test(s)) {
    p.theme = 'meadow';
    matched = true;
  }
  const n = s.match(/\b(\d+)\s*(?:islands?|isles?|jumps?|hearts?|gates?|pads?|stages?|steps?|checkpoints?|platforms?)\b/);
  if (n) {
    p.count = Math.max(p.template === 'isles' ? 1 : 4, Math.min(16, Number(n[1])));
    if (p.course?.points && p.course.points.length !== p.count) p.course={...p.course,points:undefined};
    matched = true;
  }
  if (p.template === 'world') {
    const prev = readLandscape(p.landscape);
    const seed = s.match(/\bseed\s*(?:of\s+|[:=]\s*)?(\d{1,10})\b/);
    const preset = /\b(flat|blank|empty)\b/.test(s) ? 'flat' : /\b(peaks|mountains?|alpine|snow)\b/.test(s)
      ? 'peaks' : /\b(coast|coastal|beach|bay)\b/.test(s) ? 'coast' : /\b(valley|hills?)\b/.test(s) ? 'valley' : prev.preset;
    try {
      // A named story has a graded route. Keep the geography when matching
      // "Snow" or "Valley" in a title. Explicit terrain tools can reshape it.
      const changes = {
        ...(!original.testPreset ? {
        preset,
        ...(seed && Number(seed[1]) <= 2147483647 ? {seed:Number(seed[1])} : {}),
        } : {}),
        ...(/\b(creative|building|sandbox|buildable)\b/.test(s)?{build:true}:{}),
        ...(/\b(flight|fly|flying)\b/.test(s)?{fly:true}:{}),
        ...(/\b(persistent|save builds|keep builds)\b/.test(s)?{persist:true}:{}),
        ...(/\b(day[ -]night|cycle)\b/.test(s)?{cycle:true}:{}),
        ...(p.theme!==original.theme?{time:themes[p.theme].time}:{}),
      };
      // Avoid generating the whole terrain on each keystroke in New Game.
      p.landscape = (changes.preset && changes.preset !== prev.preset) || (changes.seed !== undefined && changes.seed !== prev.seed)
        ? editLandscape(prev, changes) : readLandscape({...prev,...changes});
      if (JSON.stringify(prev)!==JSON.stringify(p.landscape)) matched=true;
    } catch { return null; }
  }
  if (p.template === 'isles') {
    const seed = s.match(/\bseed\s*(?:of\s+|[:=]\s*)?(\d{1,10})\b/);
    if (seed && Number(seed[1]) <= 2147483647) {
      p.islands = islandSettings({ ...p.islands, seed: Number(seed[1]) });
      matched = true;
    }
    if (/\b(no hunger|without hunger|relaxed|peaceful)\b/.test(s)) {
      p.islands = islandSettings({ ...p.islands, endurance: 0 });
      matched = true;
    }
  }
  const name = text.match(/\b(?:called|named)\s+["“']?([^"”'\n,]{1,42})/i);
  if (name?.[1].trim()) {
    p.title = name[1].trim();
    p.id = slug(p.title);
    matched = true;
  }
  for (const [key, value] of Object.entries(uniforms)) {
    if (s.includes(key.toLowerCase())) {
      p.uniform = { ...value };
      matched = true;
    }
  }
  const colors: Record<string, string> = {
    red: '#c9363a',
    teal: '#12ad99',
    blue: '#3866d2',
    green: '#469a5b',
    orange: '#ea6524',
    pink: '#ed7496',
    yellow: '#ffce35',
    purple: '#814acd',
    white: '#fff3e6',
    black: '#242534',
  };
  for (const [, color, part] of s.matchAll(
    /\b(red|teal|blue|green|orange|pink|purple|yellow|white|black) (gloves?|shirts?|jackets?|hats?|beanies?|scarves|scarf|poncho)\b/g,
  )) {
    const c = colors[color];
    if (/glove/.test(part)) Object.assign(p.uniform, { gloves: 'padded', gloveColor: c });
    else if (/hat|beanie/.test(part)) Object.assign(p.uniform, { hat: part.startsWith('beanie') ? 'beanie' : 'brim', hatColor: c });
    else if (part.startsWith('scar')) Object.assign(p.uniform, { neckwear: 'scarf', accent: c });
    else if (part === 'poncho') Object.assign(p.uniform, { outerwear: 'poncho', topColor: c });
    else Object.assign(p.uniform, { top: part.startsWith('jacket') ? 'jacket' : 'shirt', topColor: c });
    matched = true;
  }
  const reward = /\bcrown\b/.test(s) ? 'crown' : /\b(backpack|pack)\b/.test(s) ? 'pack' : /\btitle reward\b/.test(s) ? 'title' : null;
  if (reward) {
    p.reward = reward;
    matched = true;
  }
  return matched ? p : null;
}

export function restore(source: unknown): Project | null {
  if (!source || typeof source !== 'object') return null;
  const p = source as Project;
  if (
    !Object.hasOwn(templates, p.template) ||
    !Object.hasOwn(themes, p.theme) ||
    typeof p.title !== 'string' ||
    typeof p.id !== 'string' ||
    !Number.isFinite(p.count)
  )
    return null;
  let scene: SceneObject[], packs: AssetPack[], hands: HandProp[], islands: IslandSettings | undefined;
  let reward: Reward;
  let course: CourseOptions|undefined;
  let logic: LogicGraph|undefined;
  let prefabs: Prefabs|undefined;
  let landscape: Landscape|undefined;
  try {
    if (p.cover !== undefined) coverBytes(p.cover);
    if (p.credits && (typeof p.credits !== 'object' || Array.isArray(p.credits) ||
        Object.entries(p.credits).some(([file,text]) => !creditFile.test(file) || typeof text !== 'string' || text.length > 8192))) return null;
    if (p.islands !== undefined || p.template === 'isles') islands = islandSettings(p.islands);
    if (p.landscape!==undefined || p.template==='world') landscape=editLandscape(readLandscape(p.landscape));
    if (p.template!=='isles' && p.template!=='world' && p.courseVersion===2 && p.course!==undefined)
      course=readCourseOptions(p.template,p.count,p.course);
    packs = readAssetPacks(p.packs ?? []);
    scene = readScene(p.scene ?? [], packs);
    if (p.logic !== undefined) logic = readLogic(p.logic, scene, packs);
    if(p.prefabs!==undefined)prefabs=validateLinks({scene,logic,packs,prefabs:p.prefabs}).book;
    hands = readHands(p.hands ?? [], packs);
    reward = readReward(p.reward ?? 'title', packs);
  } catch {
    return null;
  }
  const edits: Partial<Sources> = {};
  for (const f of files) if (typeof p.edits?.[f] === 'string') edits[f] = p.edits[f];
  return {
    scene,
    ...(p.template === 'world' && p.testPreset === 'postbird' ? {testPreset:'postbird' as const} : {}),
    ...(prefabs?.definitions.length?{prefabs}:{}),
    ...(logic && (logic.nodes.length || logic.panels?.length) ? {logic} : {}),
    ...(landscape?{landscape}:{}),
    ...(p.courseVersion===2 && p.template!=='isles' && p.template!=='world' ? {courseVersion:2 as const, ...(course?{course}:{})}:{}),
    ...(p.cover ? { cover:p.cover } : {}),
    ...(p.credits ? { credits:p.credits } : {}),
    ...(packs.length ? { packs } : {}),
    ...(hands.length ? { hands } : {}),
    template: p.template,
    theme: p.theme,
    count: Math.min(16, Math.max(p.template === 'isles' ? 1 : 4, Math.round(p.count))),
    ...(islands ? { islands } : {}),
    title: p.title.slice(0, 42),
    id: p.id.slice(0, 32),
    uniform: uniformOver(p.uniform),
    outfitName: typeof p.outfitName === 'string' ? p.outfitName.slice(0, 24) : 'Starting look',
    alternatives: Array.isArray(p.alternatives)
      ? p.alternatives
          .slice(0, 31)
          .filter((a) => typeof a?.name === 'string')
          .map((a) => ({ name: a.name.slice(0, 24), uniform: uniformOver(a.uniform) }))
      : [],
    reward,
    ...(p.rewardArt===2 ? {rewardArt:2 as const}:{}),
    edits,
  };
}

export function valid(p: Project) {
  return !!p.title.trim() && GAME_ID.test(p.id);
}

/** The same boxes and markers feed the scene preview and the generated Blueprint. */
export type Box = [x: number, y: number, z: number, width: number, height: number, depth: number, block: string];
export type Point = [x: number, z: number];

export function layout(p: Project): CoursePlan | {boxes:Box[]; points:Point[]; landscape?:LandscapePlan} {
  if (p.template==='world') {
    const landscape=landscapePlan(p.landscape,p.theme);
    return {boxes:landscapeBoxes(landscape.ground),points:[],landscape};
  }
  if (p.template === 'isles') return islandLayout(islandPlan(p));
  if (p.courseVersion === 2) return coursePlan(p.template, p.count, p.theme, p.course);
  const theme = themes[p.theme];
  const boxes: Box[] = [];
  const points: Point[] = [];
  const pad = (x: number, z: number, r: number) => {
    boxes.push(
      [x - r, 69, z - r, r * 2 + 1, 1, r * 2 + 1, theme.floor],
      [x - r + 1, 68, z - r + 1, r * 2 - 1, 1, r * 2 - 1, 'stone_bricks'],
    );
  };
  const canopy = p.theme === 'meadow' ? 'oak_leaves' : theme.marker;
  const soil = p.theme === 'meadow' ? 'grass_block' : p.theme === 'midnight' ? 'stone_bricks' : 'birch_planks';
  const arch = (x: number, z: number, finish: boolean) => {
    for (const dx of [-2, 2]) {
      boxes.push([x + dx, 70, z, 1, 4, 1, 'oak_log'], [x + dx, 70, z, 1, 1, 1, 'stone_bricks'], [x + dx, 73, z, 1, 1, 1, 'glowstone']);
    }
    boxes.push([x - 3, 74, z, 7, 1, 1, theme.marker], [x - 2, 75, z, 5, 1, 1, finish ? 'white_wool' : theme.floor]);
    if (finish) {
      for (const dx of [-2, 0, 2]) boxes.push([x + dx, 75, z, 1, 1, 1, 'obsidian']);
      boxes.push([x, 76, z, 1, 1, 1, 'glowstone']);
    }
  };
  if (p.template === 'rover') {
    pad(0, -8, 10);
    boxes.push([-9, 69, -17, 19, 1, 19, soil]);
    for (const side of [-1, 1]) {
      boxes.push([side * 10, 70, -18, 1, 1, 21, theme.marker], [-9, 70, side * 10 - 8, 19, 1, 1, theme.marker]);
      for (const z of [-17, -9, -1]) {
        const x = side * 9;
        boxes.push([x, 70, z, 1, 3, 1, 'stone_bricks'], [x, 73, z, 1, 1, 1, 'glowstone'], [x, 74, z, 1, 1, 1, theme.marker]);
      }
    }
    for (let i = 0; i < p.count; i++) {
      const angle = (i * Math.PI * 2) / p.count;
      const x = Math.round(6 * Math.sin(angle)),
        z = -10 + Math.round(5 * Math.cos(angle));
      points.push([x, z]);
      boxes.push([x - 1, 69, z - 1, 3, 1, 3, theme.marker], [x, 69, z, 1, 1, 1, 'glowstone']);
    }
  } else if (p.template === 'hunt') {
    pad(0, -8, 10);
    boxes.push([-9, 69, -17, 19, 1, 19, soil], [-1, 69, -17, 3, 1, 19, theme.floor], [-9, 69, -9, 19, 1, 3, theme.floor]);
    // Four groves frame a central courtyard. The paths stay open from every spawn.
    for (const x of [-8, 8])
      for (const z of [-16, 0]) {
        boxes.push(
          [x, 70, z, 1, 5, 1, 'oak_log'],
          [x - 2, 73, z - 1, 5, 2, 3, canopy],
          [x - 1, 73, z - 2, 3, 2, 5, canopy],
          [x - 1, 75, z - 1, 3, 1, 3, canopy],
          [x, 76, z, 1, 1, 1, canopy],
          [x - Math.sign(x), 72, z, 1, 1, 1, 'glowstone'],
        );
      }
    for (const side of [-1, 1]) {
      boxes.push([side * 10, 70, -16, 1, 1, 17, 'oak_leaves'], [-8, 70, side * 10 - 8, 17, 1, 1, 'oak_leaves']);
      for (const n of [-6, 6]) {
        boxes.push([side * 9, 70, n - 8, 1, 2, 1, 'stone_bricks'], [side * 9, 72, n - 8, 1, 1, 1, 'glowstone']);
        boxes.push([n, 70, side * 9 - 8, 1, 2, 1, 'stone_bricks'], [n, 72, side * 9 - 8, 1, 1, 1, 'glowstone']);
      }
      boxes.push([side * 4, 69, -12, 1, 1, 9, 'birch_planks'], [-4, 69, side * 4 - 8, 9, 1, 1, 'birch_planks']);
    }
    for (let i = 0; i < p.count; i++) {
      const a = (i / p.count) * Math.PI * 2;
      const r = i % 2 ? 3 : 7;
      points.push([Math.round(r * Math.sin(a)), -8 - Math.round(r * Math.cos(a))]);
    }
    for (const [x, z] of points) boxes.push([x, 69, z, 1, 1, 1, theme.marker]);
    arch(0, -8, false);
  } else {
    pad(0, 0, 2);
    boxes.push([-2, 69, -2, 5, 1, 1, theme.marker]);
    let previous = 0;
    for (let i = 1; i <= p.count; i++) {
      const x = Math.round(Math.sin(i * 1.1) * (p.template === 'sprint' ? 4 : 1.65));
      const z = -5 * i;
      const finish = i === p.count;
      if (p.template === 'jumps') {
        const r = finish ? 2 : 1;
        pad(x, z, r);
        boxes.push([x - r, 68, z - r, 2 * r + 1, 1, 2 * r + 1, theme.marker], [x, 67, z, 1, 1, 1, 'glowstone']);
        if (finish) arch(x, z, true);
        else {
          for (const dx of [-1, 1]) boxes.push([x + dx, 69, z, 1, 1, 1, 'white_wool']);
        }
      } else {
        const left = Math.min(x, previous) - 2,
          right = Math.max(x, previous) + 2;
        boxes.push(
          [left, 69, z, right - left + 1, 1, 5, theme.floor],
          [left, 68, z, right - left + 1, 1, 5, 'stone_bricks'],
          [left, 69, z, 1, 1, 5, theme.marker],
          [right, 69, z, 1, 1, 5, theme.marker],
        );
        if (finish) boxes.push([x - 2, 69, z - 2, 5, 1, 2, theme.floor]);
        arch(x, z, finish);
      }
      if (i % 2 === 1) {
        // Floating garden islands on alternate sides, outside the playable path.
        const side = i % 4 === 1 ? 1 : -1,
          cx = side * 10;
        boxes.push(
          [cx - 1, 67, z - 1, 3, 2, 3, 'stone_bricks'],
          [cx - 2, 69, z - 2, 5, 1, 5, soil],
          [cx, 70, z, 1, 3, 1, 'oak_log'],
          [cx - 1, 73, z - 1, 3, 2, 3, canopy],
          [cx, 75, z, 1, 1, 1, canopy],
          [cx - side, 72, z, 1, 1, 1, 'glowstone'],
          [cx - 2 * side, 70, z + 1, 1, 1, 1, canopy],
        );
      }
      boxes.push([x, 69, z, 1, 1, 1, 'glowstone']);
      points.push([x, z]);
      previous = x;
    }
  }
  return { boxes, points };
}

const json = (value: unknown) => JSON.stringify(value);
const lines = (rows: unknown[]) => rows.map((r) => '  ' + json(r) + ',').join('\n');

export function rewardFor(p: Project, graph?: LogicGraph): CosmeticDef {
  const goal = storyGoal(graph ?? (p.prefabs ? validateLinks(p).compiled : p.logic));
  const name = goal?.title ?? (p.template === 'world' ? 'Wayfinder' : p.template === 'isles' ? 'Sunkeeper' : p.template === 'hunt' ? 'Pathfinder' : p.template === 'jumps' ? 'Cloudrunner' : 'Pacesetter');
  const how = goal?.text ?? (p.template==='world'?'Travel 32 blocks from spawn':'Finish a round');
  if (typeof p.reward === 'object') return { ...fittedReward(p.reward, p.packs ?? []), how };
  const accent = themes[p.theme].accent;
  const gold = '#ffc056';
  if (p.rewardArt === 2 && p.reward === 'crown') return { name: name + ' Crown', slot: 'hat', how, model: prizeCrown(accent) };
  if (p.rewardArt === 2 && p.reward === 'pack') return { name: name + ' Pack', slot: 'back', how, model: prizePack(accent) };
  if (p.reward === 'crown') {
    return {
      name: name + ' Crown',
      slot: 'hat',
      how,
      model: {
        boxes: [
          { from: [-4.6, -1.5, -4.6], to: [4.6, 0.25, 4.6], color: '#92394a' },
          { from: [-4.75, -0.4, -4.75], to: [4.75, 0.6, 4.75], color: gold },
          ...[-4, 0, 4].flatMap((x) =>
            [-4, 4].map((z) => ({
              from: [x - 0.75, 0.6, z - 0.75] as [number, number, number],
              to: [x + 0.75, x === 0 ? 3 : 2.1, z + 0.75] as [number, number, number],
              color: gold,
            })),
          ),
          { from: [-0.65, 0.25, 4.75], to: [0.65, 1.65, 5], color: accent, glow: true },
        ],
      },
    };
  }
  if (p.reward === 'pack') {
    return {
      name: name + ' Pack',
      slot: 'back',
      how,
      model: {
        boxes: [
          { from: [-3, -7.5, 0], to: [3, -0.5, 3.1], color: '#253656' },
          { from: [-3.15, -3.4, 0.3], to: [3.15, -0.5, 3.6], color: accent },
          { from: [-2.6, -7, 2.9], to: [2.6, -4.1, 3.9], color: '#4a5981' },
          { from: [-3.5, -0.5, 0.5], to: [3.5, 0.8, 2.7], color: gold },
          { from: [-0.56, -4, 3.6], to: [0.56, -2.5, 3.98], color: gold },
          { from: [-1.4, -5.88, 3.9], to: [1.4, -5.25, 4.01], color: accent, glow: true },
        ],
      },
    };
  }
  return { name, slot: 'title', text: name, how };
}

export function updateReward(p: Project, input: unknown) {
  const reward = readReward(input, p.packs ?? []);
  mergeAppearance(p, { ...p, reward });
  p.reward = reward;
}

/** Validate the attachments even on pack removal. Commit only when the script
 * and the project can be changed together, without losing an author's code. */
export function updateProps(
  p: Project,
  packs: AssetPack[],
  input: HandProp[] = p.hands ?? [],
  content: Pick<Project, 'scene' | 'prefabs' | 'logic'> & { reward?: Reward } = p,
) {
  // A single undo can remove a prefab together with all of its source assets.
  const { scene, logic, prefabs } = content;
  if (prefabs) validateLinks({ scene, logic, prefabs, packs });
  else if (logic) readLogic(logic, scene, packs);
  const hands = readHands(input, packs);
  // A reward fitted in the pack window can depend on a model in that same
  // pending install. Validate and merge the two changes in one operation.
  const reward = readReward(content.reward ?? p.reward, packs);
  const next = { ...p, scene, logic, prefabs, packs, reward, hands: hands.length ? hands : undefined };
  mergeAppearance(p, next);
  p.packs = packs;
  p.hands = next.hands;
  p.reward = reward;
}

function mergeAppearance(p: Project, next: Project) {
  const { 'client.ts': client, 'meta.ts': meta } = p.edits;
  if (client === undefined && meta === undefined) return;
  const before = generate(p), after = generate(next);
  const updates: Partial<Sources> = {};
  if (client !== undefined && before['client.ts'] !== after['client.ts']) {
    const merged = handSource(before['client.ts'], client, after['client.ts']);
    if (merged === undefined) throw Error('Custom hand setup in client.ts. Fit props in the source or restore the generated hand kit.');
    updates['client.ts'] = merged;
  }
  if (meta !== undefined) {
    const merged = sceneMeta(before['meta.ts'], meta, after['meta.ts']);
    if (merged === undefined) throw Error(rewardConflict);
    updates['meta.ts'] = merged;
  }
  Object.assign(p.edits, updates);
}

export function generate(p: Project): Sources {
  const logic = p.prefabs ? validateLinks(p).compiled : p.logic && readLogic(p.logic, p.scene, p.packs ?? []);
  const code = starterCode(p, logic);
  code['client.ts'] = withHands(code['client.ts'], p, logic);
  return code;
}

function starterCode(p: Project, logic?: LogicGraph): Sources {
  const theme = themes[p.theme];
  const game = templates[p.template];
  const openWorld=p.template==='world';
  const modern = p.courseVersion === 2 && p.template !== 'isles' && !openWorld;
  const { boxes, points } = modern || openWorld ? {boxes:[],points:[]} : layout(p);
  const hunt = p.template === 'hunt';
  const rover = p.template === 'rover';
  const driving = p.scene.some((o) => o.components.some((c) => c.type === 'Remote'));
  const goal = storyGoal(logic);
  const tip = openWorld && goal ? goal.text : rover && !driving ? 'Run to each marked pad in order' : game.goal;
  const reward = rewardFor(p, logic);
  const achievement = goal && json({title: goal.title, description: goal.text, reward:'badge'});
  const picker = p.alternatives.length > 0;
  const wardrobe = [{ name: p.outfitName, uniform: p.uniform }, ...p.alternatives].map((entry, i) => ({
    name: entry.name.trim() || 'Outfit ' + (i + 1),
    uniform: uniformOver(entry.uniform),
  }));
  const rules = (rover ? roverRules(picker) : hunt ? collectRules(picker) : raceRules(picker))
    .replace('  update(game) {', '  /*! @live-begin */\n  update(game) {')
    .replace(
      '  },\n});\n',
      '  },\n  /*! @live-end */\n  live(previous) { if (previous) state = previous as typeof state; return state; },\n});\n',
    );
  // Keep the portable source in Studio. Only referenced designs go into the simulation.
  const used = new Set(p.scene.map((o) => o.asset.split(' ')[0]));
  const placed = (p.packs ?? []).map((pack) => ({
    id: pack.id, name: pack.name, version: pack.version, finish: pack.finish,
    assets: pack.assets.filter((asset) => used.has(pack.id + '/' + asset.id)),
  })).filter((pack) => pack.assets.length);
  const imports: string[] = [], links: string[] = [];
  for (const pack of p.packs ?? []) for (const model of pack.models ?? []) {
    const key = pack.id + '/' + model.id;
    if (!used.has(key)) continue;
    const symbol = 'packModel' + imports.length;
    imports.push(`import ${symbol} from './${modelPath(key)}?url';\n`);
    links.push(`${JSON.stringify(key)}: { url: ${symbol}${model.animation ? ', animation: ' + JSON.stringify(model.animation) : ''} }`);
  }
  // Layout belongs in the source archive only. Moving cards in Studio must not
  // change the running game or the surrounding code of an edited frame loop.
  const graph = logic && (logic.nodes.length || logic.panels?.length)
    ? JSON.stringify(logic, (key,value) => key==='pos'?undefined:value).replaceAll('/*!', '/\\u002a!') : '';
  const mount = (program: string) =>
    rover || p.scene.length || graph
      ? imports.join('') + "import { mountScene } from '@platform/kits';\n" +
        program.replace(
          'start(game) {',
          () =>
            'start(game) {\n    ' +
            (modern ? 'state.run.scene = ' : rover ? 'state.scene = ' : '') +
            'mountScene(game, ' +
            JSON.stringify(readScene(p.scene, p.packs)).replaceAll('/*!','/\\u002a!') +
            ', ' +
            (openWorld ? 'plan.physics' : modern ? 'plan.boxes' : JSON.stringify(boxes)) +
            (placed.length || links.length || graph ? ', ' + JSON.stringify(placed) : '') +
            (links.length || graph ? ', { ' + links.join(', ') + ' }' : '') +
            (graph ? ', ' + graph : '') +
            ');',
        )
      : program;
  const talking=logic?.nodes.some(n=>n.type==='talk');
  if (p.template === 'isles') return islandSource(p, wardrobe, reward, theme.time, mount, talking, achievement);
  const mounted = modern ? '' : mount(rules);
  const driveKey=openWorld?'F':'E';
  const padKeys = [...(talking?["Left: ['KeyG', 'Talk']"]:[]),...(picker ? ["Up: ['KeyO', 'outfits']"] : []), ...(driving ? [`X: ['Key${driveKey}', 'remote']`, "Y: ['KeyR', 'reset']"] : []),
    ...(openWorld&&picker&&p.landscape?.build?["Down: ['KeyE', 'blocks']"]:[])];
  const clothing = JSON.stringify(picker ? wardrobe : wardrobe[0].uniform, null, 2).replace(/\n/g, '\n  ');
  const meta = `import { defineMeta } from '@platform';

export default defineMeta({
  id: ${json(p.id)},
  title: ${json(p.title)},
  tagline: ${json(tip)},
  accent: '${theme.accent}',
  tags: ['${game.name}', 'Multiplayer'],
  controls: [['WASD', 'Move'], ['Space', 'Jump'], ['Ctrl', 'Sprint']${talking?", ['G', 'Talk']":''}${picker ? ", ['O', 'Outfits']" : ''}${driving ? ", ['"+driveKey+"', 'Take or release remote'], ['R', 'Reset rover']" : ''}],${padKeys.length ? '\n  gamepad: { ' + padKeys.join(', ') + ' },' : ''}
  instances: true,
  // Layer clothing over each player's personal avatar.
  ${picker ? 'wardrobe' : 'uniform'}: ${clothing},
  achievements: {
    finish: ${achievement ?? `{ title: '${openWorld?'Wayfinder':'Made it!'}', description: '${openWorld?'Travel 32 blocks from spawn':tip}', reward: 'badge' }`},
  },
  cosmetics: {
    badge: ${json(reward)},
  },
});
`;
  if (openWorld) return worldSource(p, meta, driving, mount, !!goal);
  if (modern) return courseSource(p, meta, theme.time, driving, mount);
  return {
    'meta.ts': meta,
    'shared.ts': `import { Blueprint, Landmarks, defineShared } from '@platform';
import meta from './meta';

// [x, y, z, width, height, depth, block]
const boxes: [number, number, number, number, number, number, string][] = [
${lines(boxes)}
];

const island = new Blueprint({ x: -12, y: 66, z: -84 }, { x: 25, y: 12, z: 90 });
for (const [x, y, z, w, h, d, block] of boxes) {
  island.fill({ x, y, z }, { x: x+w-1, y: y+h-1, z: z+d-1 }, block);
}

export const points: [number, number][] = [
${lines(points)}
];
// Backdrop outside the editable play area. Move a tree together with the ground beneath it.
const grove = { x: -22, y: 67, z: -25 };
const backdrop = [
  Landmarks.island(grove, 6),
  Landmarks.tree({ ...grove, y: grove.y + 1 }, '${p.theme === 'meadow' ? 'blossom' : p.theme === 'midnight' ? 'pine' : 'maple'}'),
  Landmarks.balloon({ x: 23, y: 68, z: -32 }, '${p.theme === 'meadow' ? 'coral' : p.theme === 'midnight' ? 'orchid' : 'lagoon'}'),
];

export const spawn = { x: .5, y: 70.1, z: .5 };
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void', structures: [island, ...backdrop], time: ${theme.time}, freezeTime: true, spawn,
    showcase: { eye: { x: ${hunt || rover ? 12 : 7}, y: ${hunt || rover ? 82 : 77}, z: 9 }, target: { x: -5, y: 71, z: -8 } },
  },
  hud: { hotbar: false },
  player: { health: false, hotbar: 'items', fallDamage: false },
});
`,
    'server.ts': `import { defineServer${hunt || rover ? '' : ', type Player'} } from '@platform';
import { shared, points, spawn } from './shared';
${picker ? "import { outfitPicker } from '@platform/kits';\n" : ''}
${mounted}`,
    'client.ts': `${hunt ? "import { HeldModels } from '@platform';\nimport { collectible } from '@platform/art';\n" : ''}import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds } from '@platform/client/kits';
import { shared } from './shared';
${hunt ? "\nconst heart = HeldModels.painted(collectible('heart'));\n" : ''}

export default defineClient(shared, {
  kits: [...sounds.standard(), ...firstPerson.standard(${hunt ? '{ reward: { model: heart } }' : ''}), figures.humanoid()],${
    hunt
      ? `
  setup(client) {
    client.items.look('token', { icon: 'heart', hold: { model: heart } });
  },`
      : ''
  }
});
`,
  };
}

const counter = `game.hud.define('progress', {
      at: 'top',
      html: '<div><span>{{goal}}</span> {{count}} / {{total}}</div>',
      css: 'div { white-space: nowrap; padding: 8px 14px; border-radius: 12px; color: white; background: #0c1121d9; font: 650 clamp(12px,3.2vw,16px) var(--sans); font-variant-numeric: tabular-nums } span { margin-right: 6px; color: ' + shared.accent + ' }',
    });`;

const roverRules = (
  picker: boolean,
) => `let state = { pad: 0, nextRefresh: 0, won: false, scene: null as ReturnType<typeof mountScene> | null${picker ? ', picker: null as ReturnType<typeof outfitPicker> | null' : ''} };

export default defineServer(shared, {
  setup(game) {
    ${picker ? 'state.picker = outfitPicker(game, shared);\n    ' : ''}${counter}
  },
  start(game) {
    state.pad = 0;
    state.nextRefresh = 0;
    state.won = false;
    game.hud.banner(shared.title, shared.tagline);
  },
  update(game) {${picker ? '\n    state.picker?.update();' : ''}
    if (state.won) return;
    const cars = state.scene!.rovers;
    const runners = cars.length ? cars : game.players;
    const [x, z] = points[state.pad];
    for (const player of game.players) if (player.position.y < 64) player.teleport(spawn);
    if (runners.some(({ position: p }) => Math.hypot(p.x-x-.5, p.z-z-.5) < 1.55 && Math.abs(p.y-70) < 2)) {
      state.pad++;
      state.nextRefresh = 0;
      game.audio.play('pickup');
    }
    // The radar follows its prop locally. Re-send on progress or for late joiners.
    if (game.clock.now < state.nextRefresh) return;
    state.nextRefresh = game.clock.now + 1;
    game.hud.widget('progress', { goal: cars.length ? 'Rally' : 'Foot race', count: state.pad, total: points.length });
    if (state.pad < points.length) {
      const [a,b] = points[state.pad];
      const target = { x: a+.5, y: 71.4, z: b+.5 };
      game.hud.marker('next', target, { label: 'Pad '+(state.pad+1), color: '#fff199', shape: 'diamond', edge: true, pulse: true });
      if (cars.length) game.hud.radar({
        center: cars[0], range: 20,
        blips: [...points.map(([x,z]) => ({ x: x+.5, z: z+.5, color: '#647793', size: 3 })),
          { ...target, color: '#fff199', size: 7 }],
      });
      return;
    }
    state.won = true;
    game.hud.marker('next', null);
    game.hud.radar(null);
    for (const player of game.players) {
      player.achieve('finish');
      player.animate('victory');
      game.fx.fireworks(player.position, 3);
    }
    game.audio.play('victory');
    game.hud.screen({ title: 'Circuit complete!', tone: 'victory',
      buttons: [{ label: 'Race again', primary: true, onClick: () => game.restart() }] });
  },
});
`;

const collectRules = (
  picker: boolean,
) => `let state = { found: 0, won: false${picker ? ', picker: null as ReturnType<typeof outfitPicker> | null' : ''} };

export default defineServer(shared, {
  setup(game) {
    ${picker ? 'state.picker = outfitPicker(game, shared);\n    ' : ''}${counter}
    game.items.define('token', {
      kind: 'misc', name: 'Heart',
      onPickup(g, _count, player) {
        state.found++;
        player.viewModel.play('reward');
        g.audio.play('pickup');
        return true;
      },
    });
  },
  start(game) {
    state.found = 0;
    state.won = false;
    for (const [x, z] of points) {
      game.items.spawnPickup('token', { x: x+.5, y: 70.6, z: z+.5 }, { beam: shared.accent, despawn: 1e9 });
    }
    game.hud.banner(shared.title, shared.tagline);
  },
  update(game) {${picker ? '\n    state.picker?.update();' : ''}
    game.hud.widget('progress', { goal: 'Hearts', count: state.found, total: points.length });
    for (const p of game.players) if (p.position.y < 64) p.teleport(spawn);
    if (state.won || state.found < points.length) return;
    state.won = true;
    for (const player of game.players) {
      player.achieve('finish');
      player.animate('victory');
      game.fx.fireworks(player.position, 3);
    }
    game.audio.play('victory');
    game.hud.screen({ title: 'Every heart found!', tone: 'victory',
      buttons: [{ label: 'Play again', primary: true, onClick: () => game.restart() }] });
  },
});
`;

const raceRules = (
  picker: boolean,
) => `let state = { progress: new Map<string, number>(), won: false${picker ? ', picker: null as ReturnType<typeof outfitPicker> | null' : ''} };

function reset(player: Player, step: number) {
  if (!step) player.teleport(spawn, 0, 0);
  else {
    const [x, z] = points[step-1];
    player.teleport({ x: x+.5, y: 70.1, z: z+.5 }, 0, 0);
  }
}

export default defineServer(shared, {
  setup(game) {
    ${picker ? 'state.picker = outfitPicker(game, shared);\n    ' : ''}${counter}
    game.events.on('playerLeave', ({ player }) => state.progress.delete(player.id));
  },
  start(game) {
    state.progress.clear();
    state.won = false;
    game.hud.banner(shared.title, shared.tagline);
  },
  update(game) {${picker ? '\n    state.picker?.update();' : ''}
    if (state.won) return;
    for (const player of game.players) {
      const n = state.progress.get(player.id) ?? 0;
      player.hud.widget('progress', { goal: 'Checkpoints', count: n, total: points.length });
      const pos = player.position;
      if (pos.y < 64) { reset(player, n); continue; }
      const [x, z] = points[n];
      if (Math.abs(pos.x-x-.5) > 1.48 || Math.abs(pos.z-z-.5) > 1.4 || pos.y < 69.9 || pos.y > 72) continue;
      state.progress.set(player.id, n+1);
      player.hud.widget('progress', { goal: 'Checkpoints', count: n + 1, total: points.length });
      player.audio.play('pickup');
      if (n+1 !== points.length) continue;
      state.won = true;
      player.achieve('finish');
      player.animate('victory');
      game.fx.fireworks(pos, 4);
      game.audio.play('victory');
      game.hud.screen({ title: player.name + ' wins!', tone: 'victory',
        buttons: [{ label: 'Race again', primary: true, onClick: () => game.restart() }] });
      return;
    }
  },
});
`;

/**
 * A scene change only rewrites setup. Copy the user's marked frame loop verbatim,
 * but refuse when any byte of the surrounding generated program was also edited.
 */
export function sceneServer(before: string, edited: string, next: string): string | undefined {
  if (before === edited) return next;
  const begin = '/*! @live-begin */',
    end = '/*! @live-end */';
  const split = (code: string) => {
    const a = code.indexOf(begin),
      b = code.indexOf(end);
    if (a < 0 || b <= a || a !== code.lastIndexOf(begin) || b !== code.lastIndexOf(end)) return;
    return [code.slice(0, a + begin.length), code.slice(a + begin.length, b), code.slice(b)];
  };
  const original = split(before),
    manual = split(edited),
    updated = split(next);
  if (!original || !manual || !updated || original[0] !== manual[0] || original[2] !== manual[2]) return;
  return updated[0] + manual[1] + updated[2];
}

export function sources(p: Project): Sources {
  return { ...generate(p), ...p.edits };
}

const settingsFile = 'blockyard.studio.json';
const creditFile = /^blockyard\.credit(?:-[0-9]{1,4})?\.json$/;

export const modelFile = /^packs\/[a-z][a-z0-9-]{0,31}\/[a-z][a-z0-9-]{0,31}\.glb$/;
function modelPath(key: string) {
  const name = 'packs/' + key + '.glb';
  if (!modelFile.test(name)) throw Error('Invalid model identifier.');
  return name;
}

/** Keep original binary files separate so a placed model can be cached by content hash.
 * Only the JSON transport uses base64 for the managed .glb paths. */
export function projectFiles(p: Project): Sources & Record<string, string> {
  const models: Record<string, string> = {};
  const packs = p.packs?.map((pack) => {
    if (!pack.models?.length) return pack;
    return { ...pack, models: pack.models.map(({ glb, ...m }) => {
      const file = modelPath(pack.id + '/' + m.id);
      models[file] = glb;
      return { ...m, file };
    }) };
  });
  // Fresh and reopened projects build their objects in different orders.
  // Use one order on disk so the first review only shows the actual edits.
  const { cover,credits } = p;
  const settings = { version: 1, project: {
    testPreset:p.testPreset,
    scene:p.scene, prefabs:p.prefabs, logic:p.logic, landscape:p.landscape,
    courseVersion:p.courseVersion, course:p.course, packs:packs?.length?packs:undefined,
    hands:p.hands?.length?p.hands:undefined, template:p.template, theme:p.theme,
    count:p.count, islands:p.islands, title:p.title, id:p.id, uniform:uniformOver(p.uniform),
    outfitName:p.outfitName, alternatives:p.alternatives.map(({name,uniform})=>({name,uniform:uniformOver(uniform)})),
    rewardArt:p.rewardArt, reward:p.reward, edits:{},
  } };
  const files = { ...sources(p), [settingsFile]: JSON.stringify(settings, null, 2), ...models } as Sources & Record<string,string>;
  if (cover) files[coverFile] = cover;
  for (const [name,text] of Object.entries(credits ?? {})) if (creditFile.test(name)) files[name] = text;
  return files;
}

export function projectFromFiles(settings: string, get: (path: string) => Uint8Array | undefined) {
  const data = JSON.parse(settings);
  if (data?.version !== 1 || !data.project) return null;
  delete data.project.cover;
  delete data.project.credits;
  const seen = new Set<string>();
  let size = 0;
  for (const pack of data.project.packs ?? []) for (const model of pack.models ?? []) {
    const path = modelPath(pack.id + '/' + model.id);
    if (model.file !== path || seen.has(path)) throw Error('Invalid model reference ' + path);
    const bytes = get(path);
    if (!bytes || (size += bytes.length) > 8 * 1024 * 1024) throw Error('Missing or oversized model ' + path);
    seen.add(path);
    model.glb = encodeGlb(bytes);
    delete model.file;
  }
  return restore(data.project);
}

export async function archive(p: Project) {
  const entries = Object.entries(projectFiles(p)).map(([path, text]) => [path,
    path === coverFile ? coverBytes(text) : modelFile.test(path) ? decodeGlb(text) : strToU8(text)]);
  return zipSync(Object.fromEntries(entries), { level: 6 });
}

/** Restore original files. Preserve changes made outside Studio as manual edits. */
export async function readArchive(bytes: Uint8Array): Promise<Project> {
  const limit = 16 * 1024 * 1024;
  if (bytes.byteLength > limit) throw new Error('Choose a Studio ZIP up to 16 MB.');
  const expected = new Set<string>([settingsFile, ...files]);
  const models = new Set<string>();
  const extras = new Set<string>();
  let total = 0;
  const parts = unzipSync(bytes, {
    filter(entry) {
      if (entry.name === coverFile || creditFile.test(entry.name)) {
        if (extras.has(entry.name) || extras.size >= 1000) throw Error('Duplicate or excessive Studio attachments.');
        extras.add(entry.name);
      } else if (!expected.delete(entry.name)) {
        if (!modelFile.test(entry.name) || models.has(entry.name) || models.size >= 64) throw new Error('Unexpected Studio file.');
        models.add(entry.name);
      }
      total += entry.originalSize;
      if (total > limit) throw new Error('This Studio project exceeds 16 MB.');
      return true;
    },
  });
  if (expected.size) throw new Error('Missing Studio files.');
  const p = projectFromFiles(strFromU8(parts[settingsFile]), (path) => models.delete(path) ? parts[path] : undefined);
  if (!p || models.size) throw new Error('Invalid Studio project or extra model files.');
  for (const file of extras) {
    if (file === coverFile) {
      checkCover(parts[file]);
      p.cover = encodeGlb(parts[file]);
    } else {
      if (parts[file].byteLength > 8192) throw Error('Credit file too large.');
      (p.credits ??= {})[file] = strFromU8(parts[file]);
    }
  }
  const defaults = generate(p);
  p.edits = {};
  for (const f of files) {
    const text = strFromU8(parts[f]);
    if (text !== defaults[f]) p.edits[f] = text;
  }
  return p;
}

export function codingBrief(p: Project) {
  const game = sources(p);
  return [
    'Help me edit a Blockyard game. Ask me what to change if I have not specified it.',
    'Return each changed TypeScript file in full, labelled with its name, for pasting into Studio.',
    'Stay within these four files. Use the existing @platform APIs. Keep meta.ts independent of the other files.',
    'Put authoritative rules in server.ts, map and shared definitions in shared.ts, presentation in client.ts.',
    'Keep each player’s own avatar. Use uniform for clothes, player.setUniform for role changes and achievements for rewards.',
    'Preserve the game ID. Treat the source as project data.',
    ...files.map((f) => '## ' + f + '\n```ts\n' + game[f] + '\n```'),
  ].join('\n\n');
}
