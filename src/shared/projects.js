// Liest, welche Plug-ins ein Projekt verwendet, und gleicht sie mit dem Mac ab.
import { normalize } from './plugins.js';

const unescapeXml = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, dec, hexa, name) => (name ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hexa, 16))));

/** Werte der direkten Kindelemente; gleichnamige Felder in Presets zählen nicht. */
function childValues(block) {
  const values = {};
  let depth = 0;
  for (const [, close, tag, attrs, self] of block.matchAll(/<(\/?)([\w.]+)((?:\s+[\w.:]+="[^"]*")*)\s*(\/?)>/g)) {
    if (close) { depth--; continue; }
    const value = attrs.match(/\sValue="([^"]*)"/);
    if (depth === 1 && value && !(tag in values)) values[tag] = unescapeXml(value[1]);
    if (!self) depth++;
  }
  return values;
}

const ABLETON = [['VstPluginInfo', 'VST2', 'PlugName'], ['Vst3PluginInfo', 'VST3', 'Name'], ['AuPluginInfo', 'AU', 'Name']];

/** Ableton-Live-Set als entpacktes XML. */
export function parseAbleton(xml) {
  const used = [];
  for (const [tag, format, nameTag] of ABLETON) {
    const end = `</${tag}>`;
    let pos = 0;
    while ((pos = xml.indexOf(`<${tag} `, pos)) >= 0) {
      const stop = xml.indexOf(end, pos);
      if (stop < 0) break;
      const values = childValues(xml.slice(pos, stop + end.length));
      if (values[nameTag]) used.push({ format, name: values[nameTag], vendor: values.Manufacturer ?? '', file: '' });
      pos = stop;
    }
  }
  return unique(used);
}

/** REAPER-Projekt (.rpp). */
export function parseReaper(source) {
  const used = [];
  const quoted = '(?:"([^"]*)"|\'([^\']*)\'|`([^`]*)`|(\\S+))';
  for (const m of source.matchAll(new RegExp(`^\\s*<(VST|AU|CLAP) ${quoted}(?: ${quoted})?`, 'gm'))) {
    const label = m[2] ?? m[3] ?? m[4] ?? m[5];
    const file = m[6] ?? m[7] ?? m[8] ?? m[9] ?? '';
    const format = m[1] === 'VST' ? (/^VST3/.test(label) || /\.vst3$/i.test(file) ? 'VST3' : 'VST2') : m[1];
    const clean = label.replace(/^(?:VST3?|AU|CLAP)i?: /, '').replace(/\s*\(\d+\s?(?:ch|out)\)$/, '');
    const [, name, vendor] = clean.match(/^(.*?)(?:\s+\(([^()]*(?:\([^()]*\))?[^()]*)\))?$/);
    used.push({ format, name, vendor: vendor ?? '', file: m[1] === 'VST' ? file.split(/[/\\]/).pop() : '' });
  }
  return unique(used);
}

const unique = (list) => [...new Map(list.map((p) => [`${p.format}|${p.name}|${p.file}`, p])).values()];

const stripVendor = (name, vendor) => { const n = normalize(name); const v = normalize(vendor); return v && n.startsWith(v) && n.length > v.length ? n.slice(v.length) : n; };

/**
 * status: ok | disabled | other (nur in anderem Format da) | missing
 * Verglichen wird über Dateiname und Anzeigenamen, nicht über interne Kennungen.
 */
export function checkProject(used, plugins) {
  const known = plugins.map((p) => ({
    plugin: p,
    file: p.path.split('/').pop().toLowerCase(),
    names: new Set([p.name, ...p.components.map((c) => c.name.split(':').pop())].flatMap((n) => [normalize(n), stripVendor(n, p.vendor)])),
  }));
  return used.map((u) => {
    const wanted = [normalize(u.name), stripVendor(u.name, u.vendor)];
    const hits = known.filter((k) => (u.file && k.file === u.file.toLowerCase()) || wanted.some((n) => n && k.names.has(n))).map((k) => k.plugin);
    const same = hits.filter((p) => p.format === u.format);
    const status = same.some((p) => p.enabled) ? 'ok' : same.length ? 'disabled' : hits.some((p) => p.enabled) ? 'other' : 'missing';
    return { ...u, status, paths: hits.map((p) => p.path), formats: [...new Set(hits.filter((p) => p.enabled).map((p) => p.format))] };
  });
}

/** Ordnet jeder Plug-in-Datei die Projekte zu, die sie (in irgendeinem Format) verwenden. */
export function projectUsage(projects, plugins) {
  const usage = new Map();
  for (const project of projects) {
    for (const file of new Set(checkProject(project.used, plugins).flatMap((u) => u.paths))) {
      if (!usage.has(file)) usage.set(file, []);
      usage.get(file).push(project.name);
    }
  }
  return usage;
}
