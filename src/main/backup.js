// Sicherung: eine .tar.gz-Datei je Lauf, gepackt mit dem tar des Systems. Zurückspielen ergänzt nur, was fehlt.
import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readSettings } from '../shared/settings.js';
import { readSnapshot } from '../shared/snapshots.js';
import { writeAtomic } from './stores.js';

const run = promisify(execFile);
const derive = promisify(scrypt);
const KIND = 'studio-manager-backup';
const NAME = /^Studio Manager (.+) (\d{4}-\d\d-\d\d) (\d\d)-(\d\d)-(\d\d)( automatisch)?\.tar\.gz$/;
const KEEP = 10;
const PERIOD = { day: 864e5, week: 7 * 864e5 };
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 2 ** 20 };

const tar = (...args) => run('tar', args, { env: { ...process.env, COPYFILE_DISABLE: '1' }, maxBuffer: 512e6 });
const readJson = (file) => fs.readFile(file, 'utf8').then(JSON.parse);
const exists = (file) => fs.access(file).then(() => true, () => false);

export async function seal(value, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await derive(password, salt, 32, COST), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}

export async function unseal(box, password) {
  const [salt, iv, tag, data] = ['salt', 'iv', 'tag', 'data'].map((key) => Buffer.from(String(box?.[key] ?? ''), 'base64'));
  try {
    const decipher = createDecipheriv('aes-256-gcm', await derive(password, salt, 32, COST), iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
  } catch { throw new Error('Das Passwort passt nicht zu den Lizenzen in dieser Sicherung.'); }
}

/** Alle echten Dateien unter `dir`, relativ dazu. Verknüpfungen bleiben außen vor. */
async function walk(dir, base = '') {
  const out = [];
  for (const entry of await fs.readdir(path.join(dir, base), { withFileTypes: true }).catch(() => [])) {
    const rel = path.join(base, entry.name);
    if (entry.isDirectory()) out.push(...await walk(dir, rel)); else if (entry.isFile()) out.push(rel);
  }
  return out;
}

export class Backups {
  #busy = false;
  #open = null;
  /** `audio` ist ~/Library/Audio; `crypto` verwahrt das Passwort im Schlüsselbund. */
  constructor({ dir, audio, host, library, snapshots, vault, crypto }) {
    Object.assign(this, { dir, audio, library, snapshots, vault, crypto, host: host.replace(/[/:\\]/g, '-').slice(0, 80) });
    this.configFile = path.join(dir, 'sicherung.json');
    this.projectFile = path.join(dir, 'projekte.json');
  }

  async #config() {
    const raw = await readJson(this.configFile).catch(() => ({}));
    return { folder: raw.folder ?? '', every: PERIOD[raw.every] ? raw.every : 'off', presets: raw.presets !== false, password: raw.password ?? '', last: raw.last ?? '' };
  }

  async configure({ folder, every, presets, password }) {
    const config = await this.#config();
    if (folder !== undefined) config.folder = String(folder);
    if (every !== undefined) config.every = PERIOD[every] ? every : 'off';
    if (presets !== undefined) config.presets = presets === true;
    if (password !== undefined) {
      if (password && !this.crypto.isEncryptionAvailable()) throw new Error('Der Schlüsselbund ist nicht verfügbar. Das Passwort wurde nicht gespeichert.');
      config.password = password ? this.crypto.encryptString(String(password)).toString('base64') : '';
    }
    await writeAtomic(this.configFile, JSON.stringify(config));
  }

  async state() {
    const { password, ...config } = await this.#config();
    const files = [];
    for (const name of config.folder ? await fs.readdir(config.folder).catch(() => []) : []) {
      const match = NAME.exec(name);
      if (!match) continue;
      const stat = await fs.stat(path.join(config.folder, name)).catch(() => null);
      if (stat) files.push({ name, host: match[1], created: `${match[2]}T${match[3]}:${match[4]}:${match[5]}`, auto: Boolean(match[6]), size: stat.size });
    }
    return { ...config, hasPassword: Boolean(password), reachable: !config.folder || await exists(config.folder), hasLicences: await exists(this.vault.path), files: files.sort((a, b) => b.created.localeCompare(a.created)) };
  }

  /** Nur Dateien aus dem gewählten Ordner, die wie eine Sicherung heißen. */
  async file(name) {
    if (!NAME.test(name) || path.basename(name) !== name) throw new Error('Unbekannte Sicherung.');
    return path.join((await this.#config()).folder, name);
  }

  /** Legt eine Sicherung an. Mit `auto` nur, wenn sie fällig ist; dann ist das Ergebnis sonst null. */
  async create(settings, auto = false) {
    const config = await this.#config();
    if (auto && (config.every === 'off' || !config.folder || this.#busy || Date.now() - (Date.parse(config.last) || 0) < PERIOD[config.every])) return null;
    if (!config.folder) throw new Error('Wähl zuerst einen Ordner für die Sicherungen.');
    if (!await exists(config.folder)) throw new Error('Der Ordner für die Sicherungen ist nicht erreichbar. Ist das Laufwerk angeschlossen?');
    if (this.#busy) throw new Error('Es läuft schon eine Sicherung.');
    this.#busy = true;
    const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-manager-'));
    const now = new Date();
    const stamp = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-');
    const name = `Studio Manager ${this.host} ${stamp}${auto ? ' automatisch' : ''}.tar.gz`;
    const partial = path.join(config.folder, `.${name}.teil`);
    try {
      const put = (file, value) => fs.writeFile(path.join(staging, file), JSON.stringify(value));
      const dumps = await this.library.list();
      await fs.mkdir(path.join(staging, 'sysex'));
      for (const dump of dumps) await fs.copyFile(this.library.file(dump.id), path.join(staging, 'sysex', `${dump.id}.syx`));
      await put('sysex.json', dumps);
      const states = [];
      for (const { id } of await this.snapshots.list()) states.push(await this.snapshots.get(id));
      await put('verlauf.json', states);
      await put('einstellungen.json', readSettings(settings));
      const projects = await readJson(this.projectFile).catch(() => null);
      if (projects) await put('projekte.json', projects);
      let licences = 0;
      if (config.password && await exists(this.vault.path)) {
        const entries = await this.vault.all();
        licences = entries.length;
        await put('lizenzen.json', await seal(entries, this.#password(config)));
      }
      const presets = config.presets && await exists(path.join(this.audio, 'Presets'));
      const contents = { dumps: dumps.length, states: states.length, licences, presets: presets ? (await walk(path.join(this.audio, 'Presets'))).length : 0 };
      await put('inhalt.json', { kind: KIND, format: 1, host: this.host, created: now.toISOString(), contents });
      await tar('-czf', partial, '-C', staging, '.', ...(presets ? ['-C', this.audio, 'Presets'] : []));
      await tar('-tzf', partial); // lesbar? Sonst gilt die Sicherung nicht.
      await fs.rename(partial, path.join(config.folder, name));
      await writeAtomic(this.configFile, JSON.stringify({ ...await this.#config(), last: now.toISOString() }));
      if (auto) await this.#prune();
      return { name, contents };
    } catch (e) {
      await fs.rm(partial, { force: true });
      throw new Error(`Die Sicherung ist fehlgeschlagen: ${String(e.stderr || e.message).trim().slice(0, 300)}`);
    } finally {
      this.#busy = false;
      await fs.rm(staging, { recursive: true, force: true });
    }
  }

  #password(config) {
    try { return this.crypto.decryptString(Buffer.from(config.password, 'base64')); } catch { throw new Error('Das gespeicherte Passwort ist nicht lesbar. Bitte neu eingeben.'); }
  }

  /** Räumt nur automatische Sicherungen dieses Macs auf. */
  async #prune() {
    const { files } = await this.state();
    for (const old of files.filter((f) => f.auto && f.host === this.host).slice(KEEP)) await fs.rm(await this.file(old.name));
  }

  /** Packt eine Sicherung in einen Zwischenordner aus und sagt, was darin ist. */
  async open(file) {
    await this.close();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-manager-'));
    try {
      await tar('-xzf', file, '-C', dir);
      const info = await readJson(path.join(dir, 'inhalt.json'));
      if (info.kind !== KIND) throw new Error();
      if (info.format !== 1) throw new Error('neuer');
      this.#open = dir;
      const contents = Object.fromEntries(['dumps', 'states', 'licences', 'presets'].map((key) => [key, Number(info.contents?.[key]) || 0]));
      const { password } = await this.#config();
      return { host: String(info.host).slice(0, 80), created: String(info.created), contents, hasPassword: Boolean(password) };
    } catch (e) {
      await fs.rm(dir, { recursive: true, force: true });
      throw new Error(e.message === 'neuer' ? 'Die Sicherung stammt aus einer neueren Version von Studio Manager.' : 'Die Datei ist keine lesbare Sicherung von Studio Manager.');
    }
  }

  async close() {
    if (this.#open) await fs.rm(this.#open, { recursive: true, force: true });
    this.#open = null;
  }

  /** Ergänzt Fehlendes aus der geöffneten Sicherung. Ohne `password` gilt das gespeicherte; mit null bleiben Lizenzen außen vor. */
  async restore(password) {
    const dir = this.#open;
    if (!dir) throw new Error('Es ist keine Sicherung geöffnet.');
    const added = { dumps: 0, states: 0, licences: 0, presets: 0 };
    // Zuerst das Passwort prüfen, damit bei einem Tippfehler noch nichts verändert ist.
    const sealed = password === null ? null : await readJson(path.join(dir, 'lizenzen.json')).catch(() => null);
    const licences = sealed ? await unseal(sealed, password ?? this.#password(await this.#config())) : [];

    for (const dump of await readJson(path.join(dir, 'sysex.json')).catch(() => [])) {
      const bytes = await fs.readFile(path.join(dir, 'sysex', `${path.basename(String(dump?.id))}.syx`)).catch(() => null);
      if (bytes && await this.library.restore(dump, bytes)) added.dumps++;
    }
    const known = new Set((await this.snapshots.list()).map((s) => s.id));
    for (const raw of await readJson(path.join(dir, 'verlauf.json')).catch(() => [])) {
      if (known.has(raw?.id)) continue;
      await this.snapshots.add({ ...readSnapshot(raw), auto: raw.auto === true }, raw.id);
      added.states++;
    }
    if (licences.length) added.licences = await this.vault.restore(licences);
    const projects = await readJson(path.join(dir, 'projekte.json')).catch(() => null);
    if (Array.isArray(projects?.targets) && Array.isArray(projects.projects) && !await exists(this.projectFile)) await writeAtomic(this.projectFile, JSON.stringify(projects));
    for (const rel of await walk(path.join(dir, 'Presets'))) {
      const target = path.join(this.audio, 'Presets', rel);
      await fs.mkdir(path.dirname(target), { recursive: true });
      try { await fs.copyFile(path.join(dir, 'Presets', rel), target, fs.constants.COPYFILE_EXCL); added.presets++; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    const settings = readSettings(await readJson(path.join(dir, 'einstellungen.json')).catch(() => ({})));
    await this.close();
    return { added, settings };
  }
}
