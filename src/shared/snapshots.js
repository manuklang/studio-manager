// Stände der Plug-in-Sammlung festhalten und vergleichen.
import { groupKey } from './plugins.js';

export const toSnapshot = (plugins, name, host, auto = false) => ({
  kind: 'studio-manager-snapshot', name, host, auto, created: new Date().toISOString(),
  plugins: plugins.map(({ name, vendor, format, version, bundleId, enabled }) => ({ name, vendor, format, version, bundleId, enabled })),
});

/** Prüft eine fremde Datei und übernimmt nur bekannte Felder. */
export function readSnapshot(raw) {
  if (raw?.kind !== 'studio-manager-snapshot' || !Array.isArray(raw.plugins)) throw new Error('Das ist kein Stand aus Studio Manager.');
  const str = (v) => String(v ?? '').slice(0, 500);
  return {
    kind: raw.kind, name: str(raw.name) || 'Importierter Stand', host: str(raw.host), auto: false,
    created: Number.isNaN(Date.parse(raw.created)) ? new Date().toISOString() : new Date(raw.created).toISOString(),
    plugins: raw.plugins.map((p) => ({ name: str(p?.name), vendor: str(p?.vendor), format: str(p?.format), version: str(p?.version), bundleId: str(p?.bundleId), enabled: p?.enabled !== false })),
  };
}

function index(plugins) {
  const map = new Map();
  for (const p of plugins) {
    const key = `${groupKey(p)}|${p.format}`;
    const entry = map.get(key) ?? { name: p.name, format: p.format, states: [] };
    entry.states.push(`${p.version || 'ohne Version'}${p.enabled ? '' : ' (aus)'}`);
    map.set(key, entry);
  }
  for (const entry of map.values()) entry.state = entry.states.sort().join(', ');
  return map;
}

/** Was sich von `before` nach `after` geändert hat. */
export function diffPlugins(before, after) {
  const a = index(before);
  const b = index(after);
  const out = [];
  for (const [key, old] of a) {
    const now = b.get(key);
    if (!now) out.push({ type: 'removed', name: old.name, format: old.format, before: old.state, after: '' });
    else if (now.state !== old.state) out.push({ type: 'changed', name: now.name, format: now.format, before: old.state, after: now.state });
  }
  for (const [key, now] of b) if (!a.has(key)) out.push({ type: 'added', name: now.name, format: now.format, before: '', after: now.state });
  return out.sort((x, y) => x.name.localeCompare(y.name, 'de') || x.format.localeCompare(y.format));
}
