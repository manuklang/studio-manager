import { checkProject, projectUsage } from '../shared/projects.js';
import { $, el, guarded, row } from './dom.js';
import { current, onPlugins, setUsage } from './plugins.js';
import { icon } from './icons.js';

const ICONS = { ok: 'check', disabled: 'power', other: 'warning', missing: 'clear' };
const TEXT = {
  ok: () => 'vorhanden',
  disabled: () => 'deaktiviert',
  other: (u) => `nur als ${u.formats.join(', ')} vorhanden`,
  missing: () => 'nicht gefunden',
};
let projects = [];
let checked = '';
let selected = null;

function render() {
  for (const p of projects) { p.result = checkProject(p.used, current().plugins); p.open = p.result.filter((u) => u.status !== 'ok'); }
  if (checked) setUsage(projectUsage(projects, current().plugins));
  projects.sort((a, b) => b.open.length - a.open.length || a.name.localeCompare(b.name, 'de'));
  $('project-rows').replaceChildren(...projects.map((p) => row(p.path === selected, () => { selected = p.path; render(); },
    el('td', {}, p.name), el('td', {}, p.daw), el('td', { className: 'num' }, p.used.length),
    el('td', { className: p.error ? 'bad' : p.open.length ? 'warn' : 'ok' }, p.error || (p.open.length ? `${p.open.length} offen` : 'Alles vorhanden')))));
  $('project-empty').hidden = projects.length > 0;
  $('project-refresh').hidden = !checked;
  $('project-count').textContent = !checked ? '' : projects.length ? `${projects.filter((p) => p.open.length).length} von ${projects.length} mit offenen Punkten, geprüft am ${new Date(checked).toLocaleString('de', { dateStyle: 'short', timeStyle: 'short' })}` : 'In der Auswahl liegt kein Projekt von Ableton Live oder REAPER.';

  const p = projects.find((x) => x.path === selected);
  if (!p) { $('project-detail').replaceChildren(el('p', { className: 'muted' }, 'Wähl ein Projekt, um seine Plug-ins zu sehen.')); return; }
  $('project-detail').replaceChildren(
    el('div', {}, el('h2', {}, p.name), el('p', { className: 'path' }, p.path)),
    ...[...p.open, ...p.result.filter((u) => u.status === 'ok')].map((u) => el('div', { className: 'item' },
      el('h3', {}, `${u.name} (${u.format})`), el('p', { className: `note ${u.status === 'missing' ? 'bad' : u.status === 'ok' ? 'ok' : 'warn'}` }, icon(ICONS[u.status]), TEXT[u.status](u)))),
    el('p', { className: 'muted' }, 'Verglichen werden Namen und Dateinamen. Hat ein Hersteller ein Plug-in umbenannt, kann es hier fälschlich fehlen.'));
}

function show(state) {
  if (!state) return;
  ({ projects, checked } = state);
  selected = null;
  render();
}

export const openProjects = (paths) => guarded($('project-open'), async () => show(await studio.projects.open(paths)));

export function initProjects() {
  onPlugins(render);
  render();
  $('project-open').addEventListener('click', () => openProjects());
  $('project-refresh').addEventListener('click', (e) => guarded(e.currentTarget, async () => show(await studio.projects.refresh())));
  guarded(null, async () => show(await studio.projects.load()));
}
