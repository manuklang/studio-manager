import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { compareVersions, findInCatalog, outdated, slimRegistry } from '../src/shared/catalog.js';
import { groupPlugins, sortGroups } from '../src/shared/plugins.js';
import { checkProject, parseAbleton, parseReaper, projectUsage } from '../src/shared/projects.js';
import { diffPlugins, readSnapshot, toSnapshot } from '../src/shared/snapshots.js';
import { readProjects } from '../src/main/projects.js';
import { Snapshots, Vault } from '../src/main/stores.js';
import { ABLETON, REGISTRY } from './fixtures.js';

const plugin = (o) => ({ name: 'X', vendor: '', format: 'VST3', version: '1.0', bundleId: 'com.acme.x', enabled: true, components: [], archs: [], size: 0, problem: '', path: `/p/${o.name ?? 'X'}.vst3`, ...o });
const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'sm-'));

test('vergleicht Stände', () => {
  const a = [plugin({ name: 'A' }), plugin({ name: 'B' }), plugin({ name: 'C' })];
  const b = [plugin({ name: 'A', version: '2.0' }), plugin({ name: 'C', enabled: false }), plugin({ name: 'D' })];
  assert.deepEqual(diffPlugins(a, b).map((c) => [c.name, c.type]), [['A', 'changed'], ['B', 'removed'], ['C', 'changed'], ['D', 'added']]);
  assert.deepEqual(diffPlugins(a, [...a].reverse()), []);
});

test('hält nur echte Änderungen fest und prüft Importe', async () => {
  const store = new Snapshots(path.join(await temp(), 's'));
  const snap = (v) => toSnapshot([plugin({ version: v })], 'Automatisch', 'mac', true);
  await store.track(snap('1')); await store.track(snap('1')); await store.track(snap('2'));
  assert.equal((await store.list()).length, 2);
  assert.throws(() => readSnapshot({ plugins: [] }));
  assert.throws(() => store.file('../x'));
});

test('vergleicht Versionsnummern', () => {
  assert.ok(compareVersions('1.10.0', '1.9') > 0);
  assert.equal(compareVersions('1.3', '1.3.0'), 0);
  assert.equal(compareVersions('nightly', '1'), null);
});

test('findet Updates nur bei passendem Namen und Hersteller', () => {
  const catalog = slimRegistry(REGISTRY);
  assert.deepEqual(catalog.map((e) => e.slug), ['surge-synthesizer/surge']);
  const [surge] = groupPlugins([plugin({ name: 'Surge XT', vendor: 'Surge Synth Team', version: '1.3.1', bundleId: 'org.surge-synth-team.surge-xt' })]);
  const entry = findInCatalog(surge, catalog);
  assert.equal(outdated(surge, entry).length, 1);
  const [other] = groupPlugins([plugin({ name: 'Surge XT', vendor: 'Fremdfirma', bundleId: 'com.fremdfirma.surge' })]);
  assert.equal(findInCatalog(other, catalog), null);
});

test('liest Ableton-Sets, ohne Presetnamen zu verwechseln', async () => {
  const used = parseAbleton(ABLETON);
  assert.deepEqual(used.map((u) => [u.format, u.name]), [['VST2', 'Tape Room'], ['VST3', 'Aurora EQ'], ['AU', 'Weg & Fort']]);
  const dir = await temp();
  await fs.writeFile(path.join(dir, 'Song.als'), gzipSync(ABLETON));
  await fs.mkdir(path.join(dir, 'Backup'));
  await fs.writeFile(path.join(dir, 'Backup', 'Alt.als'), gzipSync(ABLETON));
  await fs.writeFile(path.join(dir, 'Kaputt.als'), Buffer.from([0x1f, 0x8b, 1, 2]));
  const projects = await readProjects([dir]);
  assert.equal(projects.length, 2);
  assert.equal(projects.find((p) => p.name === 'Song.als').used.length, 3);
  assert.ok(projects.find((p) => p.name === 'Kaputt.als').error);
});

test('liest REAPER-Projekte', () => {
  const used = parseReaper(`<REAPER_PROJECT 0.1
    <VST "VST3: Pro-Q 3 (FabFilter)" "FabFilter Pro-Q 3.vst3" 0 "" 1{ABC} ""
    <VST "VSTi: Kontakt (Native Instruments) (64 out)" Kontakt.vst 0 "" 2<DEF> ""
    <AU "AUi: DLSMusicDevice (Apple)" "Apple: DLSMusicDevice" "" 1
    <CLAP "CLAPi: Surge XT (Surge Synth Team)" org.surge.xt ""`);
  assert.deepEqual(used.map((u) => [u.format, u.name, u.vendor]), [['VST3', 'Pro-Q 3', 'FabFilter'], ['VST2', 'Kontakt', 'Native Instruments'], ['AU', 'DLSMusicDevice', 'Apple'], ['CLAP', 'Surge XT', 'Surge Synth Team']]);
});

test('ordnet Projekt-Plug-ins den installierten zu', () => {
  const installed = [
    plugin({ name: 'FabFilter Pro-Q 3', vendor: 'FabFilter' }),
    plugin({ name: 'Aus', enabled: false }),
    plugin({ name: 'Nur AU', format: 'AU' }),
    plugin({ name: 'WaveShell', format: 'AU', vendor: 'Waves', components: [{ name: 'Waves: C4' }, { name: 'Waves: L2' }] }),
  ];
  const use = (format, name) => ({ format, name, vendor: '', file: '' });
  const result = checkProject([use('VST3', 'Pro-Q 3'), use('VST3', 'Aus'), use('VST3', 'Nur AU'), use('AU', 'L2'), use('VST3', 'Weg')], installed);
  assert.deepEqual(result.map((r) => r.status), ['ok', 'disabled', 'other', 'ok', 'missing']);
});

test('Tresor verschlüsselt und überschreibt nichts Unlesbares', async () => {
  const file = path.join(await temp(), 'v.bin');
  const flip = (b) => Buffer.from(b.map((x) => x ^ 0x55));
  const crypto = { isEncryptionAvailable: () => true, encryptString: (s) => flip(Buffer.from(s)), decryptString: (b) => flip(b).toString() };
  const vault = new Vault(file, crypto);
  await Promise.all([vault.save({ product: 'A', serial: 'GEHEIM-1' }), vault.save({ product: 'B' })]);
  const list = await vault.list();
  assert.equal(list.length, 2);
  assert.ok(!JSON.stringify(list).includes('GEHEIM'));
  assert.equal(await vault.secret(list[0].id), 'GEHEIM-1');
  assert.ok(!(await fs.readFile(file, 'latin1')).includes('GEHEIM'));
  await vault.save({ product: 'A2' }, list[0].id);
  assert.equal((await vault.list())[0].product, 'A2');
  assert.equal(await vault.secret(list[0].id), 'GEHEIM-1');
  await assert.rejects(vault.save({ product: 'X' }, 'gibt-es-nicht'));
  await fs.writeFile(file, 'defekt');
  await assert.rejects(vault.save({ product: 'C' }), /entschlüsseln/);
  assert.equal(await fs.readFile(file, 'utf8'), 'defekt');
  await assert.rejects(new Vault(file, { ...crypto, isEncryptionAvailable: () => false }).list(), /Schlüsselbund/);
});

test('zeigt, welche Projekte ein Plug-in verwenden', () => {
  const plugins = [plugin({ name: 'A', path: '/a.vst3' }), plugin({ name: 'A', format: 'AU', path: '/a.component' }), plugin({ name: 'B', path: '/b.vst3' })];
  const usage = projectUsage([{ name: 'Herbst', used: [{ format: 'VST3', name: 'A', vendor: '', file: '' }] }], plugins);
  assert.deepEqual([usage.get('/a.vst3'), usage.get('/a.component'), usage.get('/b.vst3')], [['Herbst'], ['Herbst'], undefined]);
});

test('sortiert nach Spalten', () => {
  const groups = groupPlugins([plugin({ name: 'B', size: 5 }), plugin({ name: 'A', size: 1 }), plugin({ name: 'C', size: 5 })]);
  const names = (...args) => sortGroups(groups, ...args).map((g) => g.name).join('');
  assert.deepEqual([names(), names('name', true), names('size'), names('size', true)], ['ABC', 'CBA', 'BCA', 'ABC']);
});
