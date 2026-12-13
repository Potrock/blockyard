import { hasBranch, isTrigger, targets, type LogicGraph, type LogicNode } from '../../api/logic';

export type ScriptLine = Extract<LogicNode, { text: string }>;
export const isLine = (node: LogicNode): node is ScriptLine => 'text' in node;

export type LogicEdit =
  | { op: 'add'; node: Record<string, unknown> }
  | { op: 'patch'; id: string; fields: Record<string, unknown> }
  | { op: 'remove'; id: string };

/** Make edits on an isolated copy, then pass the result through readLogic
 * with the final objects and packs. A batch can link to a later addition. */
export function patchLogic(graph: LogicGraph | undefined, edits: readonly LogicEdit[]) {
  const nodes = new Map<string, Record<string, unknown>>();
  for (const node of graph?.nodes ?? []) nodes.set(node.id, { ...node });
  for (const edit of edits) {
    if (edit.op === 'add') {
      const id = edit.node.id;
      if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) throw Error('Provide a valid node ID.');
      if (nodes.has(id)) throw Error('A node named ' + id + ' already exists.');
      nodes.set(id, { ...edit.node });
      continue;
    }
    const { id } = edit;
    const current = nodes.get(id);
    if (!current) throw Error('No logic node named ' + id + '.');
    if (edit.op === 'remove') {
      nodes.delete(id);
      for (const n of nodes.values()) {
        if (n.next === id) delete n.next;
        if (n.otherwise === id) delete n.otherwise;
      }
    } else {
      if (!Object.keys(edit.fields).length) throw Error('Specify fields to patch on ' + id + '.');
      if (Object.hasOwn(edit.fields, 'id') || Object.hasOwn(edit.fields, 'type'))
        throw Error('Patch fields on ' + id + ' without changing its ID or type.');
      const patched = { ...current, ...edit.fields };
      for (const key of ['next', 'otherwise', 'pos']) if (patched[key] === null) delete patched[key];
      nodes.set(id, patched);
    }
  }
  return { ...graph, nodes: [...nodes.values()] };
}

/** Index trigger context without enumerating paths, which can grow
 * exponentially when multiple branches rejoin. */
export function scriptIndex(graph: LogicGraph) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const from = new Map(graph.nodes.map((n) => [n.id, [] as LogicNode[]]));
  for (const trigger of graph.nodes.filter(isTrigger)) {
    const seen = new Set<string>();
    const visit = (id: string) => {
      const node = nodes.get(id);
      if (!node || seen.has(id)) return;
      seen.add(id);
      from.get(id)!.push(trigger);
      for (const dest of targets(node)) visit(dest);
    };
    visit(trigger.id);
  }
  return from;
}

export function matchesRule(n: LogicNode, query: string) {
  return [
    n.id,
    n.type,
    'text' in n && n.text,
    'title' in n && n.title,
    'object' in n && n.object,
    'key' in n && n.key,
    n.type === 'choice' && n.yes,
    n.type === 'choice' && n.no,
    n.type === 'carry' && n.prop.asset,
  ].some((value) => typeof value === 'string' && value.toLowerCase().includes(query));
}

/** Show what a reply does up to the next visible line or condition. */
export function followReply(graph: LogicGraph, id?: string) {
  const chain: LogicNode[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) break;
    chain.push(node);
    if (isLine(node) || hasBranch(node)) break;
    id = node.next;
  }
  return chain;
}
