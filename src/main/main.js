import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, safeStorage, session, shell } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Backups } from './backup.js';
import { movePlugin, pluginRoots, scanPlugins, togglePath } from './scanner.js';
import { SysexLibrary } from './library.js';
import { readProjects } from './projects.js';
import { buildMenu } from './menu.js';
import { Snapshots, Vault, writeAtomic } from './stores.js';
import { REGISTRY_URL, slimRegistry } from '../shared/catalog.js';
import { readSnapshot, toSnapshot } from '../shared/snapshots.js';
import { joinMessages, parseSysexFile } from '../shared/sysex.js';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const page = path.join(here, '../ui/index.html');

// Tests zeigen auf einen nachgebauten Mac und eigene Daten.
const testDir = process.env.STUDIO_MANAGER_TEST_DIR;
if (testDir) app.setPath('userData', path.join(testDir, 'data'));
const home = testDir ? path.join(testDir, 'home') : os.homedir();
const roots = pluginRoots(testDir ? { root: path.join(testDir, 'root'), home } : { home });

if (!app.requestSingleInstanceLock()) app.quit();

let win;
let known = new Map(); // Pfade aus dem letzten Scan; nur diese darf die Oberfläche anfassen

function knownPlugin(file) {
  const plugin = known.get(file);
  if (!plugin) throw new Error('Unbekanntes Plug-in. Bitte neu scannen.');
  return plugin;
}

async function elevate(command) {
  try {
    await run('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'do shell script (item 1 of argv) with administrator privileges', '-e', 'end run', command]);
  } catch (e) {
    if (String(e.stderr).includes('-128')) throw new Error('Abgebrochen. Es wurde nichts verschoben.');
    throw new Error(`Verschieben fehlgeschlagen: ${e.stderr || e.message}`);
  }
}

const safeName = (name) => name.replace(/[/:\\]/g, '-').slice(0, 120);

function registerIpc() {
  const library = new SysexLibrary(path.join(app.getPath('userData'), 'sysex'));
  const snapshots = new Snapshots(path.join(app.getPath('userData'), 'snapshots'));
  const vault = new Vault(path.join(app.getPath('userData'), 'lizenzen.bin'), safeStorage);
  const catalogFile = path.join(app.getPath('userData'), 'katalog.json');
  const host = os.hostname().replace(/\.local$/, '');
  const backups = new Backups({ dir: app.getPath('userData'), audio: path.join(home, 'Library/Audio'), host, library, snapshots, vault, crypto: safeStorage });
  app.on('will-quit', () => { backups.close(); });
  let catalog = null;
  // Gemerkt werden die gewählten Ordner und das Ergebnis, damit die Liste nach dem Start gleich da ist.
  const projectFile = path.join(app.getPath('userData'), 'projekte.json');
  const savedProjects = () => fs.readFile(projectFile, 'utf8').then(JSON.parse).catch(() => null);
  async function checkProjects(targets) {
    const state = { targets, projects: await readProjects(targets), checked: new Date().toISOString() };
    await writeAtomic(projectFile, JSON.stringify(state));
    return state;
  }

  const handlers = {
    async 'plugins:scan'() {
      const result = await scanPlugins(roots);
      known = new Map(result.plugins.map((p) => [p.path, p]));
      // Unvollständige Scans nicht festhalten, sonst sieht es aus, als fehlten Plug-ins.
      if (!result.errors.length) await snapshots.track(toSnapshot(result.plugins, 'Automatisch', host, true));
      return result;
    },
    async 'plugins:toggle'(file) {
      const plugin = knownPlugin(file);
      if (plugin.symlink) throw new Error('Verknüpfungen lassen sich nicht umschalten.');
      await movePlugin(file, togglePath(file, roots), elevate);
    },
    'plugins:reveal'(file) { shell.showItemInFolder(knownPlugin(file).path); },
    async 'plugins:validate'(file) {
      const plugin = knownPlugin(file);
      const component = plugin.components[0];
      if (!component) throw new Error('Keine AU-Kennung gefunden.');
      const args = ['-v', component.type, component.subtype, component.manufacturer];
      try {
        const { stdout } = await run('/usr/bin/auval', args, { timeout: 180000, maxBuffer: 32e6 });
        return { ok: true, output: stdout.slice(-6000) };
      } catch (e) {
        if (e.code === 'ENOENT') throw new Error('auval gibt es nur auf dem Mac.');
        return { ok: false, output: e.killed ? 'Abgebrochen: Die Prüfung dauerte länger als 3 Minuten.' : `${e.stdout ?? ''}${e.stderr ?? ''}`.slice(-6000) };
      }
    },
    async 'plugins:export'(csv) {
      const { filePath } = await dialog.showSaveDialog(win, { defaultPath: 'Plug-ins.csv' });
      if (filePath) await fs.writeFile(filePath, csv);
      return Boolean(filePath);
    },
    'snapshots:list': () => snapshots.list(),
    'snapshots:get': (id) => snapshots.get(id),
    'snapshots:save': (name) => snapshots.add(toSnapshot([...known.values()], String(name).slice(0, 200), host)),
    'snapshots:remove': (id) => snapshots.remove(id),
    async 'snapshots:export'(id) {
      const snapshot = id ? await snapshots.get(id) : toSnapshot([...known.values()], `Stand von ${host}`, host);
      const { filePath } = await dialog.showSaveDialog(win, { defaultPath: `${safeName(`Plug-ins ${snapshot.host} ${snapshot.created.slice(0, 10)}`)}.json` });
      if (filePath) await fs.writeFile(filePath, JSON.stringify({ ...snapshot, id: undefined }, null, 2));
      return Boolean(filePath);
    },
    async 'snapshots:import'() {
      const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Stand', extensions: ['json'] }] });
      if (!filePaths[0]) return null;
      let raw;
      try { raw = JSON.parse(await fs.readFile(filePaths[0], 'utf8')); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
      return snapshots.add(readSnapshot(raw));
    },
    'projects:load': savedProjects,
    async 'projects:refresh'() { const saved = await savedProjects(); return saved && checkProjects(saved.targets); },
    async 'projects:open'(dropped) {
      if (dropped?.length) return checkProjects(dropped.map(String));
      const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile', 'openDirectory', 'multiSelections'], filters: [{ name: 'Projekte', extensions: ['als', 'rpp'] }] });
      return filePaths.length ? checkProjects(filePaths) : null;
    },
    /** Lädt das Register nur auf Wunsch aus dem Netz; sonst gilt die letzte Kopie. */
    async 'catalog:get'(refresh) {
      if (refresh) {
        let raw;
        try {
          const response = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error(`Status ${response.status}`);
          raw = await response.json();
        } catch (e) { throw new Error(`Das Register ist nicht erreichbar (${e.message}).`); }
        const entries = slimRegistry(raw);
        if (!entries.length) throw new Error('Das Register hat ein unbekanntes Format.');
        catalog = { loaded: new Date().toISOString(), entries };
        await fs.writeFile(catalogFile, JSON.stringify(catalog));
      }
      catalog ??= await fs.readFile(catalogFile, 'utf8').then(JSON.parse).catch(() => null);
      return catalog;
    },
    async 'catalog:open'(slug) {
      const entry = catalog?.entries.find((e) => e.slug === slug);
      if (entry && new URL(entry.url).protocol === 'https:') await shell.openExternal(entry.url);
    },
    'vault:list': () => vault.list(),
    'vault:save': (entry, id) => vault.save(entry, id),
    'vault:remove': (id) => vault.remove(id),
    'vault:secret': (id) => vault.secret(id),
    async 'vault:copy'(id) {
      const serial = await vault.secret(id);
      clipboard.writeText(serial);
      setTimeout(() => { if (clipboard.readText() === serial) clipboard.clear(); }, 60000);
    },
    'backup:state': () => backups.state(),
    'backup:configure': (changes) => backups.configure({ every: changes.every, presets: changes.presets, password: changes.password }),
    async 'backup:folder'() {
      const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], message: 'Ordner für Sicherungen, am besten auf einem anderen Laufwerk' });
      if (filePaths[0]) await backups.configure({ folder: filePaths[0] });
      return Boolean(filePaths[0]);
    },
    'backup:create': (settings, auto) => backups.create(settings, auto === true),
    async 'backup:open'(name) {
      if (name) return backups.open(await backups.file(name));
      const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Sicherung', extensions: ['gz'] }] });
      return filePaths[0] ? backups.open(filePaths[0]) : null;
    },
    'backup:close': () => backups.close(),
    'backup:restore': (password) => backups.restore(password),
    async 'backup:reveal'(name) { shell.showItemInFolder(await backups.file(name)); },
    async 'backup:remove'(name) { await shell.trashItem(await backups.file(name)); },
    'sysex:list': () => library.list(),
    'sysex:read': async (id) => new Uint8Array(await library.read(id)),
    'sysex:add': (name, bytes) => library.add(name, Buffer.from(bytes)),
    'sysex:update': (id, changes) => library.update(id, changes),
    'sysex:remove': (id) => library.remove(id, (file) => shell.trashItem(file)),
    async 'sysex:import'(dropped) {
      const { filePaths } = dropped?.length ? { filePaths: dropped.map(String) } : await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'SysEx und MIDI', extensions: ['syx', 'mid', 'midi'] }] });
      const report = { added: [], failed: [], skipped: 0 };
      for (const file of filePaths) {
        try {
          const { messages, skipped } = parseSysexFile(new Uint8Array(await fs.readFile(file)));
          if (!messages.length) throw new Error('kein SysEx gefunden');
          report.added.push(await library.add(path.parse(file).name, Buffer.from(joinMessages(messages))));
          report.skipped += skipped;
        } catch (e) {
          report.failed.push(`${path.basename(file)}: ${e.message}`);
        }
      }
      return report;
    },
    async 'sysex:export'(id) {
      const entry = (await library.list()).find((e) => e.id === id);
      if (!entry) throw new Error('Dump nicht gefunden');
      const { filePath } = await dialog.showSaveDialog(win, { defaultPath: `${safeName(entry.name)}.syx` });
      if (filePath) await fs.copyFile(library.file(id), filePath);
      return Boolean(filePath);
    },
  };
  // Fehler als Wert übergeben, damit die Oberfläche den reinen Text anzeigen kann.
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, ...args) => {
      try { return { value: await fn(...args) }; } catch (e) { return { error: e.message }; }
    });
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 800, minWidth: 940, minHeight: 600,
    backgroundColor: '#272645',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 21 },
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      backgroundThrottling: false, // MIDI-Verbindungen laufen auch im Hintergrund weiter
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (url !== pathToFileURL(page).href) event.preventDefault(); });
  win.loadFile(page);
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';
  const midiOnly = (permission) => permission === 'midi' || permission === 'midiSysex';
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(midiOnly(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => midiOnly(permission));
  if (testDir && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true); // Container ohne Schlüsselbund
  registerIpc();
  buildMenu((command) => win?.webContents.send('command', command));
  createWindow();
});
app.on('second-instance', () => { win?.restore(); win?.focus(); });
app.on('window-all-closed', () => app.quit());
