export interface Listing {
  id: string;
  game: string;
  title: string;
  kind: 'pass' | 'cosmetic' | 'experience' | 'asset';
  price: number;
  owned: boolean;
  seller: string;
}
export interface Person {
  id: string;
  name: string;
}
export interface Party {
  matched: boolean;
  code: string;
  game: string;
  members: Person[];
  leader: string;
}
export interface CommunityState {
  self: Person;
  public: boolean;
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
  blocked: Person[];
  party?: Party;
  invited?: { game: string; from: Person };
  rooms: string[];
  queue?: string;
  credits: number;
  earnings: number;
  receipts: { item: string; price: number; download: boolean }[];
  market: Listing[];
  games: { id: string; cosmetics: string[] }[];
}
export interface VoiceState {
  iceServers?: RTCIceServer[];
  peers: Person[];
  messages: { from: string; description: RTCSessionDescriptionInit }[];
}
