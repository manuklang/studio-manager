import { mergeSettings } from '../shared/settings.js';
import { $, action, ask, count, el, guarded, size, toast } from './dom.js';
import { icon, setLabel } from './icons.js';

const KEYS = ['tags', 'favorites', 'routes', 'scenes'];
const settings = () => Object.fromEntries(KEYS.map((key) => { try { return [key, JSON.parse(localStorage.getItem(key))]; } catch { return [key, null]; } }));
const when = (iso) => new Date(iso).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' });
const small = (name, text, props) => { const button = action(name, '', { className: 'icon-only', ...props }); setLabel(button, name, text); return button; };

const contentText = (c) => [
  c.dumps && count(c.dumps, 'SysEx-Dump', 'SysEx-Dumps'), c.states && count(c.states, 'Stand', 'Stände'),
  c.presets && count(c.presets, 'Preset', 'Presets'), c.licences && count(c.licences, 'Lizenz', 'Lizenzen'),
].filter(Boolean).join(', ');

async function refresh() {
  const state = await studio.backup.state();
  $('backup-count').textContent = state.files.length ? count(state.files.length, 'Datei', 'Dateien') : '';
  $('backup-empty').hidden = state.files.length > 0;
  $('backup-empty').textContent = !state.folder ? 'Wähl rechts einen Ordner für die Sicherungen, am besten auf einem anderen Laufwerk.'
    : state.reachable ? 'In diesem Ordner liegt noch keine Sicherung.' : 'Der Ordner ist nicht erreichbar. Ist das Laufwerk angeschlossen?';
  $('backup-folder').textContent = state.folder || 'Noch keiner gewählt';
  $('backup-every').value = state.every;
  $('backup-presets').checked = state.presets;
  $('backup-password').placeholder = state.hasPassword ? 'Gespeichert' : '';
  $('backup-password-clear').hidden = !state.hasPassword;
  $('backup-licences').className = `note ${state.hasLicences && !state.hasPassword ? 'warn' : 'muted'}`;
  $('backup-licences').replaceChildren(icon(state.hasPassword ? 'check' : 'warning'), el('span', {}, state.hasPassword
    ? 'Lizenzen werden verschlüsselt mitgesichert. Merk dir das Passwort: Auf einem neuen Mac brauchst du es.'
    : 'Ohne Passwort fehlen die Lizenzen in der Sicherung.'));
  $('backup-rows').replaceChildren(...state.files.map((f) => el('tr', {},
    el('td', {}, when(f.created), f.auto && el('div', { className: 'muted' }, 'Automatisch')), el('td', {}, f.host), el('td', { className: 'num' }, size(f.size)),
    el('td', {}, el('div', { className: 'actions' },
      action('history', 'Zurückspielen', { onclick: (e) => restore(f.name, e.currentTarget) }),
      small('folder', 'Im Finder zeigen', { onclick: () => guarded(null, () => studio.backup.reveal(f.name)) }),
      small('trash', 'In den Papierkorb', { className: 'icon-only danger', onclick: async () => {
        if (await ask(`Die Sicherung vom ${when(f.created)} in den Papierkorb legen?`, 'In den Papierkorb')) await guarded(null, async () => { await studio.backup.remove(f.name); await refresh(); });
      } }))))));
  return state;
}

const configure = (changes) => guarded(null, async () => { try { await studio.backup.configure(changes); } finally { await refresh(); } });

async function choose() {
  return guarded($('backup-choose'), async () => { const chosen = await studio.backup.folder(); await refresh(); return chosen; });
}

async function create() {
  if (!(await studio.backup.state()).folder && !await choose()) return;
  await guarded($('backup-run'), async () => {
    const { contents } = await studio.backup.create(settings());
    await refresh();
    const text = contentText(contents);
    toast(`Gesichert${text ? `: ${text}` : ''}.`);
  });
}

async function restore(name, button) {
  await guarded(button, async () => {
    const info = await studio.backup.open(name);
    if (!info) return;
    try {
      const text = contentText(info.contents);
      if (!await ask(`Sicherung vom ${when(info.created)} (${info.host}) zurückspielen?${text ? ` Darin: ${text}.` : ''} Ergänzt wird nur, was hier fehlt. Vorhandenes bleibt unverändert.`, 'Zurückspielen')) return;
      let result;
      let password; // ohne Angabe gilt das gespeicherte
      if (info.contents.licences && !info.hasPassword) password = await ask('Passwort für die Lizenzen in dieser Sicherung. Mit „Abbrechen“ bleiben die Lizenzen außen vor.', 'Weiter', '', 'password');
      while (!result) {
        try { result = await studio.backup.restore(password); } catch (e) {
          if (!info.contents.licences || password === null || !/Passwort/.test(e.message)) throw e;
          password = await ask(`${e.message} Mit „Abbrechen“ bleiben die Lizenzen außen vor.`, 'Weiter', '', 'password');
        }
      }
      for (const [key, value] of Object.entries(mergeSettings(settings(), result.settings))) localStorage.setItem(key, JSON.stringify(value));
      const added = contentText(result.added);
      // Neu laden, damit alle Bereiche den ergänzten Stand zeigen.
      sessionStorage.setItem('restored', added ? `Zurückgespielt: ${added}. Einstellungen sind ergänzt.` : 'Zurückgespielt. Dateien und Einträge waren schon vollständig, Einstellungen sind ergänzt.');
      location.reload();
    } finally { await studio.backup.close(); }
  });
}

async function automatic() {
  try { if (await studio.backup.create(settings(), true)) await refresh(); } catch (e) { toast(e.message); }
}

export function initBackup() {
  $('backup-run').addEventListener('click', create);
  $('backup-open').addEventListener('click', (e) => restore(null, e.currentTarget));
  $('backup-choose').addEventListener('click', choose);
  $('backup-every').addEventListener('change', async (e) => { await configure({ every: e.target.value }); automatic(); });
  $('backup-presets').addEventListener('change', (e) => configure({ presets: e.target.checked }));
  $('backup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const field = $('backup-password');
    if (!field.value) { toast('Gib zuerst ein Passwort ein.'); return; }
    await configure({ password: field.value });
    field.value = '';
  });
  $('backup-password-clear').addEventListener('click', () => configure({ password: '' }));
  document.querySelector('[data-view=backup]').addEventListener('click', () => guarded(null, refresh));
  const message = sessionStorage.getItem('restored');
  if (message) { sessionStorage.removeItem('restored'); document.querySelector('[data-view=backup]').click(); toast(message); } else guarded(null, refresh);
  automatic();
  setInterval(automatic, 36e5);
}
