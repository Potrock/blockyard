import { actorGestures, type OutfitPortrait } from '../api/actors';
import type { CharacterMesh } from '../character/build';
import { characterUrl, type CharacterLook } from '../character/look';
import { queueCharacter } from '../client/character-queue';
import { characterView } from './characterview';

interface Task {
  model: string;
  look: CharacterLook;
  pose: OutfitPortrait;
  visible: (() => boolean)[];
  promise: Promise<string>;
  finish: (url: string) => void;
}

// Only the picture depends on the pose. The geometry worker can share the
// same cached model across any number of angles, poses and item icons.
function settings(p?: OutfitPortrait): OutfitPortrait {
  return {
    pose: p?.pose && actorGestures.includes(p.pose) ? p.pose : undefined,
    time: typeof p?.time === 'number' && Number.isFinite(p.time) ? Math.min(60, Math.max(0, p.time)) : 0,
    yaw: typeof p?.yaw === 'number' && Number.isFinite(p.yaw) ? p.yaw % (Math.PI * 2) : 0.32,
  };
}

function pictureKey(model: string, p: OutfitPortrait) {
  return `${model}|${p.pose ?? ''}|${p.time}|${p.yaw}`;
}

/** Portraits stay local to the game. Build one at a time so that a large
 * wardrobe doesn't hold up gameplay models or read several GPU frames at once. */
export class OutfitPictures {
  private cache = new Map<string, string>();
  private pending = new Map<string, Task>();
  private frame = 0;

  request(look: CharacterLook, visible: () => boolean, portrait?: OutfitPortrait): string | Promise<string> {
    const pose = settings(portrait);
    const model = characterUrl(look);
    const key = pictureKey(model, pose);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const task = this.pending.get(key);
    if (task) {
      task.visible.push(visible);
      return task.promise;
    }
    if (this.pending.size >= 32) return '';
    let finish!: (url: string) => void;
    const promise = new Promise<string>((resolve) => {
      finish = resolve;
    });
    this.pending.set(key, { look, pose, model, visible: [visible], promise, finish });
    // Widgets attach just after their first binding pass.
    if (this.pending.size === 1) this.frame = requestAnimationFrame(() => this.next());
    return promise;
  }

  private next() {
    for (const [key, task] of this.pending) {
      if (!task.visible.some((test) => test())) {
        this.pending.delete(key);
        task.finish('');
        continue;
      }
      queueCharacter({
        url: task.model,
        portrait: true,
        current: () => this.pending.get(key) === task,
        ready: (body) => {
          this.frame = requestAnimationFrame(() => {
            this.pending.delete(key);
            try {
              task.finish(task.visible.some((test) => test()) ? this.draw(task.look, body ?? undefined, task.pose) : '');
            } catch {
              task.finish('');
            }
            this.next();
          });
        },
      });
      break;
    }
  }

  /** An item icon may need a synchronous result. Reuse it for later widgets. */
  draw(look: CharacterLook, body?: CharacterMesh, pose = settings()) {
    const key = pictureKey(characterUrl(look), pose);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const canvas = document.createElement('canvas');
    canvas.width = 172;
    canvas.height = 240;
    if (!characterView().draw(canvas, look, [], { ...pose, body })) return '';
    const url = canvas.toDataURL();
    if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, url);
    return url;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    for (const task of this.pending.values()) task.finish('');
    this.pending.clear();
    this.cache.clear();
  }
}
