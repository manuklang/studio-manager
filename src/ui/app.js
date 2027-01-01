import { initBackup } from './backup.js';
import { initCatalog } from './catalog.js';
import { $ } from './dom.js';
import { initHistory } from './history.js';
import { initIcons } from './icons.js';
import { initMidi } from './midi.js';
import { initPlugins } from './plugins.js';
import { initProjects, openProjects } from './projects.js';
import { importSysex, initSysex } from './sysex.js';
import { initVault } from './vault.js';

const tabs = document.querySelectorAll('nav button');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const t of tabs) {
      if (t === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      $(t.dataset.view).hidden = t !== tab;
    }
  });
}
const show = (view) => document.querySelector(`nav [data-view=${view}]`).click();

// Befehle aus der Menüleiste
const COMMANDS = {
  scan: () => { show('plugins'); $('plugin-scan').click(); },
  updates: () => { show('plugins'); $('plugin-updates').click(); },
  projects: () => { show('projects'); $('project-open').click(); },
  sysex: () => { show('sysex'); $('sysex-import').click(); },
  backup: () => { show('backup'); $('backup-run').click(); },
  panic: () => $('panic').click(),
  search: () => document.querySelector('main > section:not([hidden]) input[type=search]')?.select(),
};
studio.onCommand((command) => {
  if ($('dialog').open && command !== 'panic') return;
  if (command.startsWith('view:')) show(command.slice(5)); else COMMANDS[command]?.();
});

// Dateien und Ordner ins Fenster ziehen
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); $('drop').hidden = false; } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').hidden = true; });
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  $('drop').hidden = true;
  const paths = [...e.dataTransfer.files].map((f) => studio.pathOf(f)).filter(Boolean);
  const dumps = paths.filter((p) => /\.(syx|midi?)$/i.test(p));
  const projects = paths.filter((p) => !dumps.includes(p));
  if (dumps.length) { show('sysex'); importSysex(dumps); }
  if (projects.length) { show('projects'); openProjects(projects); }
});

if (navigator.platform.startsWith('Mac')) document.body.classList.add('mac');
initIcons();
initHistory();
initProjects();
initCatalog();
initVault();
initPlugins();
initSysex();
initMidi();
initBackup();
