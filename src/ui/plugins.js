import { findInCatalog, outdated } from '../shared/catalog.js';
import { groupPlugins, sortGroups, toCsv } from '../shared/plugins.js';
import { $, action, ask, chips, count, el, guarded, row, size, toast } from './dom.js';
import { icon } from './icons.js';

let plugins = [];
let groups = [];
let selected = null;
let catalog = null;
let usage = null; // Datei → Projekte, sobald Projekte geprüft sind
let state = 'all';
let sort = { key: 'name', reverse: false };
const scanned = new Set();
const KINDS = { instrument: 'Instrument', effect: 'Effekt', midi: 'MIDI-Effekt' };

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
const tags = load('tags');
const favorites = load('favorites');

/** Ruft `fn` nach jedem Scan oder Katalogabruf auf. */
export const onPlugins = (fn) => scanned.add(fn);
export const current = () => ({ plugins, groups, catalog });

export function setUsage(map) { usage = map; render(); }
const projectsOf = (g) => [...new Set(g.items.flatMap((p) => usage?.get(p.path) ?? []))];

const STATES = {
  all: ['Alle', () => true],
  findings: ['Auffällig', (g) => g.findings.length > 0],
  update: ['Updates', (g) => g.old.length > 0],
  favorite: ['Favoriten', (g) => Boolean(favorites[g.key])],
  off: ['Deaktiviert', (g) => g.items.some((p) => !p.enabled)],
  unused: ['Ohne Projekt', (g) => projectsOf(g).length === 0],
};
const COLUMNS = [['name', 'Plug-in'], ['vendor', 'Hersteller'], [null, 'Formate'], ['size', 'Größe'], ['findings', 'Auffällig']];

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
  if (!STATES[state][1](g)) return false;
  if (filter === 'all') return true;
  if (filter in KINDS) return g.kind === filter;
  return g.items.some((p) => p.format === filter);
};

function render() {
  const visible = sortGroups(groups.filter(matches), sort.key, sort.reverse);
  renderHead();
  $('plugin-rows').replaceChildren(...visible.map((g) => row(g.key === selected, () => { selected = g.key; render(); },
    el('td', {}, el('div', { className: 'name' }, icon(g.kind || 'plugins', { label: KINDS[g.kind], className: 'kind' }), g.name, favorites[g.key] && icon('star', { label: 'Favorit', className: 'filled' })), (tags[g.key] ?? []).length > 0 && el('div', { className: 'tags' }, ...tags[g.key].map((t) => el('span', { className: 'chip tag' }, t)))),
    el('td', {}, g.vendor || '–'),
    el('td', {}, ...g.items.map((p) => el('span', { className: p.enabled ? `chip ${p.format}` : 'chip off' }, p.format))),
    el('td', { className: 'num' }, size(g.size)),
    el('td', {}, g.old.length > 0 && note('update', 'update', `Update auf ${g.entry.version}`), ...g.findings.map(finding)),
  )));
  $('plugin-count').textContent = visible.length === groups.length ? count(plugins.length, 'Datei', 'Dateien') : `${visible.length} von ${groups.length}`;
  $('plugin-empty').hidden = visible.length > 0;
  $('plugin-empty').textContent = groups.length ? 'Kein Plug-in passt zu Suche und Filter.' : 'In den Plug-in-Ordnern dieses Macs liegt nichts.';
  renderDetail(groups.find((g) => g.key === selected));
}

function pick(next) { state = next; render(); }

function renderHead() {
  const shown = Object.entries(STATES).filter(([id]) => id !== 'unused' || usage);
  chips($('plugin-chips'), shown.map(([id, [text, test]]) => [id, text, groups.filter(test).length]), state, pick);
  $('plugin-heads').replaceChildren(...COLUMNS.map(([key, text]) => el('th', { className: key === 'size' ? 'num' : '', ...(key && { 'aria-sort': sort.key !== key ? 'none' : sort.reverse ? 'descending' : 'ascending' }) },
    key ? el('button', { className: 'sort', 'data-sort': key, onclick: () => { sort = { key, reverse: sort.key === key && !sort.reverse }; render(); document.querySelector(`[data-sort=${key}]`).focus(); } }, text) : text)));
}

const KINDS_OF_FINDINGS = { broken: 'beschädigt', duplicate: 'doppelt installiert', version: 'mit verschiedenen Versionen', intel: 'nur für Intel' };

/** Ohne Auswahl zeigt die Karte rechts den Zustand der ganzen Sammlung. */
function renderOverview(box) {
  const flagged = groups.filter(STATES.findings[1]).length;
  const updates = groups.filter(STATES.update[1]).length;
  const lines = Object.entries(KINDS_OF_FINDINGS).map(([type, text]) => [groups.filter((g) => g.findings.some((f) => f.type === type)).length, text]).filter(([n]) => n);
  box.replaceChildren(el('div', { className: 'hero' },
    el('img', { src: 'logo.svg', alt: '', width: 72, height: 72 }),
    el('h2', {}, !groups.length ? 'Noch keine Plug-ins' : flagged ? `${count(flagged, 'Plug-in braucht', 'Plug-ins brauchen')} dich` : 'Alles in Ordnung'),
    el('p', {}, `${count(groups.length, 'Plug-in', 'Plug-ins')}, ${size(groups.reduce((n, g) => n + g.size, 0))}`),
    lines.length > 0 && el('ul', {}, ...lines.map(([n, text]) => el('li', {}, el('b', {}, n), text))),
    el('div', { className: 'actions' },
      flagged > 0 && state !== 'findings' && action('warning', 'Auffällige zeigen', { className: 'primary', onclick: () => pick('findings') }),
      updates > 0 && state !== 'update' && action('update', `${count(updates, 'Update', 'Updates')} zeigen`, { onclick: () => pick('update') }))),
  el('p', { className: 'muted' }, 'Wähl ein Plug-in, um Dateien, Versionen und Aktionen zu sehen.'));
}

function renderDetail(group) {
  const box = $('plugin-detail');
  if (!group) { renderOverview(box); return; }
  const projects = projectsOf(group);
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
    usage && note('projects', projects.length ? '' : 'muted', projects.length ? `In ${count(projects.length, 'Projekt', 'Projekten')}: ${projects.slice(0, 5).join(', ')}${projects.length > 5 ? ' …' : ''}` : 'In keinem der geprüften Projekte'),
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
