import type { packedPrefabs } from '../api/prefab';

type Info = ReturnType<typeof packedPrefabs>[number];

export function details(item: Info) {
  return [
    item.parts + (item.parts === 1 ? ' part' : ' parts'),
    item.actors ? item.actors + (item.actors === 1 ? ' character' : ' characters') : '',
    item.rules ? item.rules + (item.rules === 1 ? ' rule' : ' rules') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
