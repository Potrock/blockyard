import {
  ArrowUpFromDot,
  BetweenHorizontalEnd,
  CirclePlus,
  Clock3,
  DoorOpen,
  Equal,
  Eye,
  EyeOff,
  Flag,
  Footprints,
  GitFork,
  Hand,
  Medal,
  Package,
  PackageOpen,
  MapPin,
  MapPinOff,
  MessageCircle,
  MessageSquareText,
  PartyPopper,
  Sparkles,
  Volume2,
  type IconNode,
} from 'lucide';
import type { LogicKind, LogicNode } from '../../api/logic';

export const groups = {
  Events: '#68d7b5',
  Decisions: '#bc9bff',
  Counters: '#83b7ff',
  Feedback: '#f7c271',
  World: '#fd998a',
};
type Category = keyof typeof groups;
type Entry = { category: Category; name: string; icon: IconNode; hint: string };
function item(category: Category, icon: IconNode, name: string, hint: string): Entry {
  return { category, icon, name, hint };
}
export const catalog: Record<LogicKind, Entry> = {
  start: item('Events', Flag, 'On start', 'Run once for each player when they join or start a round.'),
  enter: item(
    'Events',
    Footprints,
    'On approach',
    'Run when a player enters the area around an object. Leave and return to trigger it again.',
  ),
  talk: item('Events',MessageCircle,'On talk','When a player chooses Talk near a visible character.'),
  collect: item('Events', Sparkles, 'On pickup', 'Run for the player who collects this object.'),
  choice: item(
    'Decisions',
    MessageCircle,
    'Ask a question',
    'Invite a player to choose between two paths. Closing the question ends this sequence.',
  ),
  check: item('Decisions', GitFork, 'Check counter', 'Follow Yes if the counter meets the minimum. Otherwise follow No.'),
  delay: item('Decisions', Clock3, 'Wait', 'Pause this sequence for a few seconds. The rest of the game continues.'),
  add: item('Counters', CirclePlus, 'Add to counter', 'Add to the current value. A negative amount takes points away.'),
  set: item('Counters', Equal, 'Set counter', 'Replace the current value with a specific number.'),
  toast: item('Feedback', MessageSquareText, 'Show hint', 'Show a short message to the player.'),
  banner: item('Feedback', BetweenHorizontalEnd, 'Show banner', 'Announce a milestone with a title and message.'),
  sound: item('Feedback', Volume2, 'Play sound', 'Play a sound at the player’s position. Nearby players can hear it too.'),
  celebrate: item('Feedback', PartyPopper, 'Celebrate', 'Launch fireworks above the player.'),
  award: item('Feedback', Medal, 'Grant reward', 'Give this player the game’s achievement and Locker reward. This sets the open world goal. Other templates also keep their normal finish.'),
  carry: item('World', Package, 'Carry prop', 'Show a fitted prop to this player in first person. It stays until put away or the next round. Inventory is unchanged.'),
  stow: item('World', PackageOpen, 'Put away', 'Clear this player’s temporary prop and restore the usual accessory on that hand.'),
  mark: item('World', MapPin, 'Mark object', 'Show a waypoint to this player. This replaces their previous rule marker.'),
  clear: item('World', MapPinOff, 'Clear marker', 'Remove this player’s current rule marker.'),
  hide: item('World', EyeOff, 'Hide prop', 'Hide a decoration for this player only. Other players can still see it.'),
  show: item('World', Eye, 'Show prop', 'Restore this player’s view of a hidden decoration.'),
  open: item(
    'World',
    DoorOpen,
    'Open gate',
    'Open every latch on the same channel. Add a Latch component to a scene object to make a gate.',
  ),
  wave: item('World', Hand, 'Wave', 'Have a character wave to nearby players.'),
  warp: item('World', ArrowUpFromDot, 'Teleport', 'Move the player to the object’s original position. Leave room for a safe landing.'),
};
export const kinds = Object.keys(catalog) as LogicKind[];
export function detail(n: LogicNode) {
  switch (n.type) {
    case 'start':
      return 'Every player · each round';
    case 'talk':
    case 'enter':
      return n.object + ' · ' + n.range + ' blocks';
    case 'collect':
    case 'wave':
    case 'warp':
    case 'hide':
    case 'show':
    case 'mark':
      return n.object;
    case 'choice':
    case 'award':
    case 'banner':
      return n.title + ' · ' + n.text;
    case 'add':
      return n.key + (n.value < 0 ? ' − ' : ' + ') + Math.abs(n.value);
    case 'set':
      return n.key + ' = ' + n.value;
    case 'check':
      return n.key + ' ≥ ' + n.value;
    case 'toast':
      return n.text;
    case 'sound':
      return n.sound;
    case 'celebrate':
      return 'Fireworks';
    case 'clear':
      return 'Current waypoint';
    case 'carry':
      return n.prop.hand + ' · ' + n.prop.asset;
    case 'stow':
      return n.hand === 'left' ? 'Left hand' : 'Right hand';
    case 'open':
      return 'Channel ' + n.channel + ' · ' + n.seconds + ' s';
    case 'delay':
      return n.seconds + ' s';
  }
}
