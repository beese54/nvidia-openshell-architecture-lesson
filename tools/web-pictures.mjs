#!/usr/bin/env node
// Make web copies of the pictures the author saved for a lesson, then link them.
//
//   node tools/web-pictures.mjs guide/lessons/openshell-safe-room.json
//
// For every .png, .jpg or .jpeg in guide/media/<lesson-id>/ it writes a .webp beside it, at most
// 1600 px wide, and moves the original into guide/media/<lesson-id>/originals/ (git-ignored, kept on
// this machine only). It never deletes a picture. Then it runs tools/link-media.mjs, so the page
// shows the new pictures on its next load. Safe to run again after saving more pictures.
// Needs ffmpeg on the PATH.
import { readFile, readdir, mkdir, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/web-pictures.mjs guide/lessons/<id>.json');
  process.exit(2);
}
const { id } = JSON.parse(await readFile(file, 'utf8'));
if (!/^[a-z0-9-]+$/.test(id || '')) throw new Error('lesson id is not valid');
const dir = join(root, 'guide', 'media', id);
const originals = join(dir, 'originals');
if (!existsSync(dir)) {
  console.log(`No folder ${dir}: nothing to do.`);
  process.exit(0);
}

let made = 0;
for (const name of (await readdir(dir)).sort()) {
  const m = /^([\w-]+)\.(png|jpe?g)$/i.exec(name);
  if (!m) continue;
  const src = join(dir, name);
  const out = join(dir, `${m[1]}.webp`);
  // A shell is never used; the file names come from the folder and match a strict pattern.
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src,
    '-vf', "scale='min(1600,iw)':-2", '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', out],
  { encoding: 'utf8', shell: false });
  if (r.status !== 0 || !existsSync(out)) {
    console.error(`  could not convert ${name}: ${(r.stderr || r.error || '').toString().trim()}`);
    continue;
  }
  await mkdir(originals, { recursive: true });
  await rename(src, join(originals, name));
  const kb = (s) => Math.round(s / 1024);
  console.log(`  ${name.padEnd(32)} ${String(kb((await stat(join(originals, name))).size)).padStart(5)} KB -> ${m[1]}.webp ${String(kb((await stat(out)).size)).padStart(4)} KB`);
  made++;
}
console.log(`${made} picture(s) converted; originals kept in ${originals}`);

const link = spawnSync(process.execPath, [join(root, 'tools', 'link-media.mjs'), file], { encoding: 'utf8', shell: false });
process.stdout.write(link.stdout || '');
process.stderr.write(link.stderr || '');
process.exit(link.status ?? 1);
