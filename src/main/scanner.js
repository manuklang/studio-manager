// Liest installierte Audio-Plug-ins. Der Scan verändert nichts und lädt keinen Plug-in-Code.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse as parseXmlPlist } from 'plist';
import { parseBuffer } from 'bplist-parser';

const AUDIO_FORMATS = [
  ['AU', 'Components', '.component'],
  ['VST2', 'VST', '.vst'],
  ['VST3', 'VST3', '.vst3'],
  ['CLAP', 'CLAP', '.clap'],
];
const UNUSED = 'Plug-Ins (Unused)';

/** Alle Ordner, in denen macOS Plug-ins sucht, samt unserem Ablageort für deaktivierte. */
export function pluginRoots({ home, root = '/' }) {
  const roots = [];
  for (const [scope, base] of [['system', root], ['user', home]]) {
    const audio = path.join(base, 'Library/Audio');
    for (const [format, dir, ext] of AUDIO_FORMATS) {
      roots.push({ format, ext, scope, active: path.join(audio, 'Plug-Ins', dir), unused: path.join(audio, UNUSED, dir) });
    }
  }
  const avid = path.join(root, 'Library/Application Support/Avid/Audio');
  roots.push({ format: 'AAX', ext: '.aaxplugin', scope: 'system', active: path.join(avid, 'Plug-Ins'), unused: path.join(avid, UNUSED) });
  return roots;
}

export function parsePlist(buffer) {
  if (buffer.subarray(0, 6).toString('latin1') === 'bplist') return parseBuffer(buffer)[0];
  return parseXmlPlist(buffer.toString('utf8'));
}

const CPU = new Map([[7, 'i386'], [0x01000007, 'x86_64'], [0x0100000c, 'arm64'], [18, 'ppc']]);

/** Prozessorarchitekturen aus dem Mach-O-Kopf. */
export function machoArchs(buf) {
  if (buf.length < 8) return [];
  const magic = buf.readUInt32BE(0);
  const out = [];
  if (magic === 0xcafebabe || magic === 0xcafebabf) {
    const stride = magic === 0xcafebabe ? 20 : 32;
    const count = Math.min(buf.readUInt32BE(4), 16);
    for (let i = 0; i < count && 8 + i * stride + 4 <= buf.length; i++) out.push(CPU.get(buf.readUInt32BE(8 + i * stride)));
  } else if (magic === 0xcffaedfe || magic === 0xcefaedfe) {
    out.push(CPU.get(buf.readUInt32LE(4)));
  }
  return [...new Set(out.filter(Boolean))];
}

async function readHead(file, length = 1024) {
  const handle = await fs.open(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function folderSize(dir) {
  let total = 0;
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await folderSize(p);
    else if (entry.isFile()) total += (await fs.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

async function findBundles(dir, ext, errors, depth = 0) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code !== 'ENOENT') errors.push({ path: dir, message: e.message });
    return [];
  }
  const found = [];
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.name.toLowerCase().endsWith(ext)) found.push({ path: p, symlink: entry.isSymbolicLink() });
    else if (entry.isDirectory() && depth < 4) found.push(...await findBundles(p, ext, errors, depth + 1));
  }
  return found;
}

const AU_KINDS = { aumu: 'instrument', aufx: 'effect', aumf: 'effect', aumi: 'midi' };
const text = (v) => (v == null ? '' : String(v).trim());
const VENDOR_PREFIXES = new Set(['com', 'net', 'org', 'de', 'io', 'co', 'uk', 'fr', 'eu', 'se', 'jp', 'app', 'audio']);

function vendorId(bundleId) {
  return bundleId.split('.').find((part) => part && !VENDOR_PREFIXES.has(part.toLowerCase())) ?? '';
}

async function readPlugin(bundle, root, enabled) {
  const fileName = path.basename(bundle.path);
  const plugin = {
    path: bundle.path, format: root.format, scope: root.scope, enabled, symlink: bundle.symlink,
    name: fileName.slice(0, -root.ext.length), vendor: '', version: '', bundleId: '', archs: [], components: [], kind: '', size: 0, problem: '',
  };
  const contents = path.join(bundle.path, 'Contents');
  let info = null;
  try {
    info = parsePlist(await fs.readFile(path.join(contents, 'Info.plist')));
  } catch (e) {
    plugin.problem = e.code === 'ENOENT' ? 'Info.plist fehlt' : 'Info.plist ist nicht lesbar';
  }
  if (info) {
    plugin.bundleId = text(info.CFBundleIdentifier);
    plugin.version = text(info.CFBundleShortVersionString) || text(info.CFBundleVersion);
    plugin.components = (Array.isArray(info.AudioComponents) ? info.AudioComponents : []).map((c) => ({
      name: text(c.name), type: text(c.type), subtype: text(c.subtype), manufacturer: text(c.manufacturer),
    }));
    const auName = plugin.components[0]?.name ?? '';
    if (auName.includes(':')) plugin.vendor = auName.split(':')[0].trim();
    plugin.kind = AU_KINDS[plugin.components[0]?.type] ?? '';
    const binary = text(info.CFBundleExecutable) || plugin.name;
    try {
      plugin.archs = machoArchs(await readHead(path.join(contents, 'MacOS', path.basename(binary))));
    } catch {
      plugin.problem = 'Programmdatei fehlt';
    }
  }
  if (root.format === 'VST3') {
    for (const p of ['Resources/moduleinfo.json', 'moduleinfo.json']) {
      const raw = await fs.readFile(path.join(contents, p), 'utf8').catch(() => '');
      const vendor = raw.match(/"Vendor"\s*:\s*"([^"]+)"/);
      if (!vendor) continue;
      plugin.vendor = vendor[1].trim();
      const categories = raw.match(/"Sub Categories"\s*:\s*\[([^\]]*)\]/)?.[1] ?? '';
      plugin.kind = categories.includes('"Instrument"') ? 'instrument' : categories.includes('"Fx"') ? 'effect' : '';
      break;
    }
  }
  if (!plugin.vendor) plugin.vendor = vendorId(plugin.bundleId);
  plugin.size = await folderSize(bundle.path);
  return plugin;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

export async function scanPlugins(roots) {
  const errors = [];
  const jobs = [];
  for (const root of roots) {
    for (const enabled of [true, false]) {
      for (const bundle of await findBundles(enabled ? root.active : root.unused, root.ext, errors)) jobs.push({ bundle, root, enabled });
    }
  }
  const plugins = await mapLimit(jobs, 8, (j) => readPlugin(j.bundle, j.root, j.enabled));
  return { plugins, errors };
}

/** Zielpfad zum Ein- oder Ausschalten; die Ordnerstruktur darunter bleibt erhalten. */
export function togglePath(file, roots) {
  for (const root of roots) {
    for (const [from, to] of [[root.active, root.unused], [root.unused, root.active]]) {
      const rel = path.relative(from, file);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && file.toLowerCase().endsWith(root.ext)) return path.join(to, rel);
    }
  }
  throw new Error('Der Pfad liegt in keinem bekannten Plug-in-Ordner.');
}

const shellQuote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;

/** Shell-Befehl für geschützte Ordner. Bricht ab, falls das Ziel schon existiert. */
export function adminMoveCommand(from, to) {
  return `test ! -e ${shellQuote(to)} && mkdir -p ${shellQuote(path.dirname(to))} && mv -n ${shellQuote(from)} ${shellQuote(to)}`;
}

/** Verschiebt ein Plug-in. Braucht der Ordner Adminrechte, übernimmt `elevate`. */
export async function movePlugin(from, to, elevate) {
  const exists = await fs.lstat(to).then(() => true, () => false);
  if (exists) throw new Error(`Am Ziel liegt bereits ein Plug-in: ${to}`);
  try {
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.rename(from, to);
  } catch (e) {
    if (e.code !== 'EACCES' && e.code !== 'EPERM') throw e;
    await elevate(adminMoveCommand(from, to));
  }
}
