// Abgleich mit dem offenen Register „Open Audio Stack“ (freie Plug-ins).
import { idVendor, normalize } from './plugins.js';

export const REGISTRY_URL = 'https://open-audio-stack.github.io/open-audio-stack-registry/plugins/index.json';

/** Kürzt das Register auf Mac-Plug-ins und die Felder, die wir anzeigen. */
export function slimRegistry(raw) {
  const out = [];
  for (const [slug, pkg] of Object.entries(raw)) {
    const v = pkg?.versions?.[pkg.version];
    if (!v || !Array.isArray(v.files)) continue;
    if (!v.files.some((f) => f.systems?.some((s) => s.type === 'mac'))) continue;
    if (!/^https:\/\//.test(v.url ?? '')) continue;
    out.push({ slug, name: String(v.name), author: String(v.author ?? ''), version: String(pkg.version), description: String(v.description ?? ''), type: String(v.type ?? ''), tags: (v.tags ?? []).map(String), license: String(v.license ?? ''), url: v.url });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Größer als 0, wenn a neuer ist. null, wenn sich die Angaben nicht vergleichen lassen. */
export function compareVersions(a, b) {
  const parts = (v) => String(v).match(/^v?(\d+(?:\.\d+)*)/)?.[1].split('.').map(Number);
  const x = parts(a);
  const y = parts(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const related = (a, b) => a.length > 3 && b.length > 3 && (a.includes(b) || b.includes(a));

/** Findet den Registereintrag; Name und Hersteller müssen beide passen. */
export function findInCatalog(group, catalog) {
  const names = new Set([normalize(group.name), ...group.items.flatMap((p) => p.components.map((c) => normalize(c.name.split(':').pop())))]);
  const makers = [group.vendor, ...group.items.map((p) => idVendor(p.bundleId))].map(normalize);
  return catalog.find((e) => names.has(normalize(e.name)) && [e.author, e.slug.split('/')[0]].map(normalize).some((m) => makers.some((x) => related(m, x)))) ?? null;
}

/** Aktive Dateien einer Gruppe, die älter als der Registereintrag sind. */
export function outdated(group, entry) {
  return group.items.filter((p) => p.enabled && p.version && compareVersions(entry.version, p.version) > 0);
}
