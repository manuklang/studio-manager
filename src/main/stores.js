import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { diffPlugins, readSnapshot } from '../shared/snapshots.js';

const ID = /^[0-9a-f-]{36}$/;
const MAX_AUTO = 100;
const FIELDS = ['product', 'vendor', 'account', 'serial', 'note'];

export async function writeAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}.tmp`, data, { mode: 0o600 });
  await fs.rename(`${file}.tmp`, file);
}

/** Jeder Stand ist eine eigene JSON-Datei. */
export class Snapshots {
  constructor(dir) { this.dir = dir; }
  file(id) {
    if (!ID.test(id)) throw new Error('Ungültige ID');
    return path.join(this.dir, `${id}.json`);
  }
  async get(id) { return { id, ...readSnapshot(JSON.parse(await fs.readFile(this.file(id), 'utf8'))) }; }
  async list() {
    const out = [];
    for (const f of await fs.readdir(this.dir).catch(() => [])) {
      if (!f.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(await fs.readFile(path.join(this.dir, f), 'utf8'));
        out.push({ id: f.slice(0, -5), name: raw.name, host: raw.host, auto: raw.auto === true, created: raw.created, count: raw.plugins.length });
      } catch { /* unlesbare Datei bleibt liegen, erscheint aber nicht */ }
    }
    return out.sort((a, b) => b.created.localeCompare(a.created));
  }
  async add(snapshot, id = randomUUID()) {
    await writeAtomic(this.file(id), JSON.stringify(snapshot));
    return id;
  }
  /** Hält einen neuen Stand fest, wenn sich seit dem letzten auf diesem Mac etwas geändert hat. */
  async track(snapshot) {
    const own = (await this.list()).filter((s) => s.host === snapshot.host);
    if (own[0] && !diffPlugins((await this.get(own[0].id)).plugins, snapshot.plugins).length) return;
    await this.add(snapshot);
    for (const old of own.filter((s) => s.auto).slice(MAX_AUTO - 1)) await this.remove(old.id);
  }
  remove(id) { return fs.rm(this.file(id)); }
}

/** Lizenzen, verschlüsselt mit einem Schlüssel aus dem macOS-Schlüsselbund. */
export class Vault {
  #queue = Promise.resolve();
  constructor(file, crypto) { this.path = file; this.crypto = crypto; }
  #run(fn) { return (this.#queue = this.#queue.catch(() => {}).then(fn)); }
  async #load() {
    if (!this.crypto.isEncryptionAvailable()) throw new Error('Der Schlüsselbund ist nicht verfügbar. Lizenzen werden nicht unverschlüsselt gespeichert.');
    let data;
    try { data = await fs.readFile(this.path); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    try { return JSON.parse(this.crypto.decryptString(data)); } catch { throw new Error('Der Tresor ließ sich nicht entschlüsseln. Die Datei bleibt unverändert.'); }
  }
  #save(entries) { return writeAtomic(this.path, this.crypto.encryptString(JSON.stringify(entries))); }

  /** Ohne Seriennummern; die gibt es nur einzeln über `secret`. */
  list() { return this.#run(async () => (await this.#load()).map(({ serial, ...rest }) => ({ ...rest, hasSerial: Boolean(serial) }))); }
  /** Alles samt Seriennummern, nur für die verschlüsselte Sicherung. */
  all() { return this.#run(() => this.#load()); }
  /** Ergänzt Einträge aus einer Sicherung; vorhandene bleiben unverändert. Liefert die Zahl der neuen. */
  restore(saved) {
    return this.#run(async () => {
      const entries = await this.#load();
      const fresh = (Array.isArray(saved) ? saved : [])
        .filter((e) => ID.test(e?.id) && e.product && !entries.some((o) => o.id === e.id))
        .map((e) => ({ id: e.id, ...Object.fromEntries(FIELDS.map((key) => [key, String(e[key] ?? '').slice(0, 2000)])) }));
      if (fresh.length) await this.#save([...entries, ...fresh]);
      return fresh.length;
    });
  }
  secret(id) { return this.#run(async () => (await this.#load()).find((e) => e.id === id)?.serial ?? ''); }
  /** Neuer Eintrag oder, mit `id`, eine Änderung. Eine leere Seriennummer lässt beim Ändern die alte stehen. */
  save(input, id = null) {
    return this.#run(async () => {
      const entry = { id: id ?? randomUUID() };
      for (const key of FIELDS) entry[key] = String(input[key] ?? '').trim().slice(0, 2000);
      if (!entry.product) throw new Error('Der Name des Produkts fehlt.');
      const entries = await this.#load();
      if (id) {
        const index = entries.findIndex((e) => e.id === id);
        if (index < 0) throw new Error('Die Lizenz gibt es nicht mehr.');
        entry.serial ||= entries[index].serial;
        entries[index] = entry;
      } else entries.push(entry);
      await this.#save(entries);
    });
  }
  remove(id) { return this.#run(async () => this.#save((await this.#load()).filter((e) => e.id !== id))); }
}
