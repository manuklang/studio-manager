import fs from 'node:fs/promises';
import path from 'node:path';

const fat = (...types) => { const b = Buffer.alloc(8 + types.length * 20); b.writeUInt32BE(0xcafebabe, 0); b.writeUInt32BE(types.length, 4); types.forEach((t, i) => b.writeUInt32BE(t, 8 + i * 20)); return b; };
const thin = (t) => { const b = Buffer.alloc(32); b.writeUInt32BE(0xcffaedfe, 0); b.writeUInt32LE(t, 4); return b; };
export const ARM = 0x0100000c, X64 = 0x01000007;
export const UNIVERSAL = fat(X64, ARM), INTEL = thin(X64);

export async function bundle(dir, file, { id, version = '1.0', binary = UNIVERSAL, au } = {}) {
  const contents = path.join(dir, file, 'Contents');
  await fs.mkdir(path.join(contents, 'MacOS'), { recursive: true });
  const comp = au ? `<key>AudioComponents</key><array><dict><key>name</key><string>${au[0]}</string><key>type</key><string>${au[1]}</string><key>subtype</key><string>${au[2]}</string><key>manufacturer</key><string>${au[3]}</string></dict></array>` : '';
  await fs.writeFile(path.join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleShortVersionString</key><string>${version}</string><key>CFBundleExecutable</key><string>bin</string>${comp}</dict></plist>`);
  await fs.writeFile(path.join(contents, 'MacOS', 'bin'), binary);
}

export async function fakeMac(base) {
  const root = path.join(base, 'root'), home = path.join(base, 'home');
  const sys = path.join(root, 'Library/Audio/Plug-Ins'), usr = path.join(home, 'Library/Audio/Plug-Ins');
  await bundle(path.join(sys, 'Components'), 'Aurora EQ.component', { id: 'com.northlab.auroraeq.au', version: '3.2.1', au: ['Northlab: Aurora EQ', 'aufx', 'AurQ', 'Nrth'] });
  await bundle(path.join(sys, 'VST3/Northlab'), 'Aurora EQ.vst3', { id: 'com.northlab.auroraeq.vst3', version: '3.1.0' });
  await bundle(path.join(sys, 'VST'), 'Tape Room.vst', { id: 'com.oldgear.taperoom', version: '1.4', binary: INTEL });
  await bundle(path.join(sys, 'VST3'), 'Glas Hall.vst3', { id: 'de.klangwerk.glashall', version: '2.0' });
  await bundle(path.join(usr, 'VST3'), 'Glas Hall.vst3', { id: 'de.klangwerk.glashall', version: '2.0' });
  await bundle(path.join(usr, 'CLAP'), 'Polygon.clap', { id: 'com.northlab.polygon', version: '1.1' });
  await fs.mkdir(path.join(usr, 'Components', 'Kaputt.component'), { recursive: true });
  return { root, home };
}

const pkg = (name, author, version, system) => ({ version, versions: { [version]: { name, author, description: 'Hybrider Synthesizer', license: 'gpl-3.0', type: 'instrument', tags: ['Synth'], url: 'https://github.com/surge-synthesizer/surge', files: [{ systems: [{ type: system }] }] } } });
export const REGISTRY = { 'surge-synthesizer/surge': pkg('Surge XT', 'Surge Synth Team', '1.3.4', 'mac'), 'x/nur-windows': pkg('Nur Windows', 'X', '1.0', 'win') };

export const ABLETON = `<?xml version="1.0"?><Ableton><LiveSet>
<PluginDevice Id="1"><PluginDesc><VstPluginInfo Id="0"><WinPosX Value="1" /><PlugName Value="Tape Room" /></VstPluginInfo></PluginDesc></PluginDevice>
<PluginDevice Id="2"><PluginDesc><Vst3PluginInfo Id="0"><Preset><Vst3Preset Id="1"><Name Value="Mein Preset" /></Vst3Preset></Preset><Name Value="Aurora EQ" /></Vst3PluginInfo></PluginDesc></PluginDevice>
<AuPluginDevice Id="3"><PluginDesc><AuPluginInfo Id="0"><Name Value="Weg &amp; Fort" /><Manufacturer Value="Firma" /></AuPluginInfo></PluginDesc></AuPluginDevice>
</LiveSet></Ableton>`;
