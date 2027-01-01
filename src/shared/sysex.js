// SysEx-Dateien zerlegen, beschreiben und vergleichen.

const MAKERS = {
  '01': 'Sequential', '04': 'Moog', '06': 'Lexicon', '07': 'Kurzweil', '0F': 'Ensoniq', '10': 'Oberheim', '18': 'E-mu', '1C': 'Eventide', '33': 'Clavia (Nord)',
  '3E': 'Waldorf', '40': 'Kawai', '41': 'Roland', '42': 'Korg', '43': 'Yamaha', '44': 'Casio', '47': 'Akai', '7D': 'Nicht kommerziell', '7E': 'Universal', '7F': 'Universal Realtime',
  '00 00 0E': 'Alesis', '00 20 29': 'Focusrite/Novation', '00 20 32': 'Behringer', '00 20 33': 'Access', '00 20 3C': 'Elektron', '00 20 6B': 'Arturia',
};

export const IDENTITY_REQUEST = Uint8Array.of(0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7);
export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

function makerAt(data, i) {
  const id = hex(data.subarray(i, i + (data[i] === 0 ? 3 : 1)));
  return MAKERS[id] ?? `Unbekannt (${id})`;
}
export const manufacturer = (msg) => (msg.length > 2 ? makerAt(msg, 1) : 'Unbekannt');

/** Trennt einen Bytestrom in vollständige Nachrichten F0 … F7. `skipped` zählt alles andere. */
export function splitSysex(bytes) {
  const messages = [];
  let start = -1;
  let used = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0xf0) start = i;
    else if (b === 0xf7 && start >= 0) { messages.push(bytes.slice(start, i + 1)); used += i + 1 - start; start = -1; }
    else if (b >= 0x80) start = -1; // fremdes Statusbyte: Nachricht ist beschädigt
  }
  return { messages, skipped: bytes.length - used };
}

/** Holt SysEx aus einer Standard-MIDI-Datei. */
export function sysexFromMidiFile(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o) => String.fromCharCode(...bytes.subarray(o, o + 4));
  const stream = [];
  let pos = 8 + view.getUint32(4);
  while (pos + 8 <= bytes.length) {
    const end = Math.min(pos + 8 + view.getUint32(pos + 4), bytes.length);
    let i = pos + 8;
    if (tag(pos) === 'MTrk') {
      const varlen = () => { let v = 0; let b; do { b = bytes[i++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && i < end); return v; };
      let running = 0;
      while (i < end) {
        varlen();
        let status = bytes[i];
        if (status & 0x80) i++; else status = running;
        if (status === 0xff) { i++; const n = varlen(); i += n; }
        else if (status === 0xf0 || status === 0xf7) {
          const n = varlen();
          if (status === 0xf0) stream.push(0xf0);
          for (const b of bytes.subarray(i, Math.min(i + n, end))) stream.push(b);
          i += n;
        } else if (status >= 0x80 && status < 0xf0) {
          running = status;
          i += (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 1 : 2;
        } else break; // beschädigte Spur
      }
    }
    pos = end;
  }
  return splitSysex(Uint8Array.from(stream));
}

export function parseSysexFile(bytes) {
  return bytes.length > 14 && hex(bytes.subarray(0, 4)) === '4D 54 68 64' ? sysexFromMidiFile(bytes) : splitSysex(bytes);
}

export function joinMessages(messages) {
  const out = new Uint8Array(messages.reduce((n, m) => n + m.length, 0));
  let offset = 0;
  for (const m of messages) { out.set(m, offset); offset += m.length; }
  return out;
}

/** Antwort auf die Geräteabfrage (Universal Identity Reply). */
export function parseIdentity(msg) {
  if (msg[1] !== 0x7e || msg[3] !== 0x06 || msg[4] !== 0x02) return null;
  const i = 5 + (msg[5] === 0 ? 3 : 1);
  if (msg.length < i + 9) return null;
  return { maker: makerAt(msg, 5), deviceId: msg[2], family: msg[i] | (msg[i + 1] << 7), model: msg[i + 2] | (msg[i + 3] << 7), version: hex(msg.subarray(i + 4, i + 8)) };
}

/** Hexzeilen für die Anzeige; optional mit Abweichungen gegenüber einem zweiten Dump. */
export function hexRows(bytes, other = null, maxRows = 512) {
  const rows = [];
  const length = other ? Math.max(bytes.length, other.length) : bytes.length;
  for (let o = 0; o < length && rows.length < maxRows; o += 16) {
    const cells = [];
    for (let i = o; i < Math.min(o + 16, length); i++) cells.push({ value: i < bytes.length ? hex([bytes[i]]) : '--', changed: other ? bytes[i] !== other[i] : false });
    const ascii = Array.from(bytes.subarray(o, o + 16), (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '·')).join('');
    rows.push({ offset: o.toString(16).padStart(6, '0').toUpperCase(), cells, ascii });
  }
  return rows;
}

export function countDifferences(a, b) {
  let n = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  return n;
}

const DX7 = [
  { header: [0x09, 0x20, 0x00], size: 4096, voice: 128, name: 118 }, // Bank mit 32 Sounds
  { header: [0x00, 0x01, 0x1b], size: 155, voice: 155, name: 145 }, // einzelner Sound
];

/** Soundnamen aus Dumps im Format des Yamaha DX7 (auch TX7, Dexed, Volca FM). `damaged`: Die Prüfsumme stimmt nicht. */
export function dx7Voices(messages) {
  const names = [];
  let damaged = false;
  for (const msg of messages) {
    const kind = msg[1] === 0x43 && msg[2] < 0x10 && DX7.find((k) => msg.length === k.size + 8 && k.header.every((b, i) => msg[3 + i] === b));
    if (!kind) continue;
    const data = msg.subarray(6, 6 + kind.size);
    if ((data.reduce((n, b) => n + b, 0) + msg[6 + kind.size]) & 0x7f) damaged = true;
    for (let i = 0; i < kind.size; i += kind.voice) names.push(Array.from(data.subarray(i + kind.name, i + kind.name + 10), (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ' ')).join('').trim() || 'Ohne Namen');
  }
  return { names, damaged };
}
