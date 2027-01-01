import { $, action, chips, count, el, guarded } from './dom.js';
import { icon, setLabel } from './icons.js';
import { current, loadCatalog, onPlugins } from './plugins.js';

const MAX = 200;
const KINDS = { instrument: 'Instrument', effect: 'Effekt' };
const PICKS = [['all', 'Alle'], ['instrument', 'Instrumente'], ['effect', 'Effekte'], ['other', 'Sonstige']];
let kind = 'all';

function render() {
  const { catalog, groups } = current();
  const installed = new Set(groups.map((g) => g.entry?.slug).filter(Boolean));
  const words = $('catalog-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (catalog?.entries ?? []).filter((e) => {
    if (kind !== 'all' && (e.type in KINDS ? e.type : 'other') !== kind) return false;
    if ($('catalog-new').checked && installed.has(e.slug)) return false;
    const text = `${e.name} ${e.author} ${e.type} ${e.tags.join(' ')} ${e.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  chips($('catalog-chips'), PICKS, kind, (next) => { kind = next; render(); });
  $('catalog-rows').replaceChildren(...hits.slice(0, MAX).map((e) => el('tr', {},
    el('td', {}, el('div', { className: 'name' }, icon(e.type in KINDS ? e.type : 'plugins', { label: KINDS[e.type], className: 'kind' }), el('div', {}, e.name, el('div', { className: 'muted' }, e.author)))), el('td', {}, e.description), el('td', {}, e.version), el('td', {}, e.license),
    el('td', {}, action('open', 'Website', { onclick: () => guarded(null, () => studio.catalog.open(e.slug)) })))));
  $('catalog-count').textContent = catalog ? `${count(hits.length, 'Plug-in', 'Plug-ins')}${hits.length > MAX ? `, die ersten ${MAX} werden gezeigt` : ''}, Stand ${new Date(catalog.loaded).toLocaleDateString('de')}` : '';
  setLabel($('catalog-load'), catalog ? 'refresh' : 'import', catalog ? 'Aktualisieren' : 'Katalog laden');
  $('catalog-empty').hidden = hits.length > 0;
  $('catalog-empty').textContent = catalog ? 'Kein Plug-in passt zur Suche.' : 'Der Katalog „Open Audio Stack“ sammelt freie Plug-ins. Er wird erst geladen, wenn du auf „Katalog laden“ klickst; deine Plug-in-Liste bleibt dabei auf dem Mac.';
}

export function initCatalog() {
  onPlugins(render);
  render();
  $('catalog-search').addEventListener('input', render);
  $('catalog-new').addEventListener('change', render);
  $('catalog-load').addEventListener('click', (e) => guarded(e.currentTarget, () => loadCatalog(true)));
}
