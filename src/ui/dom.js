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

export function star() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', 'star');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Favorit');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M10 2.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.3l-4.6 2.5.9-5.2L2.5 8l5.2-.7z');
  svg.append(path);
  return svg;
}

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
export function ask(text, ok, value) {
  const dialog = $('dialog');
  const input = $('dialog-input');
  $('dialog-text').textContent = text;
  $('dialog-ok').textContent = ok;
  input.hidden = value === undefined;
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
