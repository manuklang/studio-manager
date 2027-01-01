import { initCatalog } from './catalog.js';
import { initHistory } from './history.js';
import { initMidi } from './midi.js';
import { initPlugins } from './plugins.js';
import { initProjects } from './projects.js';
import { initSysex } from './sysex.js';
import { initVault } from './vault.js';

const tabs = document.querySelectorAll('nav button');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const t of tabs) {
      if (t === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      document.getElementById(t.dataset.view).hidden = t !== tab;
    }
  });
}

initHistory();
initProjects();
initCatalog();
initVault();
initPlugins();
initSysex();
initMidi();
