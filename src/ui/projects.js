import { checkProject } from '../shared/projects.js';
import { $, count, el, guarded, row } from './dom.js';
import { current, onPlugins } from './plugins.js';
import { icon } from './icons.js';

const ICONS = { ok: 'check', disabled: 'power', other: 'warning', missing: 'clear' };
const TEXT = {
  ok: () => 'vorhanden',
  disabled: () => 'deaktiviert',
  other: (u) => `nur als ${u.formats.join(', ')} vorhanden`,
  missing: () => 'nicht gefunden',
};
let projects = [];
let selected = null;

function render() {
  for (const p of projects) { p.result = checkProject(p.used, current().plugins); p.open = p.result.filter((u) => u.status !== 'ok'); }
  projects.sort((a, b) => b.open.length - a.open.length || a.name.localeCompare(b.name, 'de'));
  $('project-rows').replaceChildren(...projects.map((p) => row(p.path === selected, () => { selected = p.path; render(); },
    el('td', {}, p.name), el('td', {}, p.daw), el('td', { className: 'num' }, p.used.length),
    el('td', { className: p.error ? 'bad' : p.open.length ? 'warn' : 'ok' }, p.error || (p.open.length ? `${p.open.length} offen` : 'Alles vorhanden')))));
  $('project-empty').hidden = projects.length > 0;

  const p = projects.find((x) => x.path === selected);
  if (!p) { $('project-detail').replaceChildren(el('p', { className: 'muted' }, 'Wähl ein Projekt, um seine Plug-ins zu sehen.')); return; }
  $('project-detail').replaceChildren(
    el('div', {}, el('h2', {}, p.name), el('p', { className: 'path' }, p.path)),
    ...[...p.open, ...p.result.filter((u) => u.status === 'ok')].map((u) => el('div', { className: 'item' },
      el('h3', {}, `${u.name} (${u.format})`), el('p', { className: `note ${u.status === 'missing' ? 'bad' : u.status === 'ok' ? 'ok' : 'warn'}` }, icon(ICONS[u.status]), TEXT[u.status](u)))),
    el('p', { className: 'muted' }, 'Verglichen werden Namen und Dateinamen. Hat ein Hersteller ein Plug-in umbenannt, kann es hier fälschlich fehlen.'));
}

export function initProjects() {
  onPlugins(render);
  render();
  $('project-open').addEventListener('click', (e) => guarded(e.currentTarget, async () => {
    const found = await studio.projects.open();
    if (!found) return;
    projects = found;
    selected = null;
    render();
    $('project-count').textContent = found.length ? `${count(found.length, 'Projekt', 'Projekte')} geprüft, ${found.filter((p) => p.open.length).length} mit offenen Punkten` : 'In der Auswahl liegt kein Projekt von Ableton Live oder REAPER.';
  }));
}
