import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { adminMoveCommand, machoArchs, movePlugin, pluginRoots, scanPlugins, togglePath } from '../src/main/scanner.js';
import { groupPlugins, toCsv } from '../src/shared/plugins.js';
import { fakeMac, INTEL, UNIVERSAL } from './fixtures.js';

const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'sm-'));
const setup = async () => { const roots = pluginRoots(await fakeMac(await temp())); return { roots, ...(await scanPlugins(roots)) }; };

test('liest Architekturen aus Mach-O', () => {
  assert.deepEqual(machoArchs(UNIVERSAL), ['x86_64', 'arm64']);
  assert.deepEqual(machoArchs(INTEL), ['x86_64']);
  assert.deepEqual(machoArchs(Buffer.from('#!/bin/sh')), []);
});

test('findet alle Plug-ins, auch in Unterordnern', async () => {
  const { plugins, errors } = await setup();
  assert.equal(plugins.length, 7);
  assert.deepEqual(errors, []);
  const au = plugins.find((p) => p.name === 'Aurora EQ' && p.format === 'AU');
  assert.equal(au.vendor, 'Northlab');
  assert.equal(au.version, '3.2.1');
  assert.equal(au.components[0].subtype, 'AurQ');
});

test('gruppiert Formate und meldet Auffälligkeiten', async () => {
  const groups = groupPlugins((await setup()).plugins);
  const types = (name) => groups.find((g) => g.name === name).findings.map((f) => f.type);
  assert.equal(groups.length, 5);
  assert.deepEqual(types('Aurora EQ'), ['version']);
  assert.deepEqual(types('Glas Hall'), ['duplicate']);
  assert.deepEqual(types('Tape Room'), ['intel']);
  assert.deepEqual(types('Kaputt'), ['broken']);
  assert.deepEqual(types('Polygon'), []);
});

test('deaktiviert und aktiviert ohne Verlust', async () => {
  const { roots, plugins } = await setup();
  const p = plugins.find((x) => x.name === 'Aurora EQ' && x.format === 'VST3');
  const off = togglePath(p.path, roots);
  assert.match(off, /Plug-Ins \(Unused\)\/VST3\/Northlab\/Aurora EQ\.vst3$/);
  await movePlugin(p.path, off, assert.fail);
  const after = (await scanPlugins(roots)).plugins;
  assert.equal(after.length, plugins.length);
  assert.equal(after.find((x) => x.path === off).enabled, false);
  assert.equal(togglePath(off, roots), p.path);
  await movePlugin(off, p.path, assert.fail);
  await fs.access(p.path);
});

test('überschreibt kein vorhandenes Ziel und lehnt fremde Pfade ab', async () => {
  const { roots, plugins } = await setup();
  await assert.rejects(movePlugin(plugins[0].path, plugins[1].path, assert.fail), /bereits/);
  assert.throws(() => togglePath('/etc/passwd', roots));
  assert.throws(() => togglePath(path.join(roots[0].active, '../../../evil.component'), roots));
});

test('Admin-Befehl verträgt Sonderzeichen', async () => {
  const dir = await temp();
  const from = path.join(dir, `a'b $(touch x) "c".vst`), to = path.join(dir, `neu's/d.vst`);
  await fs.writeFile(from, '1');
  execFileSync('/bin/sh', ['-c', adminMoveCommand(from, to)], { cwd: dir });
  assert.equal(await fs.readFile(to, 'utf8'), '1');
  await assert.rejects(fs.access(path.join(dir, 'x')));
  await fs.writeFile(from, '2');
  assert.throws(() => execFileSync('/bin/sh', ['-c', adminMoveCommand(from, to)], { stdio: 'ignore' }));
});

test('CSV entschärft Formeln und Anführungszeichen', () => {
  const csv = toCsv([{ name: '=1+1', vendor: 'A"B', format: 'AU', version: '1', archs: [], enabled: true, size: 1, bundleId: '', path: '/x' }]);
  assert.match(csv, /"'=1\+1";"A""B"/);
});
