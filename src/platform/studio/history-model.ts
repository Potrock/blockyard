/** The editor and MCP expose the same revision summaries and comparisons. */
export interface SavedVersion {
  revision: string;
  createdAt: number | null;
  author: 'owner' | 'collaborator' | 'unknown';
  action: 'create' | 'import' | 'edit' | 'restore' | 'checkpoint' | 'existing';
  build: 'staged' | 'passed' | 'failed';
  changed: number;
  examples: string[];
}

export interface VersionList {
  game: string;
  revision: string;
  versions: SavedVersion[];
  retainedBytes: number;
  maxBytes: number;
  maxVersions: number;
}

export interface FileChange {
  path: string;
  before: number | null;
  after: number | null;
}

export interface DiffLine {
  old: number | null;
  current: number | null;
  text: string;
}

export interface VersionDiff {
  revision: string;
  version: string;
  files: FileChange[];
  file?: {
    path: string;
    lines: DiffLine[];
    truncated: boolean;
    unavailable?: 'binary' | 'large' | 'line-endings';
  };
}
