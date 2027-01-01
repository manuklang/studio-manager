import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Backups, seal, unseal } from '../src/main/backup.js';
import { SysexLibrary } from '../src/main/library.js';
import { Snapshots, Vault } from '../src/main/stores.js';
import { mergeSettings, readSettings } from '../src/shared/settings.js';
import { toSnapshot } from '../src/shared/snapshots.js';

const crypto = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).map((b) => b ^ 7), decryptString: (b) => Buffer.from(b).map((x) => x ^ 7).toString() };
async function mac(folder, host = 'Studio') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-b-'));
  const parts = { library: new SysexLibrary(path.join(dir, 'sysex')), snapshots: new Snapshots(path.join(dir, 'snapshots')), vault: new Vault(path.join(dir, 'lizenzen.bin'), crypto) };
  const backups = new Backups({ dir, audio: path.join(dir, 'Audio'), host, crypto, ...parts });
  await backups.configure({ folder });
  return { dir, backups, ...parts };
}
const route = (id, from, to) => ({ id, on: true, from: { id: 'x', name: from }, to: { id: 'y', name: to }, fromChannel: 0, toChannel: 3, transpose: 12, low: 0, high: 127, clock: true, sysex: true });

test('sichert alles und ergänzt es auf einem neuen Mac, ohne etwas zu überschreiben', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-ziel-'));
  const a = await mac(folder);
  const dump = await a.library.add('Bank', Buffer.from([0xf0, 0x43, 1, 0xf7]));
  await a.library.update(dump.id, { note: 'wichtig' });
  await a.snapshots.add(toSnapshot([], 'Vorher', 'Studio'));
  await a.vault.save({ product: 'Aurora EQ', serial: 'GEHEIM-42' });
  const preset = path.join(a.dir, 'Audio/Presets/Northlab/Aurora');
  await fs.mkdir(preset, { recursive: true });
  await fs.writeFile(path.join(preset, 'Warm.aupreset'), 'alt');
  await fs.writeFile(path.join(preset, 'Hell.aupreset'), 'hell');
  await a.backups.configure({ password: 'richtig' });
  const { name, contents } = await a.backups.create({ tags: { eq: ['Mastering'] } });
  assert.deepEqual(contents, { dumps: 1, states: 1, licences: 1, presets: 2 });
  assert.deepEqual(await fs.readdir(folder), [name]);
  assert.ok(!execFileSync('tar', ['-xzOf', path.join(folder, name)]).includes('GEHEIM'));

  const b = await mac(folder, 'Neu');
  const kept = path.join(b.dir, 'Audio/Presets/Northlab/Aurora/Warm.aupreset');
  await fs.mkdir(path.dirname(kept), { recursive: true });
  await fs.writeFile(kept, 'neu');
  assert.equal((await b.backups.open(await b.backups.file(name))).contents.licences, 1);
  await assert.rejects(b.backups.restore('falsch'), /Passwort/);
  assert.equal((await b.library.list()).length, 0);
  const { added, settings } = await b.backups.restore('richtig');
  assert.deepEqual(added, { dumps: 1, states: 1, licences: 1, presets: 1 });
  assert.deepEqual(settings.tags, { eq: ['Mastering'] });
  assert.equal(await fs.readFile(kept, 'utf8'), 'neu');
  const [restored] = await b.library.list();
  assert.deepEqual([restored.id, restored.name, restored.note, restored.created], [dump.id, 'Bank', 'wichtig', dump.created]);
  assert.equal(await b.vault.secret((await b.vault.list())[0].id), 'GEHEIM-42');
  // Ein zweites Mal kommt nichts doppelt dazu.
  await b.backups.open(await b.backups.file(name));
  assert.deepEqual((await b.backups.restore('richtig')).added, { dumps: 0, states: 0, licences: 0, presets: 0 });
});

test('automatisch nur, wenn fällig; alte automatische verschwinden, eigene bleiben', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-ziel-'));
  const { backups } = await mac(folder);
  assert.equal(await backups.create({}, true), null);
  await backups.configure({ every: 'day' });
  const own = 'Studio Manager Studio 2020-01-01 10-00-00.tar.gz';
  const other = 'Studio Manager Laptop 2020-01-01 10-00-00 automatisch.tar.gz';
  for (const name of [own, other, 'Fremd.tar.gz']) await fs.writeFile(path.join(folder, name), '');
  for (let i = 10; i < 22; i++) await fs.writeFile(path.join(folder, `Studio Manager Studio 2021-01-${i} 10-00-00 automatisch.tar.gz`), '');
  assert.ok(await backups.create({}, true));
  assert.equal(await backups.create({}, true), null);
  const names = await fs.readdir(folder);
  assert.equal(names.filter((n) => n.startsWith('Studio Manager Studio') && n.includes('automatisch')).length, 10);
  for (const name of [own, other, 'Fremd.tar.gz']) assert.ok(names.includes(name));
});

test('weist fremde Dateien und fehlende Ordner ab', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-ziel-'));
  const { backups } = await mac(folder);
  await fs.writeFile(path.join(folder, 'x.tar.gz'), 'kein Archiv');
  await assert.rejects(backups.open(path.join(folder, 'x.tar.gz')), /keine lesbare Sicherung/);
  await assert.rejects(backups.file('../geheim'), /Unbekannte/);
  await fs.rm(folder, { recursive: true });
  await assert.rejects(backups.create({}), /nicht erreichbar/);
  assert.equal((await backups.state()).reachable, false);
});

test('verschlüsselt Lizenzen mit Passwort', async () => {
  const box = await seal([{ serial: 'A' }], 'p');
  assert.deepEqual(await unseal(box, 'p'), [{ serial: 'A' }]);
  await assert.rejects(unseal(box, 'q'), /Passwort/);
  await assert.rejects(unseal({}, 'p'), /Passwort/);
});

test('ergänzt Einstellungen und verwirft Unpassendes', () => {
  const now = { tags: { a: ['neu'] }, routes: [route('1', 'Keys', 'DX7')], scenes: { Live: [] } };
  const old = { tags: { a: ['alt'], b: ['Bass'], c: 'kaputt' }, favorites: { a: true, b: 1 }, routes: [route('9', 'Keys', 'DX7'), route('2', 'Keys', 'Juno'), { id: 3 }], scenes: { Live: [route('1', 'a', 'b')], Probe: [] } };
  const merged = mergeSettings(now, old);
  assert.deepEqual(merged.tags, { b: ['Bass'], a: ['neu'] });
  assert.deepEqual(merged.favorites, { a: true });
  assert.deepEqual(merged.routes.map((r) => r.to.name), ['DX7', 'Juno']);
  assert.deepEqual(merged.scenes, { Live: [], Probe: [] });
  assert.deepEqual(readSettings(null), { tags: {}, favorites: {}, routes: [], scenes: {} });
});
