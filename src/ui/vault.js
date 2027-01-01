import { $, action, ask, count, el, guarded, toast } from './dom.js';
import { setLabel } from './icons.js';
import { current, onPlugins } from './plugins.js';

const HIDDEN = '••••••••';
let entries = [];
let editing = null;

async function refresh() {
  entries = (await studio.vault.list()).sort((a, b) => a.product.localeCompare(b.product, 'de'));
  render();
}

const small = (name, text, props) => { const button = action(name, '', { className: 'icon-only', ...props }); setLabel(button, name, text); return button; };

function render() {
  const words = $('vault-search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = entries.filter((e) => words.every((w) => `${e.product} ${e.vendor} ${e.account} ${e.note}`.toLowerCase().includes(w)));
  $('vault-count').textContent = entries.length ? count(entries.length, 'Eintrag', 'Einträge') : '';
  $('vault-empty').hidden = visible.length > 0;
  $('vault-empty').textContent = entries.length ? 'Keine Lizenz passt zur Suche.' : 'Noch keine Lizenzen. Trag rechts die erste ein.';
  $('vault-rows').replaceChildren(...visible.map((e) => {
    const serial = el('td', { className: 'serial' }, e.hasSerial ? HIDDEN : '–');
    let shown = false;
    return el('tr', { 'aria-selected': String(e.id === editing) },
      el('td', {}, e.product, (e.vendor || e.note) && el('div', { className: 'muted' }, [e.vendor, e.note].filter(Boolean).join(', '))),
      el('td', {}, e.account || '–'), serial,
      el('td', {}, el('div', { className: 'actions' },
        e.hasSerial && small('eye', 'Zeigen', { onclick: (ev) => { const button = ev.currentTarget; guarded(button, async () => {
          shown = !shown;
          serial.textContent = shown ? await studio.vault.secret(e.id) : HIDDEN;
          setLabel(button, shown ? 'hide' : 'eye', shown ? 'Verbergen' : 'Zeigen');
        }); } }),
        e.hasSerial && small('copy', 'Kopieren', { onclick: () => guarded(null, async () => { await studio.vault.copy(e.id); toast('Seriennummer kopiert. In einer Minute verschwindet sie aus der Zwischenablage.'); }) }),
        small('edit', 'Bearbeiten', { onclick: () => edit(e) }),
        small('trash', 'Löschen', { className: 'icon-only danger', onclick: () => remove(e) }))));
  }));
}

/** Füllt das Formular mit einem Eintrag; ohne Eintrag ist es wieder leer. */
function edit(entry = null) {
  const form = $('vault-form');
  form.reset();
  editing = entry?.id ?? null;
  for (const key of ['product', 'vendor', 'account', 'note']) form.elements[key].value = entry?.[key] ?? '';
  form.elements.serial.placeholder = entry?.hasSerial ? 'Leer lassen, um sie zu behalten' : '';
  $('vault-title').textContent = entry ? 'Lizenz bearbeiten' : 'Neue Lizenz';
  $('vault-cancel').hidden = !entry;
  render();
  if (entry) form.elements.product.focus();
}

async function remove(entry) {
  if (!await ask(`Die Lizenz für „${entry.product}“ endgültig löschen?`, 'Löschen')) return;
  await guarded(null, async () => { await studio.vault.remove(entry.id); if (editing === entry.id) edit(); await refresh(); });
}

export function initVault() {
  const form = $('vault-form');
  render();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    guarded($('vault-save'), async () => { await studio.vault.save(Object.fromEntries(new FormData(form)), editing); edit(); await refresh(); });
  });
  $('vault-cancel').addEventListener('click', () => edit());
  $('vault-search').addEventListener('input', render);
  // Installierte Plug-ins als Vorschläge; der Hersteller wird dann gleich ergänzt.
  onPlugins(() => $('vault-products').replaceChildren(...current().groups.map((g) => el('option', { value: g.name }))));
  form.elements.product.addEventListener('change', (e) => {
    const match = current().groups.find((g) => g.name === e.target.value);
    if (match && !form.elements.vendor.value) form.elements.vendor.value = match.vendor;
  });
  // Erst beim Öffnen laden, damit macOS nicht schon beim Start nach dem Schlüsselbund fragt.
  document.querySelector('[data-view=vault]').addEventListener('click', () => guarded(null, refresh));
}
