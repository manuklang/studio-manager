import { $, action, ask, el, guarded, toast } from './dom.js';
import { setLabel } from './icons.js';

async function refresh() {
  const entries = (await studio.vault.list()).sort((a, b) => a.product.localeCompare(b.product, 'de'));
  $('vault-empty').hidden = entries.length > 0;
  $('vault-rows').replaceChildren(...entries.map((e) => {
    const serial = el('td', { className: 'mono' }, e.hasSerial ? '••••••••' : '–');
    return el('tr', {}, el('td', {}, e.product), el('td', {}, e.vendor || '–'), el('td', {}, e.account || '–'), serial, el('td', {}, e.note || '–'),
      el('td', {}, el('div', { className: 'actions' },
        e.hasSerial && action('eye', 'Zeigen', { onclick: (ev) => guarded(ev.currentTarget, async () => {
          const button = ev.currentTarget;
          const hidden = button.textContent === 'Zeigen';
          serial.textContent = hidden ? await studio.vault.secret(e.id) : '••••••••';
          setLabel(button, hidden ? 'hide' : 'eye', hidden ? 'Verbergen' : 'Zeigen');
        }) }),
        e.hasSerial && action('copy', 'Kopieren', { onclick: () => guarded(null, async () => { await studio.vault.copy(e.id); toast('Seriennummer kopiert.'); }) }),
        action('trash', 'Löschen', { className: 'danger', onclick: async () => { if (await ask(`Die Lizenz für „${e.product}“ endgültig löschen?`, 'Löschen')) await guarded(null, async () => { await studio.vault.remove(e.id); await refresh(); }); } }))));
  }));
}

export function initVault() {
  $('vault-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    guarded(form.querySelector('button'), async () => { await studio.vault.add(Object.fromEntries(new FormData(form))); form.reset(); await refresh(); });
  });
  // Erst beim Öffnen laden, damit macOS nicht schon beim Start nach dem Schlüsselbund fragt.
  document.querySelector('[data-view=vault]').addEventListener('click', () => guarded(null, refresh));
}
