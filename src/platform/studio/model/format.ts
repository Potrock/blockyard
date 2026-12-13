/** Keep a voxel, point or rotation on one row. JSON.stringify escapes line
 * breaks inside strings, so only its own whitespace can match here. */
export function modelSource(value: unknown) {
  return JSON.stringify(value, null, 2).replace(
    /\[\n((?: +(?:-?[\d.eE+-]+|"[^\n]*"),?\n){2,8}) +\]/g,
    (_, rows: string) => '[' + rows.trim().split(/\n +/).join(' ') + ']',
  );
}
