#!/usr/bin/env node
// Takes every weak point listed in guide/data/withheld.json out of every published file, and keeps
// the full text on this machine only, in local/withheld/<id>.md (local/ is git-ignored).
//
//   node tools/withhold.mjs          do it, then rebuild what is built from the register
//   node tools/withhold.mjs --dry    say what would change; change nothing
//
// For each listed id it looks in every tracked file that names it (git grep -w) and:
//   tasks/audit_v12/WP.md         the register row becomes one stub row whose weak point is
//                                 "WPnn: withheld until OpenShell's maintainers have answered a
//                                 private report." (the id keeps its place, so ids still run 1..N);
//                                 a change-log line "- WPnn: ..." becomes "- " and that stub
//   guide/data/weakmap-plain.json the plain-words entry is removed (JSON holds no comment)
//   register/weak-points.json,    built from WP.md: the lines are kept locally, then the files are
//   guide/data/claims.json,       rebuilt (tools/build-register.mjs, tools/build-claims.mjs,
//   guide/data/weakmap.json,      tools/build-weakmap.mjs --example), which leaves the stub in the
//   guide/data/example-report.json  first two and the id out of the map and the example
//   guide/lessons/*.json          the id is taken out of each {{...}} list of sources
//   any other .md file            a line whose subject is the id ("- WPnn: ...", "| WPnn | ...")
//                                 becomes the stub; elsewhere the id is replaced by "a withheld
//                                 entry". Every such line is printed, so the author can read what
//                                 the line still says around it.
// Code and test data (watch/, upkeep/, tools/, guide/src/, other JSON) are not edited: when an id is
// named there, nothing at all is changed and the places are listed, so the check or control can be
// taken out by hand first. Running it again is safe: an id already withheld has only stubs left.
// Afterwards, node tools/check-public.mjs must pass.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry');
const WITHHELD_REL = 'guide/data/withheld.json';
const REGISTER_MD = 'tasks/audit_v12/WP.md';
const PLAIN = 'guide/data/weakmap-plain.json';
const DERIVED = ['register/weak-points.json', 'guide/data/claims.json', 'guide/data/weakmap.json', 'guide/data/example-report.json'];
const STUB = (id) => `${id}: withheld until OpenShell's maintainers have answered a private report`;
const OUT_DIR = join(ROOT, 'local', 'withheld');

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const ids = (JSON.parse(read(WITHHELD_REL)).ids || []);
if (ids.some((id) => !/^WP\d+$/.test(id))) { console.log(`${WITHHELD_REL} lists an id that is not WPnn.`); process.exit(2); }
if (!ids.length) { console.log(`${WITHHELD_REL} lists no id; nothing to withhold.`); process.exit(0); }

const filesNaming = (id) => {
  try { return git('grep', '-l', '-w', '-I', id, '--', '.').split(/\r?\n/).filter(Boolean); } catch { return []; }
};
const isStubLine = (id, l) => l.includes(STUB(id));
const idRe = (id) => new RegExp(`\\b${id}\\b`);
const idReG = (id) => new RegExp(`\\b${id}\\b`, 'g');

// The register's table cells (bars inside backticks do not split), as tools/build-register.mjs reads them.
function cells(line) {
  const out = []; let cur = ''; let tick = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '`') tick = !tick;
    if (c === '\\' && line[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '|' && !tick) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out.slice(1, -1).map((s) => s.trim());
}
const stubRow = (id, kind) => `| ${id} | Withheld | ${kind} | ${STUB(id)}. | withheld | Withheld. | nothing | Withheld. | no | Withheld. | none | none | UNVERIFIED |`;

// ---- plan every change first; refuse the whole run if any place cannot be handled ----------------

const plan = new Map();   // rel -> { lines, crlf, changes: [{ n, before, after|null }], json? }
const kept = new Map();   // id -> [{ rel, n, text }]
const refused = [];
const review = [];
const load = (rel) => {
  if (!plan.has(rel)) { const raw = read(rel); plan.set(rel, { crlf: raw.includes('\r\n'), lines: raw.replace(/\r\n/g, '\n').split('\n'), touched: false }); }
  return plan.get(rel);
};
const keep = (id, rel, n, text) => { if (!kept.has(id)) kept.set(id, []); kept.get(id).push({ rel, n, text }); };

for (const id of ids) {
  for (const rel of filesNaming(id)) {
    if (rel === WITHHELD_REL) continue;
    const f = load(rel);
    const hits = f.lines.map((l, i) => [l, i]).filter(([l]) => idRe(id).test(l) && !isStubLine(id, l));
    if (!hits.length) continue;
    if (rel === REGISTER_MD || (/\.md$/.test(rel) && !/^(watch|upkeep|tools|guide\/src)\//.test(rel))) {
      for (const [l, i] of hits) {
        keep(id, rel, i + 1, l);
        const c = l.startsWith('|') ? cells(l) : null;
        if (rel === REGISTER_MD && c && c[0] === id && c.length === 13) { f.lines[i] = stubRow(id, c[2]); }
        else if (c && c[0] === id) { f.lines[i] = `| ${id} | ${STUB(id)}. |`; }
        else if (new RegExp(`^(\\s*[-*]\\s+)(?:\\*\\*)?${id}\\b`).test(l)) { f.lines[i] = l.replace(new RegExp(`^(\\s*[-*]\\s+).*$`), `$1${STUB(id)}.`); }
        else { f.lines[i] = l.replace(idReG(id), 'a withheld entry'); review.push(`${rel}:${i + 1}: ${id} replaced by "a withheld entry"; read what the line still says`); }
        f.touched = true;
      }
    } else if (rel === PLAIN) {
      const j = JSON.parse(f.lines.join('\n'));
      if (j.entries && j.entries[id]) keep(id, rel, 0, JSON.stringify({ [id]: j.entries[id] }, null, 2));
      if (j.needsReview && j.needsReview[id]) keep(id, rel, 0, JSON.stringify({ needsReview: { [id]: j.needsReview[id] } }, null, 2));
      if (j.entries) delete j.entries[id];
      if (j.needsReview) delete j.needsReview[id];
      const text = JSON.stringify(j, null, 2);
      if (idRe(id).test(text)) { refused.push(`${rel}: ${id} is named outside its own entry`); continue; }
      f.lines = (text + '\n').split('\n').slice(0, -1).concat(['']);
      f.touched = true;
    } else if (DERIVED.includes(rel)) {
      for (const [l, i] of hits) keep(id, rel, i + 1, l);   // rebuilt below
    } else if (/^guide\/lessons\/.*\.json$/.test(rel)) {
      for (const [l, i] of hits) {
        const after = l.replace(/\{\{([A-Za-z0-9_, -]+)\}\}/g, (m, list) => {
          const rest = list.split(',').map((s) => s.trim()).filter((s) => s && s !== id);
          return rest.length ? `{{${rest.join(',')}}}` : '';
        }).replace(/ {2,}/g, ' ');
        if (idRe(id).test(after)) { refused.push(`${rel}:${i + 1}: ${id} is named outside a {{...}} list of sources`); continue; }
        keep(id, rel, i + 1, l);
        f.lines[i] = after;
        f.touched = true;
      }
    } else {
      for (const [, i] of hits) refused.push(`${rel}:${i + 1}: ${id} is named in code or test data`);
    }
  }
}

if (refused.length) {
  console.log('Nothing was changed. These places name a withheld id and are not edited by this tool:');
  for (const r of refused) console.log(`  ${r}`);
  console.log('Take the check, control or text out by hand (keep a copy under local/), then run this again.');
  process.exit(1);
}

const moved = [...kept.entries()];
if (!moved.length) { console.log(`Nothing to move: ${ids.join(', ')} ${ids.length === 1 ? 'is' : 'are'} already withheld everywhere.`); process.exit(0); }
for (const [id, list] of moved) console.log(`${id}: ${list.length} line${list.length === 1 ? '' : 's'} in ${new Set(list.map((x) => x.rel)).size} files to local/withheld/${id}.md`);
for (const r of review) console.log(`  review: ${r}`);
if (DRY) { console.log('Dry run: nothing written.'); process.exit(0); }

// ---- write: the kept text first, then the stubs, then rebuild -----------------------------------

mkdirSync(OUT_DIR, { recursive: true });
const today = new Date().toISOString().slice(0, 10);
for (const [id, list] of moved) {
  const file = join(OUT_DIR, `${id}.md`);
  const head = existsSync(file) ? '' : `# ${id}: withheld, kept on this machine only\n\nWhat tools/withhold.mjs took out of the published files. To publish it again, put each line back where it was, take ${id} out of ${WITHHELD_REL}, and rebuild.\n`;
  const body = list.map((x) => `\n## ${x.rel}${x.n ? `, line ${x.n}` : ''} (moved ${today})\n\n\`\`\`\n${x.text}\n\`\`\`\n`).join('');
  appendFileSync(file, head + body);
}
for (const [rel, f] of plan) {
  if (!f.touched) continue;
  const text = f.lines.join('\n');
  writeFileSync(join(ROOT, rel), f.crlf ? text.replace(/\n/g, '\r\n') : text);
}
const run = (...a) => { const out = execFileSync(process.execPath, a, { cwd: ROOT, encoding: 'utf8' }); console.log(out.trim().split('\n').pop().slice(0, 200)); };
run('tools/build-register.mjs');
run('tools/build-claims.mjs');
run('tools/build-weakmap.mjs', '--example');
console.log(`Done. The full text is in local/withheld/ (git-ignored). Now run: node tools/check-public.mjs`);
