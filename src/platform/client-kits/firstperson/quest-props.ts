import type { Client, ClientKit, Node, ViewModel } from '@platform/client';
import { handMotion } from '@platform/client';
import { Euler, Quat } from '@platform/client/math';
import { carryTurn, parcelOrigin } from '../figures/carry';
import { HandAttachment, fitProp, orient, type AttachmentOptions } from './attachment';

type Side = 'left' | 'right';

export interface QuestProp {
  /** IDs of the Carry actions that use this fit. Omit for the usual accessory. */
  ids?: readonly string[];
  /** Show this default on player avatars. Quest props use the Carry rule. */
  share?: boolean;
  model: ViewModel;
  options: AttachmentOptions & { hand: Side };
}

/** Translate the camera-space fit to a wrist on the body rig. The model
 * faces -Z in first person and the figure faces +Z. Preserve the author's
 * offset, pivot and turns. No mesh is built until a player carries the key. */
export function fitAvatarProp(transform: Node, options: QuestProp['options']) {
  const { hand, mount: pose = 'wrist', angle } = options;
  fitProp(transform, options);
  const q = new Quat().setFromEuler(new Euler(0, Math.PI, 0));
  let turn: Quat | undefined;
  if (pose === 'support' || pose === 'handle' || pose === 'both') {
    // Tilt the whole wrist. Turning the artwork alone would cut through
    // the fingers. Retain the gentler forward tilt of an offered card.
    const grip = carryTurn(hand === 'left', pose !== 'handle');
    if (pose !== 'both' && angle?.some((n) => n !== 0)) {
      const tilt = new Quat().setFromEuler(orient(pose === 'support' ? [-0.55 * angle[0], angle[1], angle[2]] : angle));
      turn = q.clone().multiply(tilt).multiply(q.clone().invert()).multiply(grip);
    }
    q.premultiply(grip.clone().invert());
  }
  transform.quaternion.premultiply(q);
  transform.position.applyQuaternion(q);
  if (pose === 'support') {
    transform.position.y -= 0.123;
    transform.position.x += hand === 'left' ? -0.061 : 0.061;
  } else if (pose === 'both') transform.position.add(parcelOrigin(hand === 'left', options.span));
  else if (pose === 'handle') {
    transform.position.y += handMotion.HANDLE_PALM.y - 0.075;
    transform.position.z += handMotion.HANDLE_PALM.z + 0.012;
  }
  return { hand, pose, transform, turn, ...(options.span !== undefined ? { span: options.span } : {}) };
}

function avatarFit(client: Client, prop: QuestProp) {
  return { ...fitAvatarProp(client.view.node(), prop.options), model: prop.model };
}

/** Only public actions replace a shared default on other players' screens.
 * A private quest never broadcasts what a player is carrying. */
export function questProps(props: readonly QuestProp[]): ClientKit {
  const release: (() => void)[] = [];
  function slot(side: Side) {
    const variants = new Map<string, QuestProp>();
    let fallback: QuestProp | undefined;
    for (const prop of props) {
      if (prop.options.hand !== side) continue;
      if (!prop.ids) fallback = prop;
      else for (const id of prop.ids) variants.set(id, prop);
    }
    let wanted = fallback;
    let current: QuestProp | undefined;
    let active: HandAttachment | undefined;
    return {
      select(id: unknown) {
        wanted = (typeof id === 'string' && variants.get(id)) || fallback;
      },
      get mount() {
        return wanted?.options.mount ?? (wanted ? 'wrist' : undefined);
      },
      get selected() {
        return wanted !== fallback;
      },
      frame(client: Client, hidden: boolean) {
        const next = hidden ? undefined : wanted;
        if (current !== next) {
          active?.dispose();
          current = next;
          active = next && new HandAttachment(next.model, next.options);
          active?.setup(client);
        }
        active?.frame(client);
      },
      dispose() {
        active?.dispose();
        active = current = undefined;
        wanted = fallback;
      },
    };
  }
  const left = slot('left'),
    right = slot('right');
  return {
    name: 'questProps',
    setup(client) {
      if (client.figures?.handProp)
        for (const prop of props) {
          if (!prop.ids?.length) {
            if (prop.share) release.push(client.figures.handProp(null, avatarFit(client, prop)));
            continue;
          }
          const fit = avatarFit(client, prop);
          for (const id of prop.ids) release.push(client.figures.handProp(id, fit));
        }
      client.on('studio.hands', (data) => {
        if (!data || typeof data !== 'object') return;
        const pair = data as Record<string, unknown>;
        left.select(pair.left);
        right.select(pair.right);
      });
    },
    frame(client) {
      const hidden = handMotion.hiddenSlot(left.mount, right.mount, left.selected, right.selected);
      left.frame(client, hidden === 'left');
      right.frame(client, hidden === 'right');
    },
    dispose() {
      for (const unregister of release.splice(0)) unregister();
      left.dispose();
      right.dispose();
    },
  };
}
