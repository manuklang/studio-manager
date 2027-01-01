import { diffPlugins } from '../shared/snapshots.js';
import { $, ask, el, guarded, toast } from './dom.js';
import { current, onPlugins } from './plugins.js';

const LABELS = { added: 'Neu', removed: 'Fehlt', changed: 'Geändert' };
let list = [];
let run = 0;

const label = (s) => `${new Date(s.created).toLocaleString('de', { dateStyle: 'short', timeStyle: 'short' })}, ${s.name}${s.host ? ` (${s.host})` : ''}`;
const pluginsOf = async (id) => (id ? (await studio.snapshots.get(id)).plugins : current().plugins);

async function refresh(pick) {
  list = await studio.snapshots.list();
  const options = () => [el('option', { value: '' }, 'Jetzt auf diesem Mac'), ...list.map((s) => el('option', { value: s.id }, label(s)))];
  const keep = (select, wanted) => { const old = wanted ?? select.value; select.replaceChildren(...options()); select.value = list.some((s) => s.id === old) ? old : ''; };
  keep($('history-b'));
  // Ohne Auswahl den vorletzten Stand nehmen: So zeigt die Seite gleich die jüngste Änderung.
  keep($('history-a'), pick ?? ($('history-a').value || list[1]?.id));
  await compare();
}

async function compare() {
  const turn = ++run;
  const a = $('history-a').value;
  const b = $('history-b').value;
  const [before, after] = [await pluginsOf(a), await pluginsOf(b)];
  if (turn !== run) return;
  const changes = diffPlugins(before, after);
  $('history-rows').replaceChildren(...changes.map((c) => el('tr', {}, el('td', { className: 'state' }, el('span', { className: `chip ${c.type}` }, LABELS[c.type])), el('td', {}, c.name), el('td', {}, c.format), el('td', {}, c.before || '–'), el('td', {}, c.after || '–'))));
  $('history-count').textContent = Object.entries({ added: 'neu', removed: 'fehlt', changed: 'geändert' }).map(([type, text]) => [changes.filter((c) => c.type === type).length, text]).filter(([n]) => n).map(([n, text]) => `${n} ${text}`).join(', ');
  $('history-empty').hidden = changes.length > 0;
  $('history-empty').textContent = a === b
    ? 'Wähl zwei verschiedene Stände. Nach jedem Scan mit Änderungen entsteht automatisch einer. Stände anderer Macs kannst du importieren.'
    : 'Zwischen diesen Ständen hat sich nichts geändert.';
  $('history-remove').disabled = !a;
}

export function initHistory() {
  onPlugins(() => guarded(null, refresh));
  for (const id of ['history-a', 'history-b']) $(id).addEventListener('change', () => guarded(null, compare));
  $('history-save').addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const name = await ask('Wie soll der Stand heißen?', 'Sichern', 'Vor dem Update');
    if (name) await guarded(button, async () => { await studio.snapshots.save(name); await refresh(); toast('Stand gesichert.'); });
  });
  $('history-export').addEventListener('click', (e) => guarded(e.currentTarget, async () => { if (await studio.snapshots.export($('history-a').value)) toast('Stand exportiert.'); }));
  $('history-import').addEventListener('click', (e) => guarded(e.currentTarget, async () => { const id = await studio.snapshots.import(); if (id) await refresh(id); }));
  $('history-remove').addEventListener('click', async () => {
    const snapshot = list.find((s) => s.id === $('history-a').value);
    if (snapshot && await ask(`Den Stand „${label(snapshot)}“ endgültig löschen?`, 'Löschen')) await guarded(null, async () => { await studio.snapshots.remove(snapshot.id); await refresh(); });
  });
}
