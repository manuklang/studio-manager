import { findInCatalog, outdated } from '../shared/catalog.js';
import { groupPlugins, toCsv } from '../shared/plugins.js';
import { $, action, ask, count, el, guarded, row, size, toast } from './dom.js';
import { icon } from './icons.js';

let plugins = [];
let groups = [];
let selected = null;
let catalog = null;
const scanned = new Set();
const KINDS = { instrument: 'Instrument', effect: 'Effekt', midi: 'MIDI-Effekt' };

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
const tags = load('tags');
const favorites = load('favorites');

/** Ruft `fn` nach jedem Scan oder Katalogabruf auf. */
export const onPlugins = (fn) => scanned.add(fn);
export const current = () => ({ plugins, groups, catalog });

export async function loadCatalog(refresh) {
  catalog = await studio.catalog.get(refresh);
  applyUpdates();
  render();
  scanned.forEach((fn) => fn());
  return catalog;
}

function applyUpdates() {
  for (const g of groups) {
    g.entry = catalog && findInCatalog(g, catalog.entries);
    g.old = g.entry ? outdated(g, g.entry) : [];
  }
}

const note = (name, tone, text) => el('div', { className: `note ${tone}` }, icon(name), el('span', {}, text));
const finding = (f) => note(f.type === 'broken' ? 'clear' : 'warning', f.type === 'broken' ? 'bad' : 'warn', f.text);

const matches = (g) => {
  const words = $('plugin-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${g.name} ${g.vendor} ${g.items.map((p) => p.format).join(' ')} ${(tags[g.key] ?? []).join(' ')} ${KINDS[g.kind] ?? ''}`.toLowerCase();
  if (!words.every((w) => haystack.includes(w))) return false;
  const filter = $('plugin-filter').value;
  if (filter === 'all') return true;
  if (filter === 'findings') return g.findings.length > 0;
  if (filter === 'favorite') return Boolean(favorites[g.key]);
  if (filter === 'update') return g.old.length > 0;
  if (filter in KINDS) return g.kind === filter;
  if (filter === 'off') return g.items.some((p) => !p.enabled);
  return g.items.some((p) => p.format === filter);
};

function render() {
  const visible = groups.filter(matches);
  $('plugin-rows').replaceChildren(...visible.map((g) => row(g.key === selected, () => { selected = g.key; render(); },
    el('td', {}, el('div', { className: 'name' }, icon(g.kind || 'plugins', { label: KINDS[g.kind], className: 'kind' }), g.name, favorites[g.key] && icon('star', { label: 'Favorit', className: 'filled' })), (tags[g.key] ?? []).length > 0 && el('div', { className: 'tags' }, ...tags[g.key].map((t) => el('span', { className: 'chip tag' }, t)))),
    el('td', {}, g.vendor || '–'),
    el('td', {}, ...g.items.map((p) => el('span', { className: p.enabled ? `chip ${p.format}` : 'chip off' }, p.format))),
    el('td', { className: 'num' }, size(g.size)),
    el('td', {}, g.old.length > 0 && note('update', 'update', `Update auf ${g.entry.version}`), ...g.findings.map(finding)),
  )));
  $('display-total').textContent = groups.length;
  const findings = groups.filter((g) => g.findings.length).length;
  $('display-findings').textContent = findings;
  $('display-findings').className = findings ? 'alert' : '';
  $('display-updates').textContent = catalog ? groups.filter((g) => g.old.length).length : '–';
  $('plugin-count').textContent = `${visible.length} von ${groups.length}, ${count(plugins.length, 'Datei', 'Dateien')}`;
  $('plugin-empty').hidden = visible.length > 0;
  $('plugin-empty').textContent = groups.length ? 'Kein Plug-in passt zu Suche und Filter.' : 'In den Plug-in-Ordnern dieses Macs liegt nichts.';
  renderDetail(groups.find((g) => g.key === selected));
}

function renderDetail(group) {
  const box = $('plugin-detail');
  if (!group) { box.replaceChildren(el('p', { className: 'muted' }, 'Wähl ein Plug-in, um Dateien, Versionen und Aktionen zu sehen.')); return; }
  box.replaceChildren(...[
    el('div', { className: 'title' }, icon(group.kind || 'plugins', { className: 'kind' }), el('h2', {}, group.name), el('p', { className: 'muted' }, [group.vendor || 'Hersteller unbekannt', KINDS[group.kind]].filter(Boolean).join(', '))),
    el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: Boolean(favorites[group.key]), onchange: (e) => { if (e.target.checked) favorites[group.key] = true; else delete favorites[group.key]; localStorage.setItem('favorites', JSON.stringify(favorites)); render(); } }), 'Favorit'),
    el('label', {}, 'Tags, mit Komma getrennt', el('input', { id: 'plugin-tags', value: (tags[group.key] ?? []).join(', '), onchange: (e) => {
      const list = [...new Set(e.target.value.split(',').map((t) => t.trim()).filter(Boolean))];
      if (list.length) tags[group.key] = list; else delete tags[group.key];
      localStorage.setItem('tags', JSON.stringify(tags));
      render();
    } })),
    group.old.length > 0 && el('div', { className: 'item' }, note('update', 'update', `Version ${group.entry.version} ist verfügbar, installiert ist ${[...new Set(group.old.map((p) => p.version))].join(' / ')}.`),
      el('div', { className: 'actions' }, action('open', 'Website öffnen', { onclick: () => guarded(null, () => studio.catalog.open(group.entry.slug)) }))),
    ...group.findings.map(finding),
    ...group.items.map(renderFile),
  ].filter(Boolean));
}

function renderFile(p) {
  const output = el('pre', { hidden: true });
  const component = p.components[0];
  return el('div', { className: 'item' },
    el('h3', {}, `${p.format} ${p.version}${p.enabled ? '' : ' (deaktiviert)'}`),
    el('p', { className: 'muted' }, [p.archs.map((a) => (a === 'arm64' ? 'Apple-Chip' : a === 'x86_64' ? 'Intel' : a)).join(' + '), size(p.size), p.scope === 'system' ? 'für alle Benutzer' : 'nur dieser Benutzer'].filter(Boolean).join(', ')),
    component && el('p', { className: 'muted' }, `AU-Kennung: ${component.type} ${component.subtype} ${component.manufacturer}`),
    el('p', { className: 'path' }, p.path),
    el('div', { className: 'actions' },
      !p.symlink && action('power', p.enabled ? 'Deaktivieren' : 'Aktivieren', { onclick: (e) => toggle(p, e.currentTarget) }),
      action('folder', 'Im Finder zeigen', { onclick: () => guarded(null, () => studio.plugins.reveal(p.path)) }),
      component && p.enabled && action('check', 'AU prüfen', {
        onclick: (e) => guarded(e.currentTarget, async () => {
          output.hidden = false;
          output.textContent = 'Die Prüfung läuft und kann einige Minuten dauern …';
          try {
            const result = await studio.plugins.validate(p.path);
            output.textContent = `${result.ok ? 'Bestanden' : 'Nicht bestanden'}\n\n${result.output}`;
          } catch (error) { output.hidden = true; throw error; }
        }),
      })),
    output);
}

async function toggle(p, button) {
  const text = p.enabled
    ? `${p.name} (${p.format}) deaktivieren? Die Datei wandert in den Ordner „Plug-Ins (Unused)“, gelöscht wird nichts. Deine DAW findet sie nach dem nächsten Scan nicht mehr.`
    : `${p.name} (${p.format}) wieder aktivieren? Die Datei wandert zurück in den Plug-in-Ordner.`;
  if (!await ask(text, p.enabled ? 'Deaktivieren' : 'Aktivieren')) return;
  await guarded(button, async () => {
    await studio.plugins.toggle(p.path);
    await scan();
    toast(`${p.name} (${p.format}) ist jetzt ${p.enabled ? 'deaktiviert' : 'aktiv'}. Starte deine DAW neu.`);
  });
}

async function scan() {
  $('plugin-count').textContent = 'Plug-ins werden gelesen …';
  const result = await studio.plugins.scan();
  plugins = result.plugins;
  groups = groupPlugins(plugins);
  applyUpdates();
  render();
  scanned.forEach((fn) => fn());
  if (result.errors.length) toast(`${result.errors.length} Ordner nicht lesbar, zum Beispiel ${result.errors[0].path}`);
}

export function initPlugins() {
  $('plugin-search').addEventListener('input', render);
  $('plugin-filter').addEventListener('change', render);
  $('plugin-scan').addEventListener('click', (e) => guarded(e.currentTarget, scan));
  $('plugin-export').addEventListener('click', (e) => guarded(e.currentTarget, async () => { if (await studio.plugins.export(toCsv(plugins))) toast('CSV gesichert.'); }));
  $('plugin-updates').addEventListener('click', (e) => guarded(e.currentTarget, async () => {
    await loadCatalog(true);
    const found = groups.filter((g) => g.entry).length;
    const old = groups.filter((g) => g.old.length).length;
    toast(`${count(old, 'Update', 'Updates')} gefunden. Geprüft wurden ${found} von ${groups.length} Plug-ins; das offene Register kennt nur freie Plug-ins.`);
  }));
  guarded($('plugin-scan'), async () => { await scan(); await loadCatalog(false); });
}
