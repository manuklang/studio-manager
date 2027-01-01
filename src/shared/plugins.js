// Fasst Formate desselben Plug-ins zusammen und findet Auffälligkeiten.

export const normalize = (s) => s.toLowerCase().replace(/\s*[(\[]?\b(vst3?|au|aax|clap|x64)\b[)\]]?\s*$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
export const idVendor = (id) => id.toLowerCase().split('.')[1] ?? '';

export const groupKey = (p) => `${normalize(p.name)}|${idVendor(p.bundleId)}`;

export function groupPlugins(plugins) {
  const groups = new Map();
  for (const p of plugins) {
    const key = groupKey(p);
    if (!groups.has(key)) groups.set(key, { key, name: p.name, vendor: '', items: [] });
    groups.get(key).items.push(p);
  }
  for (const g of groups.values()) {
    g.items.sort((a, b) => a.format.localeCompare(b.format) || a.path.localeCompare(b.path));
    g.vendor = (g.items.find((p) => p.components[0]?.name.includes(':')) ?? g.items.find((p) => p.format === 'VST3' && p.vendor) ?? g.items[0]).vendor;
    g.kind = g.items.find((p) => p.kind)?.kind ?? '';
    g.size = g.items.reduce((n, p) => n + p.size, 0);
    g.findings = findings(g.items);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
}

const SORTS = {
  name: (g) => g.name, vendor: (g) => g.vendor, size: (g) => -g.size, findings: (g) => -(g.findings.length + (g.old?.length ? 1 : 0)),
};
/** Sortiert nach Spalte; Größe und Auffälliges beginnen mit dem höchsten Wert. Gleichstand bleibt nach Namen geordnet. */
export function sortGroups(groups, key = 'name', reverse = false) {
  const value = SORTS[key] ?? SORTS.name;
  const compare = (x, y) => (typeof x === 'number' ? x - y : x.localeCompare(y, 'de', { sensitivity: 'base' }));
  return [...groups].sort((a, b) => (reverse ? -1 : 1) * compare(value(a), value(b)) || compare(a.name, b.name));
}

function findings(items) {
  const out = [];
  const active = items.filter((p) => p.enabled);
  const perFormat = Map.groupBy(active, (p) => p.format);
  const doubled = [...perFormat].filter(([, list]) => list.length > 1).map(([format]) => format);
  if (doubled.length) out.push({ type: 'duplicate', text: `Doppelt installiert: ${doubled.join(', ')}` });
  const versions = new Set(active.map((p) => p.version).filter(Boolean));
  if (versions.size > 1) out.push({ type: 'version', text: `Unterschiedliche Versionen: ${[...versions].join(' / ')}` });
  const intel = active.filter((p) => p.archs.length && !p.archs.includes('arm64')).map((p) => p.format);
  if (intel.length) out.push({ type: 'intel', text: `Nicht nativ für Apple-Chips: ${[...new Set(intel)].join(', ')}` });
  for (const p of items) if (p.problem) out.push({ type: 'broken', text: `${p.format}: ${p.problem}` });
  return out;
}

export function toCsv(plugins) {
  // Führende Formelzeichen entschärfen, damit Tabellenprogramme sie nicht ausführen.
  const cell = (v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replaceAll('"', '""')}"`;
  const rows = [['Name', 'Hersteller', 'Format', 'Version', 'Architektur', 'Aktiv', 'Größe (Bytes)', 'Bundle-ID', 'Pfad']];
  for (const p of plugins) rows.push([p.name, p.vendor, p.format, p.version, p.archs.join(' '), p.enabled ? 'ja' : 'nein', p.size, p.bundleId, p.path]);
  return '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
