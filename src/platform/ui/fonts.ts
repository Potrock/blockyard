/** Standard faces come from the site, with the same names in published games
 * and in Studio. Other family and weight requests stay under creator control. */
const bundled: Record<string, readonly [number, number]> = {
  anton: [400, 400],
  silkscreen: [400, 700],
  inter: [100, 900],
  barlow: [400, 700],
  'barlow condensed': [300, 700],
  bungee: [400, 400],
  cinzel: [400, 900],
  oswald: [200, 700],
};

export function extraFonts(fonts: readonly string[]): string | null {
  const query = [];
  for (const f of fonts) {
    const [raw, spec] = f.split(':');
    const name = raw.trim();
    if (!name) continue;
    const family = name.toLowerCase();
    const range = Object.hasOwn(bundled, family) ? bundled[family] : null;
    const weights = /^\d{3}(;\d{3})*$/.test(spec ?? '') ? spec : '400;700';
    if (range && (!spec || weights.split(';').every(w => +w >= range[0] && +w <= range[1] &&
        (family !== 'silkscreen' || w === '400' || w === '700')))) continue;
    query.push(`family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@${weights}`);
  }
  return query.length ? `https://fonts.googleapis.com/css2?${query.join('&')}&display=swap` : null;
}
