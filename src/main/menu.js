import { app, Menu } from 'electron';

const VIEWS = [['plugins', 'Plug-ins'], ['history', 'Verlauf'], ['projects', 'Projekte'], ['catalog', 'Entdecken'], ['vault', 'Lizenzen'], ['midi', 'MIDI'], ['sysex', 'SysEx'], ['backup', 'Sicherung']];

/** Menüleiste. `send` schickt den Befehl an die Oberfläche. */
export function buildMenu(send) {
  const item = (label, accelerator, command) => ({ label, accelerator, click: () => send(command) });
  const line = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about', label: `Über ${app.name}` }, line,
      { role: 'hide', label: `${app.name} ausblenden` }, { role: 'hideOthers', label: 'Andere ausblenden' }, { role: 'unhide', label: 'Alle einblenden' }, line,
      { role: 'quit', label: `${app.name} beenden` },
    ] },
    { label: 'Ablage', submenu: [
      item('Plug-ins neu scannen', 'CmdOrCtrl+R', 'scan'), item('Nach Updates suchen', 'CmdOrCtrl+U', 'updates'), line,
      item('Projekte prüfen …', 'CmdOrCtrl+O', 'projects'), item('SysEx importieren …', 'CmdOrCtrl+I', 'sysex'), line,
      item('Jetzt sichern', 'CmdOrCtrl+S', 'backup'), line,
      { role: 'close', label: 'Fenster schließen' },
    ] },
    { label: 'Bearbeiten', submenu: [
      { role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, line,
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }, line,
      item('Suchen', 'CmdOrCtrl+F', 'search'),
    ] },
    { label: 'Darstellung', submenu: [
      ...VIEWS.map(([id, label], i) => item(label, `CmdOrCtrl+${i + 1}`, `view:${id}`)), line,
      { role: 'togglefullscreen', label: 'Vollbild' },
    ] },
    { label: 'MIDI', submenu: [item('Panic: alle Noten stoppen', 'CmdOrCtrl+.', 'panic')] },
    { role: 'window', label: 'Fenster', submenu: [{ role: 'minimize', label: 'Im Dock ablegen' }, { role: 'zoom', label: 'Zoomen' }] },
  ]));
}
