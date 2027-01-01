import { countDifferences, dx7Voices, hexRows, IDENTITY_REQUEST, joinMessages, manufacturer, parseIdentity, splitSysex } from '../shared/sysex.js';
import { $, action, ask, count, el, guarded, row, size, toast } from './dom.js';
import { icon, setLabel } from './icons.js';
import { onMessage, outputs } from './midi.js';

let entries = [];
let selected = null;
let compareWith = '';
let recording = null;
let sending = null;
let identifying = false;
let renderRun = 0;

const status = (text) => { $('sysex-status').textContent = text; };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function output() {
  const port = outputs().find((p) => p.id === $('sysex-out').value);
  if (!port) throw new Error('Wähl zuerst einen Ausgang.');
  return port;
}

async function refresh() {
  entries = (await studio.sysex.list()).sort((a, b) => b.created.localeCompare(a.created));
  await render();
}

async function render() {
  const words = $('sysex-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = entries.filter((e) => words.every((w) => `${e.name} ${e.maker} ${e.note}`.toLowerCase().includes(w)));
  $('sysex-count').textContent = entries.length ? `${visible.length === entries.length ? '' : `${visible.length} von `}${count(entries.length, 'Dump', 'Dumps')}` : '';
  $('sysex-rows').replaceChildren(...visible.map((e) => row(e.id === selected, () => { selected = e.id; compareWith = ''; guarded(null, render); },
    el('td', {}, e.name), el('td', {}, e.maker), el('td', { className: 'num' }, e.messages), el('td', { className: 'num' }, size(e.size)),
    el('td', {}, new Date(e.created).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' })))));
  $('sysex-empty').hidden = visible.length > 0;
  $('sysex-empty').textContent = entries.length ? 'Kein Dump passt zur Suche.' : 'Noch keine Dumps. Drück „Aufnehmen“ und starte am Synthesizer den Dump, oder zieh eine .syx-Datei ins Fenster.';
  await renderDetail();
}

async function renderDetail() {
  const turn = ++renderRun;
  const box = $('sysex-detail');
  const entry = entries.find((e) => e.id === selected);
  if (!entry) { box.replaceChildren(el('p', { className: 'muted' }, 'Wähl einen Dump, um ihn zu senden, zu vergleichen oder zu benennen.')); return; }
  const bytes = await studio.sysex.read(entry.id);
  const other = compareWith ? await studio.sysex.read(compareWith) : null;
  if (turn !== renderRun) return; // inzwischen wurde etwas anderes gewählt

  const update = (changes) => guarded(null, async () => { Object.assign(entry, await studio.sysex.update(entry.id, changes)); });
  const compare = el('select', { onchange: (e) => { compareWith = e.target.value; guarded(null, renderDetail); } },
    el('option', { value: '' }, 'Kein Vergleich'), ...entries.filter((e) => e !== entry).map((e) => el('option', { value: e.id }, e.name)));
  compare.value = compareWith;
  const rows = hexRows(bytes, other);
  const shown = rows.length * 16;
  const voices = dx7Voices(splitSysex(bytes).messages);

  box.replaceChildren(...[
    el('label', {}, 'Name', el('input', { value: entry.name, onchange: async (e) => { await update({ name: e.target.value }); await refresh(); } })),
    el('label', {}, 'Notiz', el('textarea', { value: entry.note, onchange: (e) => update({ note: e.target.value }) })),
    el('div', { className: 'actions' },
      action(sending ? 'halt' : 'send', sending ? 'Abbrechen' : 'An Gerät senden', { id: 'sysex-send', className: 'primary', onclick: () => guarded(null, () => send(entry, bytes)) }),
      action('export', 'Exportieren', { onclick: (e) => guarded(e.currentTarget, async () => { if (await studio.sysex.export(entry.id)) toast('Dump exportiert.'); }) }),
      action('trash', 'In den Papierkorb', { className: 'danger', onclick: () => remove(entry) })),
    voices.names.length > 0 && el('div', { className: 'item' }, el('h3', {}, count(voices.names.length, 'Sound für den DX7', 'Sounds für den DX7')), voices.damaged && el('p', { className: 'note warn' }, icon('warning'), 'Die Prüfsumme stimmt nicht. Der Dump ist vermutlich beschädigt.'), el('ol', { className: 'voices' }, ...voices.names.map((n) => el('li', {}, n)))),
    el('label', {}, 'Vergleichen mit', compare),
    other && el('p', { className: 'muted', id: 'sysex-diff' }, countDifferences(bytes, other) ? count(countDifferences(bytes, other), 'Byte unterscheidet sich.', 'Bytes unterscheiden sich.') : 'Beide Dumps sind identisch.'),
    el('div', { className: 'hex' }, ...rows.map((r) => el('div', {}, el('span', { className: 'muted' }, `${r.offset}  `), ...r.cells.flatMap((c) => [el('span', { className: c.changed ? 'changed' : '' }, c.value), ' ']), ' ', r.ascii))),
    Math.max(bytes.length, other?.length ?? 0) > shown && el('p', { className: 'muted' }, `Angezeigt werden die ersten ${size(shown)}. Der Vergleich zählt den ganzen Dump.`),
  ].filter(Boolean));
}

async function send(entry, bytes) {
  if (sending) { sending.cancelled = true; return; }
  const port = output();
  if (!await ask(`„${entry.name}“ an ${port.name} senden? Das kann Sounds im Gerät überschreiben. Sichere sie vorher mit „Aufnehmen“.`, 'Senden')) return;
  const job = (sending = { cancelled: false });
  const { messages } = splitSysex(bytes);
  const gap = Math.max(0, Math.min(5000, Number($('sysex-gap').value) || 0));
  let done = 0;
  setLabel($('sysex-send'), 'halt', 'Abbrechen');
  try {
    for (const message of messages) {
      if (job.cancelled) break;
      port.send(message);
      status(`Sende Nachricht ${++done} von ${messages.length} an ${port.name}`);
      if (done < messages.length) await wait(gap);
    }
    status(job.cancelled ? `Abgebrochen nach ${done} von ${messages.length} Nachrichten.` : `${done} Nachrichten an ${port.name} übergeben.`);
  } catch (e) {
    status(`Senden nach ${done} von ${messages.length} Nachrichten fehlgeschlagen.`);
    throw e;
  } finally {
    sending = null;
    if ($('sysex-send')) setLabel($('sysex-send'), 'send', 'An Gerät senden');
  }
}

async function remove(entry) {
  if (!await ask(`„${entry.name}“ in den Papierkorb legen?`, 'In den Papierkorb')) return;
  await guarded(null, async () => { await studio.sysex.remove(entry.id); selected = null; compareWith = ''; await refresh(); });
}

async function record() {
  const button = $('sysex-record');
  if (!recording) {
    recording = { port: $('sysex-in').value, messages: [], bytes: 0 };
    setLabel(button, 'halt', 'Aufnahme beenden');
    button.classList.add('danger');
    $('sysex-in').disabled = true;
    status('Warte auf SysEx. Starte den Dump am Gerät.');
    return;
  }
  const { messages } = recording;
  recording = null;
  setLabel(button, 'record', 'Aufnehmen');
  button.classList.remove('danger');
  $('sysex-in').disabled = false;
  if (!messages.length) { status('Es kam kein SysEx an. Prüf Kabel, Eingang und die SysEx-Einstellung am Gerät.'); return; }
  const name = `${manufacturer(messages[0])}, ${new Date().toLocaleString('de', { dateStyle: 'short', timeStyle: 'short' })}`;
  const entry = await studio.sysex.add(name, joinMessages(messages));
  selected = entry.id;
  compareWith = '';
  await refresh();
  status(`${messages.length} Nachrichten gesichert.`);
}

async function identify() {
  const port = output();
  identifying = true;
  status(`Frage Geräte an ${port.name} ab …`);
  port.send(IDENTITY_REQUEST);
  await wait(2000);
  if (identifying) status('Keine Antwort. Ältere Geräte kennen diese Abfrage oft nicht.');
  identifying = false;
}

export function initSysex() {
  onMessage((input, data) => {
    if (data[0] !== 0xf0) return;
    if (recording && (!recording.port || recording.port === input.id) && data.at(-1) === 0xf7) {
      recording.messages.push(data.slice());
      recording.bytes += data.length;
      status(`Empfangen: ${recording.messages.length} Nachrichten, ${size(recording.bytes)}`);
    }
    const id = identifying && parseIdentity(data);
    if (id) {
      identifying = false;
      status(`${input.name}: ${id.maker}, Familie ${id.family}, Modell ${id.model}, Version ${id.version}, Geräte-ID ${id.deviceId}`);
    }
  });
  $('sysex-record').addEventListener('click', (e) => guarded(e.currentTarget, record));
  $('sysex-identify').addEventListener('click', (e) => guarded(e.currentTarget, identify));
  $('sysex-search').addEventListener('input', () => guarded(null, render));
  $('sysex-import').addEventListener('click', () => importSysex());
  guarded(null, refresh);
}

export function importSysex(paths) {
  return guarded($('sysex-import'), async () => {
    const { added, failed, skipped } = await studio.sysex.import(paths);
    if (added.length) selected = added.at(-1).id;
    await refresh();
    if (added.length || failed.length) status([`${added.length} importiert`, skipped && `${skipped} fremde Bytes ausgelassen`, failed.length && `nicht lesbar: ${failed.join('; ')}`].filter(Boolean).join(', '));
  });
}
