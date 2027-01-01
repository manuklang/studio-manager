// MIDI-Nachrichten lesen und für Verbindungen umformen.

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (n) => `${NOTES[n % 12]}${Math.floor(n / 12) - 2}`; // C3 = 60

const CC = { 0: 'Bank MSB', 1: 'Modulation', 2: 'Breath', 7: 'Volume', 10: 'Pan', 11: 'Expression', 32: 'Bank LSB', 64: 'Sustain', 71: 'Resonanz', 74: 'Cutoff', 120: 'All Sound Off', 121: 'Reset Controller', 123: 'All Notes Off' };
const SYSTEM = { 0xf1: 'MTC', 0xf2: 'Songposition', 0xf3: 'Songwahl', 0xf6: 'Tune Request', 0xf8: 'Clock', 0xfa: 'Start', 0xfb: 'Weiter', 0xfc: 'Stopp', 0xfe: 'Active Sensing', 0xff: 'Reset' };

/** kind: note | cc | program | bend | pressure | sysex | clock | system */
export function decode(data) {
  const [status, a = 0, b = 0] = data;
  if (status === 0xf0) return { kind: 'sysex', channel: null, type: 'SysEx', detail: `${data.length} Bytes` };
  if (status >= 0xf0) {
    const kind = status === 0xf8 || status === 0xfe ? 'clock' : 'system';
    return { kind, channel: null, type: SYSTEM[status] ?? 'System', detail: status === 0xf2 ? String(a | (b << 7)) : '' };
  }
  const channel = (status & 0x0f) + 1;
  switch (status & 0xf0) {
    case 0x80: return { kind: 'note', channel, type: 'Note aus', detail: `${noteName(a)}  Vel ${b}` };
    case 0x90: return b === 0
      ? { kind: 'note', channel, type: 'Note aus', detail: noteName(a) }
      : { kind: 'note', channel, type: 'Note an', detail: `${noteName(a)}  Vel ${b}` };
    case 0xa0: return { kind: 'pressure', channel, type: 'Poly Pressure', detail: `${noteName(a)}  ${b}` };
    case 0xb0: return { kind: 'cc', channel, type: `CC ${a}`, detail: `${CC[a] ? CC[a] + '  ' : ''}${b}` };
    case 0xc0: return { kind: 'program', channel, type: 'Programmwechsel', detail: String(a + 1) };
    case 0xd0: return { kind: 'pressure', channel, type: 'Aftertouch', detail: String(a) };
    case 0xe0: return { kind: 'bend', channel, type: 'Pitch Bend', detail: String((a | (b << 7)) - 8192) };
    default: return { kind: 'system', channel: null, type: 'Unbekannt', detail: '' };
  }
}

/** Wendet die Regeln einer Verbindung an. Liefert null, wenn die Nachricht nicht weitergeht. */
export function transform(data, route) {
  const status = data[0];
  if (status >= 0xf0) {
    if (status === 0xf0) return route.sysex ? data : null;
    return route.clock ? data : null;
  }
  const channel = (status & 0x0f) + 1;
  if (route.fromChannel && route.fromChannel !== channel) return null;
  const out = Uint8Array.from(data);
  if (route.toChannel) out[0] = (status & 0xf0) | (route.toChannel - 1);
  const type = status & 0xf0;
  // Der Bereich gilt für die gespielte Taste, also vor dem Transponieren.
  if (type >= 0x80 && type <= 0xa0 && (data[1] < (route.low ?? 0) || data[1] > (route.high ?? 127))) return null;
  if (route.transpose && type >= 0x80 && type <= 0xa0) {
    const note = data[1] + route.transpose;
    if (note < 0 || note > 127) return null;
    out[1] = note;
  }
  return out;
}

/** Erkennt Rückkopplungen: true, sobald in einer Sekunde mehr als `limit` Nachrichten fließen. */
export function createRateGuard(limit = 4000) {
  let start = 0;
  let count = 0;
  return (now) => {
    if (now - start >= 1000) { start = now; count = 0; }
    return ++count > limit;
  };
}

/** Sucht einen gespeicherten Anschluss: erst per ID, dann per eindeutigem Namen. */
export function findPort(ports, ref) {
  const byId = ports.find((p) => p.id === ref.id);
  if (byId) return byId;
  const byName = ports.filter((p) => p.name === ref.name);
  return byName.length === 1 ? byName[0] : null;
}
