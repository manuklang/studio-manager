import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRateGuard, decode, findPort, transform } from '../src/shared/midi.js';
import { countDifferences, dx7Voices, hexRows, parseIdentity, parseSysexFile, splitSysex } from '../src/shared/sysex.js';
import { SysexLibrary } from '../src/main/library.js';

const u8 = (...b) => Uint8Array.from(b);
const route = (o) => ({ fromChannel: 0, toChannel: 0, transpose: 0, clock: true, sysex: true, ...o });

test('dekodiert Nachrichten', () => {
  assert.deepEqual(decode([0x90, 60, 100]), { kind: 'note', channel: 1, type: 'Note an', detail: 'C3  Vel 100' });
  assert.equal(decode([0x91, 60, 0]).type, 'Note aus');
  assert.equal(decode([0xe0, 0, 64]).detail, '0');
  assert.equal(decode([0xf8]).kind, 'clock');
});

test('formt Nachrichten nach Regeln um', () => {
  assert.deepEqual(transform(u8(0x90, 60, 90), route({ toChannel: 5, transpose: 12 })), u8(0x94, 72, 90));
  assert.equal(transform(u8(0x91, 60, 90), route({ fromChannel: 1 })), null);
  assert.equal(transform(u8(0x90, 120, 90), route({ transpose: 12 })), null);
  assert.deepEqual(transform(u8(0xb0, 7, 90), route({ transpose: 12 })), u8(0xb0, 7, 90));
  assert.equal(transform(u8(0x90, 59, 90), route({ low: 60, high: 72 })), null);
  assert.deepEqual(transform(u8(0x80, 72, 0), route({ low: 60, high: 72, transpose: -12 })), u8(0x80, 60, 0));
  assert.deepEqual(transform(u8(0xb0, 1, 90), route({ low: 60 })), u8(0xb0, 1, 90));
  assert.equal(transform(u8(0xf8), route({ clock: false })), null);
  assert.equal(transform(u8(0xf0, 1, 0xf7), route({ sysex: false })), null);
});

test('erkennt Rückkopplung', () => {
  const guard = createRateGuard(3);
  assert.deepEqual([0, 1, 2, 3, 1005].map(guard), [false, false, false, true, false]);
});

test('findet Anschlüsse per ID oder eindeutigem Namen', () => {
  const ports = [{ id: '1', name: 'A' }, { id: '2', name: 'B' }, { id: '3', name: 'B' }];
  assert.equal(findPort(ports, { id: '2', name: 'x' }).id, '2');
  assert.equal(findPort(ports, { id: '9', name: 'A' }).id, '1');
  assert.equal(findPort(ports, { id: '9', name: 'B' }), null);
});

test('zerlegt SysEx und zählt Müll', () => {
  const r = splitSysex(u8(1, 0xf0, 0x43, 0, 0xf7, 0xf0, 1, 0x90, 2, 0xf0, 0x41, 0xf7));
  assert.equal(r.messages.length, 2);
  assert.equal(r.skipped, 5);
});

test('liest SysEx aus MIDI-Dateien', () => {
  const track = [0, 0xff, 3, 1, 65, 0, 0xc0, 5, 0, 6, 0, 0xf0, 4, 0x43, 1, 2, 0xf7, 0, 0xff, 0x2f, 0];
  const file = u8(0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length, ...track);
  assert.deepEqual(parseSysexFile(file).messages, [u8(0xf0, 0x43, 1, 2, 0xf7)]);
});

test('versteht die Geräteantwort', () => {
  const id = parseIdentity(u8(0xf0, 0x7e, 0x10, 6, 2, 0x41, 0x42, 1, 3, 0, 1, 0, 0, 0, 0xf7));
  assert.equal(id.maker, 'Roland');
  assert.equal(id.family, 0x42 | (1 << 7));
  assert.equal(parseIdentity(u8(0xf0, 0x43, 0xf7)), null);
});

test('vergleicht Dumps', () => {
  assert.equal(countDifferences(u8(1, 2, 3), u8(1, 9)), 2);
  assert.deepEqual(hexRows(u8(1, 2), u8(1, 3))[0].cells.map((c) => c.changed), [false, true]);
});

test('Bibliothek speichert, ändert, löscht und übersteht ein defektes Verzeichnis', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-'));
  const lib = new SysexLibrary(dir);
  const [a, b] = await Promise.all([lib.add('DX', u8(0xf0, 0x43, 1, 0xf7)), lib.add('JV', u8(0xf0, 0x41, 1, 0xf7))]);
  assert.equal((await lib.list()).length, 2);
  assert.equal(a.maker, 'Yamaha');
  assert.equal((await lib.update(a.id, { name: 'DX7 Bank' })).name, 'DX7 Bank');
  await lib.remove(b.id, (f) => fs.rm(f));
  await assert.rejects(lib.add('x', u8(1, 2, 3)));
  assert.throws(() => lib.file('../../etc/passwd'));
  await fs.writeFile(path.join(dir, 'index.json'), '{kaputt');
  const restored = await new SysexLibrary(dir).list();
  assert.deepEqual(restored.map((e) => e.id), [a.id]);
});

test('liest Soundnamen aus einer DX7-Bank und prüft die Summe', () => {
  const data = new Uint8Array(4096);
  for (let v = 0; v < 32; v++) data.set(Buffer.from(`SOUND ${v + 1}`.padEnd(10)), v * 128 + 118);
  const sum = (128 - (data.reduce((n, b) => n + b, 0) & 0x7f)) & 0x7f;
  const bank = u8(0xf0, 0x43, 0, 9, 0x20, 0, ...data, sum, 0xf7);
  const { names, damaged } = dx7Voices([bank]);
  assert.deepEqual([names.length, names[0], names[31], damaged], [32, 'SOUND 1', 'SOUND 32', false]);
  bank[10] = 1;
  assert.equal(dx7Voices([bank]).damaged, true);
  assert.deepEqual(dx7Voices([u8(0xf0, 0x43, 0, 9, 1, 0xf7)]).names, []);
});
