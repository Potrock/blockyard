export type EditorLocation = { path: string; revision: string; line: number; column: number };
export type EditorPeer = { slot: number; name: string; cursor?: EditorLocation };
