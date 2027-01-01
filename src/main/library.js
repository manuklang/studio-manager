// SysEx-Bibliothek: je Dump eine .syx-Datei, dazu ein Verzeichnis mit Namen und Notizen.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { manufacturer, splitSysex } from '../shared/sysex.js';

const ID = /^[0-9a-f-]{36}$/;

export class SysexLibrary {
  #queue = Promise.resolve();
  constructor(dir) { this.dir = dir; }

  #index() { return path.join(this.dir, 'index.json'); }
  file(id) {
    if (!ID.test(id)) throw new Error('Ungültige Dump-ID');
    return path.join(this.dir, `${id}.syx`);
  }
  // Änderungen nacheinander, damit sich zwei Schreibvorgänge nicht überholen.
  #run(fn) { return (this.#queue = this.#queue.catch(() => {}).then(fn)); }

  async #load() {
    await fs.mkdir(this.dir, { recursive: true });
    let entries = [];
    try {
      entries = JSON.parse(await fs.readFile(this.#index(), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') await fs.rename(this.#index(), `${this.#index()}.defekt-${Date.now()}`);
    }
    // Dateien ohne Eintrag wieder aufnehmen, Einträge ohne Datei weglassen.
    const ids = new Set((await fs.readdir(this.dir)).filter((f) => f.endsWith('.syx')).map((f) => f.slice(0, -4)).filter((id) => ID.test(id)));
    entries = entries.filter((e) => ids.delete(e.id));
    for (const id of ids) entries.push(this.#describe(id, 'Wiederhergestellter Dump', await fs.readFile(this.file(id))));
    return entries;
  }

  async #save(entries) {
    const tmp = `${this.#index()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(entries, null, 2));
    await fs.rename(tmp, this.#index());
  }

  #describe(id, name, bytes) {
    const { messages } = splitSysex(new Uint8Array(bytes));
    return { id, name, note: '', created: new Date().toISOString(), size: bytes.length, messages: messages.length, maker: messages.length ? manufacturer(messages[0]) : 'Unbekannt' };
  }

  list() { return this.#run(() => this.#load()); }
  read(id) { return fs.readFile(this.file(id)); }

  add(name, bytes) {
    return this.#run(async () => {
      const { messages, skipped } = splitSysex(new Uint8Array(bytes));
      if (!messages.length || skipped) throw new Error('Der Dump enthält keine vollständigen SysEx-Nachrichten.');
      const entries = await this.#load();
      const entry = this.#describe(randomUUID(), String(name).trim().slice(0, 200) || 'Ohne Namen', bytes);
      await fs.writeFile(this.file(entry.id), bytes);
      entries.push(entry);
      await this.#save(entries);
      return entry;
    });
  }

  /** Nimmt einen Dump aus einer Sicherung unter seiner alten ID auf. Liefert false, wenn es ihn schon gibt. */
  restore(saved, bytes) {
    return this.#run(async () => {
      const entries = await this.#load();
      const file = this.file(saved.id);
      if (entries.some((e) => e.id === saved.id)) return false;
      const { messages, skipped } = splitSysex(new Uint8Array(bytes));
      if (!messages.length || skipped) return false;
      const entry = this.#describe(saved.id, String(saved.name ?? '').slice(0, 200) || 'Ohne Namen', bytes);
      entry.note = String(saved.note ?? '').slice(0, 5000);
      if (!Number.isNaN(Date.parse(saved.created))) entry.created = new Date(saved.created).toISOString();
      await fs.writeFile(file, bytes);
      await this.#save([...entries, entry]);
      return true;
    });
  }

  update(id, { name, note }) {
    return this.#run(async () => {
      const entries = await this.#load();
      const entry = entries.find((e) => e.id === id);
      if (!entry) throw new Error('Dump nicht gefunden');
      if (name !== undefined) entry.name = String(name).trim().slice(0, 200) || entry.name;
      if (note !== undefined) entry.note = String(note).slice(0, 5000);
      await this.#save(entries);
      return entry;
    });
  }

  /** `trash` legt die Datei in den Papierkorb, statt sie zu löschen. */
  remove(id, trash) {
    return this.#run(async () => {
      const entries = await this.#load();
      await trash(this.file(id));
      await this.#save(entries.filter((e) => e.id !== id));
    });
  }
}
