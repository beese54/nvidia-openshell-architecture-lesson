#!/usr/bin/env node
// Fill guide/data/withheld.json from the author's private notes, for the author to run.
//
//   node tools/withheld-from-private.mjs          show which weak points would be withheld
//   node tools/withheld-from-private.mjs --write  also write them into guide/data/withheld.json
//
// The private notes (contrib/private/, git-ignored) hold the items meant only for OpenShell's
// private reporting form. They cite audit rows (UP12, RT16, ...) but not weak-point ids. This
// reads only the audit-row ids out of them, finds every weak point in register/weak-points.json
// that cites any of those rows, and prints the weak-point ids and counts. It never prints a word
// of the notes. Overlap is counted generously: a weak point that shares even one row is withheld,
// because withholding too much is the safe direction until the maintainers answer.
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const fromAt = process.argv.indexOf('--from');   // for tests: another folder of notes
const PRIVATE = fromAt > 0 ? process.argv[fromAt + 1] : join(ROOT, 'contrib', 'private');
const REGISTER = join(ROOT, 'register', 'weak-points.json');
const WITHHELD = join(ROOT, 'guide', 'data', 'withheld.json');

const register = JSON.parse(readFileSync(REGISTER, 'utf8'));
const prefixes = [...new Set(register.flatMap((e) => (e.rows || []).map((r) => r.replace(/[0-9]+$/, ''))))];
const rowPattern = new RegExp(`\\b(?:${prefixes.join('|')})[0-9]{1,4}\\b`, 'g');

let files;
try { files = readdirSync(PRIVATE).filter((f) => statSync(join(PRIVATE, f)).isFile()); }
catch { console.error('No contrib/private/ folder here.'); process.exit(1); }

const rows = new Set();
for (const f of files) for (const m of readFileSync(join(PRIVATE, f), 'utf8').matchAll(rowPattern)) rows.add(m[0]);

const hits = register.filter((e) => (e.rows || []).some((r) => rows.has(r))).map((e) => e.id);
const byNumber = (a, b) => Number(a.slice(2)) - Number(b.slice(2));
hits.sort(byNumber);

console.log(`private files read: ${files.length}; audit rows cited: ${rows.size}; weak points citing them: ${hits.length} of ${register.length}`);
console.log(hits.join(' ') || '(none)');

if (process.argv.includes('--write')) {
  const w = JSON.parse(readFileSync(WITHHELD, 'utf8'));
  w.ids = [...new Set([...(w.ids || []), ...hits])].sort(byNumber);
  writeFileSync(WITHHELD, JSON.stringify(w, null, 2) + '\n');
  console.log(`written: ${w.ids.length} ids in guide/data/withheld.json. Next: node tools/withhold.mjs, then node tools/check-public.mjs`);
}
