import { $, count, el, guarded } from './dom.js';
import { current, loadCatalog, onPlugins } from './plugins.js';

const MAX = 200;

function render() {
  const { catalog, groups } = current();
  const installed = new Set(groups.map((g) => g.entry?.slug).filter(Boolean));
  const words = $('catalog-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (catalog?.entries ?? []).filter((e) => {
    if ($('catalog-new').checked && installed.has(e.slug)) return false;
    const text = `${e.name} ${e.author} ${e.type} ${e.tags.join(' ')} ${e.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  $('catalog-rows').replaceChildren(...hits.slice(0, MAX).map((e) => el('tr', {},
    el('td', {}, e.name, el('div', { className: 'muted' }, e.author)), el('td', {}, e.description), el('td', {}, e.version), el('td', {}, e.license),
    el('td', {}, el('button', { onclick: () => guarded(null, () => studio.catalog.open(e.slug)) }, 'Website')))));
  $('catalog-count').textContent = catalog ? `${count(hits.length, 'Plug-in', 'Plug-ins')}${hits.length > MAX ? `, die ersten ${MAX} werden gezeigt` : ''}, Stand ${new Date(catalog.loaded).toLocaleDateString('de')}` : '';
  $('catalog-load').textContent = catalog ? 'Aktualisieren' : 'Katalog laden';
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
