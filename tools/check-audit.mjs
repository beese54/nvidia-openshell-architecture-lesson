#!/usr/bin/env node
// Checks the evidence in tasks/audit_v12/*.md.
//
// For every row:   | ID | Claim | Evidence | Status |
//   - the id starts with the file's prefix, and ids run 1..N with no gaps or repeats
//   - the status is VERIFIED, INF or UNVERIFIED
//   - a VERIFIED row has at least one citation, or names a VERIFIED row it rests on
//   - an INF row names what it rests on
//   - every other row it names (RT42, GW36 ...) exists
//   - every  SRC12 `path:line` "quote"  citation is true: the quoted words are in that file
//     of the clone, within a few lines of the line given
//
// It reads only. Usage:
//   node tools/check-audit.mjs            all files
//   node tools/check-audit.mjs RT PL      only these prefixes
//   node tools/check-audit.mjs --quiet    counts only

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIT = join(ROOT, 'tasks', 'audit_v12');
const CLONE = join(ROOT, '.cache', 'openshell-v0.1.12');
const NEAR = 6; // lines either side of the cited line in which the quote may start
const STATUSES = new Set(['VERIFIED', 'INF', 'UNVERIFIED']);

const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const only = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase());

if (!existsSync(CLONE)) {
  console.error('The clone is missing. Make it with:\n  git clone --depth 1 --branch v0.1.12 https://github.com/NVIDIA/OpenShell.git .cache/openshell-v0.1.12');
  process.exit(2);
}

// Markdown and MDX are written with straight or curly quotes, non-breaking spaces and
// wrapped lines. Compare on a form that ignores those and nothing else.
function norm(s) {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/ /g, ' ')
    .replace(/\\\|/g, '|')
    .replace(/\s+/g, ' ')
    .trim();
}

// Split a table row on bars that are not escaped and not inside backticks.
function cells(line) {
  const out = [];
  let cur = '';
  let tick = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '`') tick = !tick;
    if (c === '\\' && line[i + 1] === '|') { cur += '\\|'; i++; continue; }
    if (c === '|' && !tick) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out.slice(1, -1).map(s => s.trim());
}

const fileCache = new Map();
function linesOf(rel) {
  if (!fileCache.has(rel)) {
    const p = join(CLONE, rel);
    fileCache.set(rel, existsSync(p) ? readFileSync(p, 'utf8').split(/\r?\n/) : null);
  }
  return fileCache.get(rel);
}

// SRC12 `path:line` "quote"   (also  path:line-line )
const CITE = /SRC12\s+`([^`:]+):(\d+)(?:-(\d+))?`\s+"((?:[^"\\]|\\.)*)"/g;

const problems = [];
const counts = { files: 0, rows: 0, VERIFIED: 0, INF: 0, UNVERIFIED: 0, cites: 0, citesOk: 0 };
const fail = (file, id, msg) => problems.push(`${file} ${id}: ${msg}`);

const allFiles = readdirSync(AUDIT).filter(f => /^[A-Z]{2}\.md$/.test(f)).sort();
const files = allFiles.filter(f => !only.length || only.includes(f.slice(0, 2)));

// Every row id in every file, with its status, so a row that rests on other rows can be checked.
const known = new Map();
const prefixes = new Set(allFiles.map(f => f.slice(0, 2)));
for (const f of allFiles) {
  const prefix = f.slice(0, 2);
  for (const raw of readFileSync(join(AUDIT, f), 'utf8').split(/\r?\n/)) {
    if (!raw.startsWith('|')) continue;
    const c = cells(raw);
    if (c.length >= 4 && new RegExp(`^${prefix}\\d+$`).test(c[0])) {
      known.set(c[0], c[c.length - 1].split(/[\s(]/)[0]);
    }
  }
}
const REF = /\b([A-Z]{2})(\d+)\b/g;

for (const f of files) {
  counts.files++;
  const prefix = f.slice(0, 2);
  const text = readFileSync(join(AUDIT, f), 'utf8');
  let expect = 1;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.startsWith('|')) continue;
    const c = cells(raw);
    if (c.length < 4) continue;
    const id = c[0];
    if (!new RegExp(`^${prefix}\\d+$`).test(id)) continue; // header, rule, or another table
    counts.rows++;
    const n = Number(id.slice(2));
    if (n !== expect) fail(f, id, `expected ${prefix}${expect} here (ids must run 1..N in order)`);
    expect = n + 1;

    const status = c[c.length - 1].split(/[\s(]/)[0];
    if (!STATUSES.has(status)) { fail(f, id, `status "${c[c.length - 1]}" is not VERIFIED, INF or UNVERIFIED`); continue; }
    counts[status]++;

    const evidence = c.slice(2, c.length - 1).join(' | ');
    const hasAny = /\b(SRC12|WEB|DOC|OBS)\b/.test(evidence);

    // Rows named as support, anywhere in the row: each must exist.
    const refs = new Set();
    for (const m of c.slice(1).join(' ').matchAll(REF)) {
      const ref = m[1] + m[2];
      if (!prefixes.has(m[1]) || ref === id) continue;
      refs.add(ref);
      counts.refs = (counts.refs || 0) + 1;
      if (!known.has(ref)) fail(f, id, `names row ${ref}, which does not exist`);
    }
    const restsOnVerified = [...refs].some(r => known.get(r) === 'VERIFIED');
    if (status === 'VERIFIED' && !hasAny && !restsOnVerified) {
      fail(f, id, refs.size
        ? 'VERIFIED, but none of the rows it names is VERIFIED'
        : 'VERIFIED with no SRC12, WEB, DOC or OBS citation and no supporting row');
    }
    if (status === 'INF' && !hasAny && !refs.size) fail(f, id, 'INF must name the rows or sources it rests on');
    if (/\bSRC12\b/.test(evidence) && ![...evidence.matchAll(CITE)].length) {
      fail(f, id, 'SRC12 citation is not in the form  SRC12 `path:line` "quote"');
    }

    for (const m of evidence.matchAll(CITE)) {
      counts.cites++;
      const [, rel, l1, l2, quoteRaw] = m;
      const lines = linesOf(rel.trim());
      if (!lines) { fail(f, id, `file not in the clone: ${rel}`); continue; }
      const from = Number(l1);
      const to = l2 ? Number(l2) : from;
      if (from < 1 || from > lines.length) { fail(f, id, `${rel} has ${lines.length} lines; line ${from} cited`); continue; }
      const quote = norm(quoteRaw.replace(/\\"/g, '"'));
      if (quote.length < 3) { fail(f, id, `quote too short to check: "${quoteRaw}"`); continue; }
      // An ellipsis in a quote means "words left out": check each piece, in order.
      const pieces = quote.split(/\s*(?:\.\.\.|…)\s*/).filter(p => p.length >= 3);
      const lo = Math.max(0, from - 1 - NEAR);
      const hi = Math.min(lines.length, to + NEAR + 3);
      const windowText = norm(lines.slice(lo, hi).join(' '));
      let at = 0;
      let ok = true;
      for (const p of pieces) {
        const i = windowText.indexOf(p, at);
        if (i < 0) { ok = false; break; }
        at = i + p.length;
      }
      if (ok) { counts.citesOk++; continue; }
      // Say whether the words exist elsewhere in the file: a wrong line is a smaller fault.
      const whole = norm(lines.join(' '));
      const elsewhere = pieces.every(p => whole.includes(p));
      let where = '';
      if (elsewhere) {
        const first = pieces[0].slice(0, 40);
        const ln = lines.findIndex(x => norm(x).includes(first));
        where = ln >= 0 ? ` (the words are in the file near line ${ln + 1})` : ' (the words are in the file, on other lines)';
      }
      fail(f, id, `quote not found at ${rel}:${from}${where}: "${quoteRaw.slice(0, 90)}"`);
    }
  }
  if (expect === 1) fail(f, '-', 'no rows found');
}

if (!quiet) for (const p of problems) console.log(p);
console.log(
  `${counts.files} files, ${counts.rows} rows: ${counts.VERIFIED} verified, ${counts.INF} inferred, ${counts.UNVERIFIED} unverified. ` +
  `${counts.citesOk} of ${counts.cites} source quotes found at the cited place. ` +
  `${counts.refs || 0} references to other rows checked. ${problems.length} problems.`
);
process.exit(problems.length ? 1 : 0);
