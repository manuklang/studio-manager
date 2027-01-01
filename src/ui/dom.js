import { icon } from './icons.js';

export const $ = (id) => document.getElementById(id);

/** Baut ein Element. Texte landen immer als Text im Dokument, nie als HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Knopf mit Icon und Text. */
export const action = (name, text, props = {}) => el('button', props, icon(name), text);

let toastTimer;
export function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

/** Führt eine Aktion aus, sperrt solange den Knopf und zeigt Fehler an. */
export async function guarded(button, fn) {
  if (button) button.disabled = true;
  try { return await fn(); } catch (e) { toast(e.message); } finally { if (button) button.disabled = false; }
}

/** Rückfrage; mit `value` zugleich Texteingabe. Liefert null bei Abbruch. */
export function ask(text, ok, value, type = 'text') {
  const dialog = $('dialog');
  const input = $('dialog-input');
  $('dialog-text').textContent = text;
  $('dialog-ok').textContent = ok;
  input.hidden = value === undefined;
  input.type = type;
  input.value = value ?? '';
  dialog.returnValue = '';
  // Enter soll bestätigen, nicht den ersten Knopf (Abbrechen) auslösen.
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); dialog.close('ok'); } };
  dialog.showModal();
  if (value !== undefined) input.select();
  return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok' ? (value === undefined ? true : input.value.trim()) : null), { once: true }));
}

/** Auswählbare Tabellenzeile, auch per Tastatur. */
export function row(selected, onselect, ...cells) {
  return el('tr', {
    tabIndex: 0, 'aria-selected': String(selected), onclick: onselect,
    onkeydown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onselect(); }
      const next = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling : null;
      if (next) { e.preventDefault(); next.focus(); }
    },
  }, ...cells);
}

export function size(bytes) {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB'];
  let i = -1;
  do { bytes /= 1000; i++; } while (bytes >= 1000 && i < 2);
  return `${bytes.toLocaleString('de', { maximumFractionDigits: 1 })} ${units[i]}`;
}

/** Füllt eine Anschlussauswahl und behält die bisherige Wahl. */
export function fillPorts(select, ports, first) {
  const keep = select.value;
  select.replaceChildren(el('option', { value: '' }, first), ...ports.map((p) => el('option', { value: p.id }, p.name)));
  select.value = ports.some((p) => p.id === keep) ? keep : '';
}

/** Filterknöpfe; `items` sind [Wert, Text, Anzahl]. Genau einer ist gewählt. */
export function chips(box, items, value, onpick) {
  box.replaceChildren(...items.map(([id, text, n]) => el('button', { type: 'button', className: 'pick', 'aria-pressed': String(id === value), 'data-pick': id, onclick: () => { onpick(id); box.querySelector(`[data-pick="${id}"]`)?.focus(); } }, n === undefined ? text : `${text} ${n}`)));
}
