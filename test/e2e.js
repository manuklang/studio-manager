// Startet die echte App mit nachgebauten Plug-in-Ordnern und MIDI-Geräten.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { _electron } from 'playwright-core';
import { slimRegistry } from '../src/shared/catalog.js';
import electronPath from 'electron';
import { ABLETON, fakeMac, REGISTRY } from './fixtures.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-e2e-'));
await fakeMac(dir);
await fs.mkdir(path.join(dir, 'data'), { recursive: true });
await fs.writeFile(path.join(dir, 'data/katalog.json'), JSON.stringify({ loaded: '2027-01-01T00:00:00Z', entries: slimRegistry(REGISTRY) }));
await fs.mkdir(path.join(dir, 'projekte'));
await fs.writeFile(path.join(dir, 'projekte/Herbst.als'), gzipSync(ABLETON));
await fs.mkdir('test-output', { recursive: true });

const app = await _electron.launch({
  executablePath: electronPath,
  args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : ['--use-mock-keychain'])],
  env: { ...process.env, STUDIO_MANAGER_TEST_DIR: dir },
});
try {
  const page = await app.firstWindow();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.setViewportSize({ width: 1240, height: 800 }).catch(() => {});

  // Echte MIDI-Schnittstelle: auf dem Mac muss sie starten, ein Linux-Container hat oft keine.
  if (process.platform === 'darwin') {
    const real = await page.evaluate(async () => { const a = await navigator.requestMIDIAccess({ sysex: true }); return { sysex: a.sysexEnabled, inputs: a.inputs.size }; });
    console.log('CoreMIDI:', real);
    assert.equal(real.sysex, true);
  }

  await page.addInitScript(() => {
    const port = (id, name) => ({ id, name, state: 'connected', sent: [], send(d) { this.sent.push([...d]); } });
    const maps = { inputs: [port('i1', 'Masterkeyboard'), port('i2', 'DX7')], outputs: [port('o1', 'DX7'), port('o2', 'Juno-106')] };
    window.fake = { ...maps, play: (i, bytes) => maps.inputs[i].onmidimessage({ data: Uint8Array.from(bytes) }) };
    const asMap = (list) => new Map(list.map((p) => [p.id, p]));
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs: asMap(maps.inputs), outputs: asMap(maps.outputs) }) });
  });
  await page.reload();
  const shot = (name) => page.screenshot({ path: `test-output/${name}.png` });
  const confirm = () => page.click('#dialog-ok');

  // Plug-ins
  await page.waitForFunction(() => document.querySelectorAll('#plugin-rows tr').length === 5);
  await shot('uebersicht');
  await page.click('#plugin-rows tr:has-text("Aurora EQ")');
  await shot('plugins');
  await page.click('#plugin-detail .item:has-text("VST3") button:has-text("Deaktivieren")');
  await confirm();
  await page.waitForSelector('#plugin-detail h3:has-text("VST3 3.1.0 (deaktiviert)")');
  await fs.access(path.join(dir, 'root/Library/Audio/Plug-Ins (Unused)/VST3/Northlab/Aurora EQ.vst3'));
  await page.click('#plugin-detail button:text-is("Aktivieren")');
  await confirm();
  await page.waitForFunction(() => !document.querySelector('#plugin-detail').textContent.includes('(deaktiviert)'));
  await page.click('[data-pick=findings]');
  assert.equal(await page.locator('#plugin-rows tr').count(), 4);
  await page.click('[data-pick=all]');
  await page.click('[data-sort=name]');
  assert.match(await page.textContent('#plugin-rows tr'), /Tape Room/);
  await page.click('[data-sort=name]');

  await page.fill('#plugin-tags', 'Mastering, EQ');
  await page.locator('#plugin-tags').blur();
  await page.fill('#plugin-search', 'mastering');
  assert.equal(await page.locator('#plugin-rows tr').count(), 1);
  await page.fill('#plugin-search', '');

  // Verlauf: Deaktivieren und Aktivieren haben Stände erzeugt
  await page.click('nav button[data-view=history]');
  await page.waitForFunction(() => document.querySelectorAll('#history-a option').length >= 4);
  await page.locator('#history-a').selectOption({ index: 2 });
  await page.waitForSelector('#history-rows tr:has-text("3.1.0 (aus)")');
  await shot('verlauf');

  // Projekte
  await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ filePaths: [folder] }); }, path.join(dir, 'projekte'));
  await page.click('nav button[data-view=projects]');
  await page.click('#project-open');
  await page.click('#project-rows tr:has-text("1 offen")');
  await page.waitForSelector('#project-detail .item:has-text("Weg & Fort"):has-text("nicht gefunden")');
  await shot('projekte');
  // Die Plug-in-Liste kennt jetzt die Projekte
  await page.click('nav button[data-view=plugins]');
  await page.click('#plugin-rows tr:has-text("Aurora EQ")');
  await page.waitForSelector('#plugin-detail .note:has-text("In 1 Projekt: Herbst.als")');
  await page.click('[data-pick=unused]');
  assert.equal(await page.locator('#plugin-rows tr:has-text("Aurora EQ")').count(), 0);
  await page.click('[data-pick=all]');

  // Katalog und Lizenzen
  await page.click('nav button[data-view=catalog]');
  await page.waitForSelector('#catalog-rows tr:has-text("Surge XT")');
  await shot('entdecken');
  await page.click('nav button[data-view=vault]');
  await page.fill('#vault-form [name=product]', 'Aurora EQ');
  await page.fill('#vault-form [name=serial]', 'ABCD-1234');
  await page.click('#vault-save');
  await page.waitForSelector('#vault-rows tr:has-text("Aurora EQ")');
  assert.ok(!(await page.textContent('#vault-rows')).includes('ABCD'));
  await page.click('#vault-rows [aria-label=Bearbeiten]');
  await page.fill('#vault-form [name=account]', 'studio@example.com');
  await page.click('#vault-save');
  await page.waitForSelector('#vault-rows tr:has-text("studio@example.com")');
  await page.click('#vault-rows [aria-label=Zeigen]');
  await page.waitForSelector('#vault-rows td:has-text("ABCD-1234")');
  await shot('lizenzen');

  // MIDI: Verbindung mit Kanal und Transposition
  await page.click('nav button[data-view=midi]');
  await page.selectOption('#route-from', 'i1');
  await page.selectOption('#route-to', 'o2');
  await page.click('#route-form button');
  await page.locator('.route select').nth(1).selectOption('3');
  await page.locator('.route input[type=number]').fill('12');
  await page.locator('.route input[type=number]').blur();
  await page.locator('.route select.key').nth(0).selectOption('36');
  await page.evaluate(() => { fake.outputs[1].sent.length = 0; fake.play(0, [0x90, 35, 100]); fake.play(0, [0x90, 60, 100]); fake.play(0, [0xb0, 74, 33]); fake.play(1, [0xc0, 4]); });
  assert.deepEqual(await page.evaluate(() => fake.outputs[1].sent), [[0x92, 72, 100], [0xb2, 74, 33]]);
  await page.waitForFunction(() => document.querySelectorAll('#monitor-rows tr').length === 4);
  await page.click('#scene-save');
  await page.fill('#dialog-input', 'Live');
  await page.press('#dialog-input', 'Enter');
  await page.waitForFunction(() => document.querySelector('#scene-list').value === 'Live');
  await shot('midi');
  await page.evaluate(() => { for (let i = 0; i < 4100; i++) fake.play(0, [0xb0, 1, i % 128]); });
  await page.waitForSelector('#toast:has-text("Rückkopplung")');
  assert.equal(await page.locator('.route input[type=checkbox]').first().isChecked(), false);

  // SysEx: zwei Dumps aufnehmen, vergleichen, senden
  await page.click('nav button[data-view=sysex]');
  for (const value of [0x10, 0x22]) {
    await page.click('#sysex-record');
    await page.evaluate((v) => { fake.play(1, [0xf0, 0x43, 0, 9, v, 0xf7]); fake.play(1, [0xf0, 0x43, 0, 9, 1, 0xf7]); }, value);
    await page.click('#sysex-record');
    await page.waitForSelector('#sysex-status:has-text("2 Nachrichten gesichert")');
    await page.fill('#sysex-detail input', `DX7 Bank ${value}`);
    await page.locator('#sysex-detail input').blur();
    await page.waitForSelector(`#sysex-rows tr:has-text("DX7 Bank ${value}")`);
  }
  await page.selectOption('#sysex-detail select', { label: 'DX7 Bank 16' });
  await page.waitForSelector('#sysex-diff:has-text("1 Byte")');
  await shot('sysex');
  await page.selectOption('#sysex-out', 'o1');
  await page.evaluate(() => { fake.outputs[0].sent.length = 0; });
  await page.click('#sysex-send');
  await confirm();
  await page.waitForSelector('#sysex-status:has-text("2 Nachrichten an DX7 übergeben")');
  assert.deepEqual(await page.evaluate(() => fake.outputs[0].sent), [[0xf0, 0x43, 0, 9, 0x22, 0xf7], [0xf0, 0x43, 0, 9, 1, 0xf7]]);

  // Menübefehle und hineingezogene Dateien; eine DX7-Bank zeigt ihre Sounds
  const bank = new Uint8Array(4096);
  for (let v = 0; v < 32; v++) bank.set(Buffer.from(`E.PIANO ${v + 1}`.padEnd(10)), v * 128 + 118);
  const sum = (128 - (bank.reduce((n, b) => n + b, 0) & 0x7f)) & 0x7f;
  await fs.writeFile(path.join(dir, 'ROM1A.syx'), Uint8Array.of(0xf0, 0x43, 0, 9, 0x20, 0, ...bank, sum, 0xf7));
  await app.evaluate(({ dialog, Menu }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file] });
    Menu.getApplicationMenu().items.find((i) => i.label === 'Ablage').submenu.items.find((i) => i.label.startsWith('SysEx')).click();
  }, path.join(dir, 'ROM1A.syx'));
  await page.waitForSelector('#sysex-detail .voices li:has-text("E.PIANO 32")');
  await shot('sysex-dx7');
  await page.fill('#sysex-search', 'rom1');
  await page.waitForFunction(() => document.querySelectorAll('#sysex-rows tr').length === 1);

  // Verbindungen, Dumps und geprüfte Projekte überstehen einen Neustart der Oberfläche
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('#sysex-rows tr').length === 3 && document.querySelectorAll('.route').length === 1 && document.querySelectorAll('#project-rows tr').length === 1);

  // Sicherung anlegen, Daten verlieren, zurückspielen
  const target = path.join(dir, 'sicherungen');
  await fs.mkdir(target);
  await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ filePaths: [folder] }); }, target);
  await page.click('nav button[data-view=backup]');
  await page.click('#backup-choose');
  await page.waitForSelector('#backup-folder:has-text("sicherungen")');
  await page.fill('#backup-password', 'studio');
  await page.click('#backup-password-save');
  await page.waitForSelector('#backup-licences:has-text("verschlüsselt")');
  await page.click('#backup-run');
  await page.waitForSelector('#backup-rows tr');
  await page.waitForSelector('#toast:has-text("3 SysEx-Dumps"):has-text("1 Lizenz")');
  await page.selectOption('#backup-every', 'day');
  await shot('sicherung');
  await page.click('nav button[data-view=vault]');
  await page.click('#vault-rows [aria-label=Löschen]');
  await confirm();
  await page.waitForFunction(() => !document.querySelector('#vault-rows tr'));
  await page.evaluate(() => { localStorage.removeItem('tags'); localStorage.removeItem('scenes'); });
  await page.click('nav button[data-view=backup]');
  await page.click('#backup-rows button:has-text("Zurückspielen")');
  await page.waitForSelector('#dialog-text:has-text("Ergänzt wird nur")');
  await confirm();
  await page.waitForSelector('#toast:has-text("Zurückgespielt: 1 Lizenz")');
  assert.deepEqual(await page.evaluate(() => [Object.values(JSON.parse(localStorage.tags)), Object.keys(JSON.parse(localStorage.scenes)), JSON.parse(localStorage.routes).length]), [[['Mastering', 'EQ']], ['Live'], 1]);
  assert.deepEqual(problems, []);
  // Lange Mac-Namen ohne Leerzeichen dürfen die Liste nicht verbreitern
  await fs.writeFile(path.join(target, 'Studio Manager MaximilianesMacBookPro 2026-12-24 18-00-00 automatisch.tar.gz'), '');
  await page.click('nav button[data-view=backup]');
  await page.waitForSelector('#backup-rows tr:has-text("MaximilianesMacBookPro")');
  // Im kleinsten Fenster darf in keinem Bereich etwas aus seinem Panel ragen.
  await page.setViewportSize({ width: 940, height: 600 });
  for (const view of ['plugins', 'history', 'projects', 'catalog', 'vault', 'midi', 'sysex', 'backup']) {
    await page.click(`nav [data-view=${view}]`);
    await shot(`klein-${view}`);
    const over = await page.evaluate(() => [...document.querySelectorAll('#topbar, main header, .bar, #vault-form, #route-form, .route, aside, .card .scroll')]
      .filter((n) => n.offsetParent && n.scrollWidth > n.clientWidth + 1)
      .map((n) => `${n.id || n.className || n.parentElement.id || n.tagName}: ${n.scrollWidth} > ${n.clientWidth}`));
    assert.deepEqual(over, [], `${view} ragt im kleinen Fenster heraus`);
  }

  console.log('E2E bestanden');
} finally {
  await app.close();
}
