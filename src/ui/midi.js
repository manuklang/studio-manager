import { createRateGuard, decode, findPort, noteName, transform } from '../shared/midi.js';
import { hex } from '../shared/sysex.js';
import { $, ask, el, fillPorts, guarded, toast } from './dom.js';
import { icon, setLabel } from './icons.js';

const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

let access = null;
let routes = load('routes', []);
let scenes = load('scenes', {});
const guards = new Map();
const listeners = new Set(); // weitere Abnehmer, etwa die SysEx-Aufnahme

export const inputs = () => (access ? [...access.inputs.values()].filter((p) => p.state === 'connected') : []);
export const outputs = () => (access ? [...access.outputs.values()].filter((p) => p.state === 'connected') : []);
export const onMessage = (fn) => listeners.add(fn);

const save = () => localStorage.setItem('routes', JSON.stringify(routes));

function silence(output) {
  for (let ch = 0; ch < 16; ch++) for (const cc of [64, 120, 123]) output.send([0xb0 | ch, cc, 0]);
}
// Vor jeder Änderung einer Verbindung, sonst bleiben gehaltene Noten hängen.
function silenceRoute(route) {
  const output = findPort(outputs(), route.to);
  if (output) silence(output);
}

function receive(input, event) {
  const data = event.data;
  for (const route of routes) {
    if (!route.on || findPort(inputs(), route.from) !== input) continue;
    const output = findPort(outputs(), route.to);
    const out = output && transform(data, route);
    if (!out) continue;
    if (!guards.has(route.id)) guards.set(route.id, createRateGuard());
    if (guards.get(route.id)(performance.now())) {
      route.on = false;
      save();
      silence(output);
      renderRoutes();
      toast(`Rückkopplung: Die Verbindung ${route.from.name} → ${route.to.name} wurde ausgeschaltet.`);
      continue;
    }
    output.send(out);
  }
  for (const fn of listeners) fn(input, data);
  monitor(input, data);
}

// ---- Monitor ----
const MAX_ROWS = 500;
let pending = [];
let paused = false;

function monitor(input, data) {
  if (paused || ($('monitor-port').value && $('monitor-port').value !== input.id)) return;
  const info = decode(data);
  const kind = $('monitor-kind').value;
  if (kind === 'all' ? info.kind === 'clock' : info.kind !== kind) return;
  pending.push({ time: new Date(), port: input.name, info, data: data.slice(0, 24), cut: data.length > 24 });
  if (pending.length > MAX_ROWS) pending.shift();
}

function flushMonitor() {
  if (!pending.length) return;
  const body = $('monitor-rows');
  body.prepend(...pending.reverse().map(({ time, port, info, data, cut }) => el('tr', { title: hex(data) + (cut ? ' …' : '') },
    el('td', {}, `${time.toLocaleTimeString('de')}.${String(time.getMilliseconds()).padStart(3, '0')}`),
    el('td', {}, port), el('td', {}, info.channel ?? '–'), el('td', {}, info.type), el('td', {}, info.detail))));
  pending = [];
  while (body.rows.length > MAX_ROWS) body.lastElementChild.remove();
  $('monitor-empty').hidden = true;
}

// ---- Verbindungen ----
function change(route, key, value) {
  silenceRoute(route);
  route[key] = value;
  save();
}

function channelSelect(label, value, zero, onchange) {
  const select = el('select', { onchange: (e) => onchange(Number(e.target.value)) },
    el('option', { value: 0 }, zero), ...Array.from({ length: 16 }, (_, i) => el('option', { value: i + 1 }, `Kanal ${i + 1}`)));
  select.value = value;
  return el('label', {}, label, select);
}

function noteSelect(label, value, onchange) {
  const select = el('select', { className: 'key', onchange: (e) => onchange(Number(e.target.value)) }, ...Array.from({ length: 128 }, (_, n) => el('option', { value: n }, noteName(n))));
  select.value = value;
  return el('label', {}, label, select);
}

const badge = (kind) => el('span', { className: `badge ${kind}`, title: kind === 'in' ? 'Eingang' : 'Ausgang' }, kind.toUpperCase());

function renderRoutes() {
  const box = $('routes');
  if (!routes.length) { box.replaceChildren(el('p', { className: 'empty' }, 'Noch keine Verbindung. Wähl oben Eingang und Ausgang.')); return; }
  box.replaceChildren(...routes.map((r) => {
    const missing = [[inputs(), r.from], [outputs(), r.to]].filter(([ports, ref]) => !findPort(ports, ref)).map(([, ref]) => ref.name);
    const check = (key, label) => el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: r[key], onchange: (e) => { change(r, key, e.target.checked); if (key === 'on') e.target.closest('.route').classList.toggle('idle', !r.on); } }), label);
    return el('div', { className: r.on ? 'route' : 'route idle' },
      el('div', { className: 'route-head' }, el('strong', { className: 'cable' }, el('span', { className: 'port' }, badge('in'), r.from.name), el('i'), el('span', { className: 'port' }, badge('out'), r.to.name)), check('on', 'Aktiv'),
        el('button', { className: 'icon-only', title: 'Verbindung entfernen', 'aria-label': 'Verbindung entfernen', onclick: () => { silenceRoute(r); routes = routes.filter((x) => x !== r); save(); renderRoutes(); } }, icon('trash'))),
      missing.length > 0 && el('p', { className: 'note warn' }, icon('warning'), `Nicht angeschlossen: ${missing.join(', ')}`),
      el('div', { className: 'route-rules' },
        channelSelect('Hört auf', r.fromChannel, 'Alle Kanäle', (v) => change(r, 'fromChannel', v)),
        channelSelect('Sendet auf', r.toChannel, 'Unverändert', (v) => change(r, 'toChannel', v)),
        el('label', {}, 'Halbtöne', el('input', { type: 'number', min: -48, max: 48, value: r.transpose, onchange: (e) => { const v = Math.max(-48, Math.min(48, Math.trunc(Number(e.target.value)) || 0)); e.target.value = v; change(r, 'transpose', v); } })),
        el('div', { className: 'range' }, noteSelect('Von Taste', r.low ?? 0, (v) => change(r, 'low', v)), noteSelect('Bis Taste', r.high ?? 127, (v) => change(r, 'high', v))),
        check('clock', 'Clock und Transport'), check('sysex', 'SysEx')));
  }));
}

function renderScenes(current = '') {
  $('scene-list').replaceChildren(el('option', { value: '' }, 'Szene wählen'), ...Object.keys(scenes).sort().map((n) => el('option', { value: n }, n)));
  $('scene-list').value = current;
  $('scene-delete').disabled = !current;
}

const ref = (port) => ({ id: port.id, name: port.name });

function initRoutes() {
  $('route-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const from = inputs().find((p) => p.id === $('route-from').value);
    const to = outputs().find((p) => p.id === $('route-to').value);
    if (!from || !to) return;
    if (routes.some((r) => findPort(inputs(), r.from) === from && findPort(outputs(), r.to) === to)) { toast('Diese Verbindung gibt es schon.'); return; }
    routes.push({ id: crypto.randomUUID(), on: true, from: ref(from), to: ref(to), fromChannel: 0, toChannel: 0, transpose: 0, low: 0, high: 127, clock: true, sysex: true });
    save();
    renderRoutes();
  });
  $('panic').addEventListener('click', () => { outputs().forEach(silence); toast('Alle Noten auf allen Ausgängen gestoppt.'); });
  $('scene-save').addEventListener('click', async () => {
    const name = await ask('Unter welchem Namen sollen die Verbindungen gesichert werden?', 'Sichern', $('scene-list').value);
    if (!name) return;
    if (Object.hasOwn(scenes, name) && name !== $('scene-list').value && !await ask(`Die Szene „${name}“ überschreiben?`, 'Überschreiben')) return;
    scenes = { ...scenes, [name]: structuredClone(routes) };
    localStorage.setItem('scenes', JSON.stringify(scenes));
    renderScenes(name);
  });
  $('scene-list').addEventListener('change', (e) => {
    const name = e.target.value;
    if (name) { routes.forEach(silenceRoute); routes = structuredClone(scenes[name]); guards.clear(); save(); renderRoutes(); }
    renderScenes(name);
  });
  $('scene-delete').addEventListener('click', async () => {
    const name = $('scene-list').value;
    if (!await ask(`Die Szene „${name}“ löschen? Die aktuellen Verbindungen bleiben bestehen.`, 'Löschen')) return;
    delete scenes[name];
    localStorage.setItem('scenes', JSON.stringify(scenes));
    renderScenes();
  });
}

function refreshPorts() {
  for (const input of inputs()) input.onmidimessage = (event) => receive(input, event);
  fillPorts($('route-from'), inputs(), 'Eingang wählen');
  fillPorts($('route-to'), outputs(), 'Ausgang wählen');
  fillPorts($('monitor-port'), inputs(), 'Alle Eingänge');
  fillPorts($('sysex-in'), inputs(), 'Alle Eingänge');
  fillPorts($('sysex-out'), outputs(), 'Ausgang wählen');
  $('midi-state').replaceChildren(...[['in', inputs()], ['out', outputs()]].map(([kind, ports]) => el('span', { title: ports.map((p) => p.name).join(', ') }, badge(kind), el('b', {}, ports.length))));
  renderRoutes();
}

export async function initMidi() {
  initRoutes();
  renderScenes();
  renderRoutes();
  setInterval(flushMonitor, 60);
  $('monitor-clear').addEventListener('click', () => { pending = []; $('monitor-rows').replaceChildren(); $('monitor-empty').hidden = false; });
  $('monitor-pause').addEventListener('click', (e) => { paused = !paused; setLabel(e.currentTarget, paused ? 'play' : 'pause', paused ? 'Fortsetzen' : 'Anhalten'); });
  await guarded(null, async () => {
    try {
      access = await navigator.requestMIDIAccess({ sysex: true });
    } catch (e) {
      $('midi-state').textContent = 'MIDI ist nicht verfügbar';
      throw new Error(`MIDI ließ sich nicht starten: ${e.message}`);
    }
    access.onstatechange = refreshPorts;
    refreshPorts();
  });
}
