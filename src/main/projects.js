import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { parseAbleton, parseReaper } from '../shared/projects.js';

const unzip = promisify(gunzip);
const MAX_BYTES = 400e6;

async function findProjects(target, out, depth = 0) {
  const stat = await fs.stat(target).catch(() => null);
  if (stat?.isFile()) { if (/\.(als|rpp)$/i.test(target)) out.push(target); return; }
  if (!stat?.isDirectory() || depth > 8) return;
  for (const entry of await fs.readdir(target, { withFileTypes: true }).catch(() => [])) {
    // Sicherungskopien der DAWs und versteckte Ordner auslassen.
    if (entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name === 'Backup') continue;
    await findProjects(path.join(target, entry.name), out, depth + 1);
  }
}

export async function readProjects(targets) {
  const files = [];
  for (const target of targets) await findProjects(target, files);
  const projects = [];
  for (const file of files) {
    const ableton = /\.als$/i.test(file);
    const project = { path: file, name: path.basename(file), daw: ableton ? 'Ableton Live' : 'REAPER', used: [], error: '' };
    try {
      let data = await fs.readFile(file);
      if (ableton && data[0] === 0x1f && data[1] === 0x8b) data = await unzip(data, { maxOutputLength: MAX_BYTES });
      project.used = ableton ? parseAbleton(data.toString('utf8')) : parseReaper(data.toString('utf8'));
    } catch {
      project.error = 'Datei ist nicht lesbar';
    }
    projects.push(project);
  }
  return projects;
}
