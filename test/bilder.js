// Screenshots für README und Webseite: die echte App mit erfundener Sammlung. Braucht ImageMagick (`convert`).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { bundle, INTEL } from './fixtures.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sm-bilder-'));
const sys = path.join(dir, 'root/Library/Audio/Plug-Ins');
const out = 'site/assets/screens';
await fs.mkdir(out, { recursive: true });
await fs.mkdir(path.join(dir, 'data'), { recursive: true });

// Name, Hersteller, Version, Formate, AU-Art, Megabyte, Besonderheiten
const SET = [
  ['Aurora EQ', 'Northlab', '3.2.1', 'AU VST3', 'aufx', 42, { vst3: '3.1.0' }], ['Bassline Nine', 'Klangwerk', '1.8', 'AU VST3', 'aumu', 210],
  ['Chor 84', 'Klangwerk', '2.1', 'AU VST3 CLAP', 'aufx', 18], ['Dunkelkammer', 'Halle Drei', '4.0.2', 'AU VST3', 'aufx', 96],
  ['Federhall', 'Halle Drei', '1.3', 'AU VST3', 'aufx', 31], ['Glas Hall', 'Klangwerk', '2.0', 'AU VST3', 'aufx', 64, { twice: true }],
  ['Kettenhund', 'Northlab', '2.4', 'AU VST3 CLAP', 'aufx', 22], ['Mondschein Piano', 'Sechs Saiten', '5.1', 'AU VST3', 'aumu', 880],
  ['Nadelton', 'Old Gear', '1.1', 'VST2', '', 12, { intel: true }], ['Polygon', 'Northlab', '1.1', 'AU VST3 CLAP', 'aumu', 130],
  ['Tape Room', 'Old Gear', '1.4', 'AU VST2', 'aufx', 27, { intel: true }], ['Wellenbad', 'Sechs Saiten', '3.0', 'AU VST3', 'aumu', 305],
];
const FOLDERS = { AU: ['Components', 'component'], VST3: ['VST3', 'vst3'], VST2: ['VST', 'vst'], CLAP: ['CLAP', 'clap'] };
for (const [name, vendor, version, formats, kind, mb, extra = {}] of SET) {
  for (const format of formats.split(' ')) {
    const [folder, ext] = FOLDERS[format];
    const options = { id: `com.${vendor.toLowerCase().replace(' ', '')}.${name.toLowerCase().replaceAll(' ', '')}`, version: format === 'VST3' ? extra.vst3 ?? version : version, ...(extra.intel && { binary: INTEL }), ...(format === 'AU' && { au: [`${vendor}: ${name}`, kind, name.slice(0, 4), vendor.slice(0, 4)] }) };
    const targets = [path.join(sys, folder), ...(extra.twice && format === 'VST3' ? [path.join(dir, 'home/Library/Audio/Plug-Ins', folder)] : [])];
    for (const target of targets) {
      await bundle(target, `${name}.${ext}`, options);
      const file = await fs.open(path.join(target, `${name}.${ext}`, 'Contents/daten'), 'w');
      await file.truncate(mb * 1e6); // belegt keinen Platz auf der Platte
      await file.close();
    }
  }
}
const device = (names) => gzipSync(`<Ableton>${names.map((n) => `<PluginDevice><Vst3PluginInfo Id="0"><Name Value="${n}" /></Vst3PluginInfo></PluginDevice>`).join('')}</Ableton>`);
const songs = path.join(dir, 'Songs');
await fs.mkdir(songs);
for (const [song, names] of Object.entries({ Herbst: ['Aurora EQ', 'Polygon', 'Federhall', 'Regenmacher'], Nachtzug: ['Bassline Nine', 'Kettenhund', 'Tape Room'], 'Kalter Kaffee': ['Mondschein Piano', 'Glas Hall'], Ufer: ['Wellenbad', 'Chor 84', 'Aurora EQ'] })) await fs.writeFile(path.join(songs, `${song}.als`), device(names));

// DX7-Bank mit eigenen Namen
const VOICES = ['E.PIANO', 'GLASGLOCKE', 'BASS DUNKL', 'BLECH 1', 'MARIMBA', 'STREICHER', 'ORGEL', 'HARFE', 'CLAVI', 'FLOETE', 'NEBELHORN', 'KALIMBA', 'PAD WEIT', 'PAD ENG', 'ZUPFBASS', 'SOLO LEAD', 'KOTO', 'CHOR', 'TUBULAR', 'XYLO', 'SAX', 'OBOE', 'VIBRAPHON', 'CELESTA', 'SITAR', 'PAUKE', 'SNARE', 'REGEN', 'WIND', 'LASER', 'TELEFON', 'INIT'];
const bank = new Uint8Array(4096);
VOICES.forEach((name, v) => bank.set(Buffer.from(name.padEnd(10).slice(0, 10)), v * 128 + 118));
const sum = (128 - (bank.reduce((n, b) => n + b, 0) & 0x7f)) & 0x7f;
const files = { 'DX7 Werksbank': [0xf0, 0x43, 0, 9, 0x20, 0, ...bank, sum, 0xf7], 'Juno-106 Bass': [0xf0, 0x41, 0x30, 0, 5, 1, 2, 3, 0xf7], 'Minilogue Szene': [0xf0, 0x42, 0x30, 1, 2, 3, 4, 0xf7] };
for (const [name, bytes] of Object.entries(files)) await fs.writeFile(path.join(dir, `${name}.syx`), Uint8Array.from(bytes));

const app = await _electron.launch({ executablePath: electronPath, args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : ['--use-mock-keychain'])], env: { ...process.env, STUDIO_MANAGER_TEST_DIR: dir } });
try {
  const page = await app.firstWindow();
  await page.addInitScript(() => {
    const port = (id, name) => ({ id, name, state: 'connected', send() {} });
    const map = (list) => new Map(list.map((p) => [p.id, p]));
    const inputs = map([port('i1', 'Keystation'), port('i2', 'DX7'), port('i3', 'Pad-Controller')]);
    window.play = (id, ...bytes) => inputs.get(id).onmidimessage({ data: Uint8Array.from(bytes) });
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs, outputs: map([port('o1', 'DX7'), port('o2', 'Juno-106'), port('o3', 'Minilogue')]) }) });
    localStorage.setItem('routes', JSON.stringify([
      { id: 'a', on: true, from: { id: 'i1', name: 'Keystation' }, to: { id: 'o2', name: 'Juno-106' }, fromChannel: 0, toChannel: 1, transpose: -12, low: 0, high: 59, clock: true, sysex: false },
      { id: 'b', on: true, from: { id: 'i1', name: 'Keystation' }, to: { id: 'o1', name: 'DX7' }, fromChannel: 0, toChannel: 2, transpose: 0, low: 60, high: 127, clock: true, sysex: true }]));
    localStorage.setItem('scenes', '{"Live":[]}');
  });
  await page.setViewportSize({ width: 1240, height: 800 });
  await page.reload();
  // Doppelte Auflösung für Retina; page.screenshot liefert in Electron nur einfache.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1240, height: 800, deviceScaleFactor: 2, mobile: false });
  const shot = async (name) => {
    // Den Testordner aus den Pfaden nehmen, damit sie wie auf einem Mac aussehen.
    await page.evaluate((base) => { for (const n of document.querySelectorAll('.path')) n.textContent = n.textContent.replace(`${base}/root`, '').replace(`${base}/home`, '~').replace(base, '~'); document.activeElement.blur(); }, dir);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    const png = path.join(dir, `${name}.png`);
    await fs.writeFile(png, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    execFileSync('convert', [png, '-define', 'webp:lossless=true', `${out}/${name}.webp`]);
    return png;
  };
  const dialog = (...paths) => app.evaluate(({ dialog: d }, filePaths) => { d.showOpenDialog = async () => ({ filePaths }); }, paths);
  await page.waitForFunction((n) => document.querySelectorAll('#plugin-rows tr').length === n, SET.length);
  const main = await shot('plugins');
  execFileSync('convert', [main, '-resize', '1200x', '-gravity', 'north', '-crop', '1200x630+0+0', '+repage', '-quality', '85', `${out}/og.jpg`]);
  await dialog(songs);
  await page.click('nav [data-view=projects]');
  await page.click('#project-open');
  await page.click('#project-rows tr:has-text("Herbst")');
  await shot('projekte');
  await page.click('nav [data-view=midi]');
  await page.evaluate(() => { play('i1', 0x90, 48, 96); play('i1', 0x90, 64, 88); play('i1', 0xb0, 74, 61); play('i1', 0xb0, 1, 24); play('i2', 0xc0, 11); play('i3', 0x99, 36, 120); play('i3', 0x99, 38, 101); play('i1', 0x80, 48, 0); play('i1', 0xe0, 0, 70); });
  await page.waitForSelector('#monitor-rows tr');
  await shot('midi');
  await dialog(...Object.keys(files).reverse().map((f) => path.join(dir, `${f}.syx`)));
  await page.click('nav [data-view=sysex]');
  await page.click('#sysex-import');
  await page.click('#sysex-rows tr:has-text("DX7")');
  await page.waitForSelector('.voices');
  await shot('sysex');
  const target = path.join(dir, 'root/Volumes/Studio-SSD/Sicherungen');
  await fs.mkdir(target, { recursive: true });
  for (const [day, mac, kind, mb] of [['28', 'Studio', ' automatisch', 84], ['21', 'Studio', ' automatisch', 83], ['18', 'MacBook', '', 41], ['14', 'Studio', ' automatisch', 79]]) {
    const file = await fs.open(path.join(target, `Studio Manager ${mac} 2026-12-${day} 18-05-00${kind}.tar.gz`), 'w');
    await file.truncate(mb * 1e6);
    await file.close();
  }
  await dialog(target);
  await page.click('nav [data-view=backup]');
  await page.click('#backup-choose');
  await page.fill('#backup-password', 'demo');
  await page.click('#backup-password-save');
  await page.waitForSelector('#backup-licences:has-text("verschlüsselt")');
  await page.evaluate(() => { document.getElementById('backup-every').value = 'week'; document.getElementById('toast').hidden = true; });
  await shot('sicherung');
} finally {
  await app.close();
  await fs.rm(dir, { recursive: true, force: true });
}
