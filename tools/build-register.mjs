#!/usr/bin/env node
// Compiles the weak-point register (tasks/audit_v12/WP.md) into register/weak-points.json, the
// one file the guide, the Inspector and Upkeep read. The markdown is the source of truth; this
// tool only reads it, and fails when an entry is missing a field the register promises.
//
//   node tools/build-register.mjs           write the file, print one summary line
//   node tools/build-register.mjs --check   write nothing; exit 1 if the file on disk differs
//                                           from a fresh build (says which ids), or if an
//                                           entry is missing a field
//
// Shape (specification.json, lessonFile.additions.weakPoints): a JSON array, one entry per line,
// in register order:
//   { id, stage, stageName, component, kind, weak, usedBy[], how, stops, stoppedBy, check:{ how,
//     canRun }, fix, limit?, asi[], rows[], status, inspector:{ check, control, testedOn } }
//   kind       the Kind column as written: part | setting | process | person
//   usedBy     the "Who can use it" words
//   stops      the "What stops it" cell as prose; stoppedBy is null when that cell says nothing
//              stops it ("nothing ..."), otherwise the audit rows the cell names (possibly [],
//              in which case the prose is all there is)
//   limit      present when the weak point begins with a condition ("Only when ...", "On the
//              Kubernetes driver only ...", "Withdrawn: ..."): that first sentence
//   rows       the audit rows named in the Evidence column ("none" gives [])
//   status     verified | inferred | unverified | withdrawn
//   inspector  check:   the Inspector check that answers this entry ("WPnn"), or null when none
//                       is written (it then answers "unknown"; canRun "no" answers
//                       "cannot-be-checked")
//              control: "positive" when tools/check-inspector.mjs plants a weakness that the
//                       check must find and a clean case it must pass
//                       (watch/test/fixtures/controls.json); otherwise "untested"
//              testedOn: "docker-wsl2" for a check run on the author's machine, "written from
//                       the docs, not run" for Podman, microVM and Kubernetes checks, null when
//                       there is no check
// No timestamp, fixed order: a rebuild from unchanged inputs is byte-identical.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_REL = 'tasks/audit_v12/WP.md';
const OUT_REL = 'register/weak-points.json';
const CONTROLS_REL = 'watch/test/fixtures/controls.json';
const CHECKS_REL = 'watch/lib/checks.mjs';
const OUT = join(ROOT, OUT_REL);

const argv = process.argv.slice(2);
const opt = { check: false };
for (const a of argv) {
  if (a === '--check') opt.check = true;
  else { console.error(`unknown argument: ${a}\nusage: node tools/build-register.mjs [--check]`); process.exit(2); }
}

// Split a table row on bars that are not escaped and not inside backticks (as tools/check-audit.mjs).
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
const tidy = s => s.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const list = s => (s && s.toLowerCase() !== 'none' ? s.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean) : []);

// Row ids in a cell; "CR16 to CR22" names every row between.
function rowIds(text) {
  const out = [];
  const add = id => { if (!out.includes(id)) out.push(id); };
  const masked = text.replace(/`[^`]*`/g, ' ');
  const rest = masked.replace(/\b([A-Z]{2})(\d+)\s+to\s+\1(\d+)\b/g, (m, p, a, b) => {
    for (let n = Number(a); n <= Number(b); n++) add(p + n);
    return ' ';
  });
  for (const m of rest.matchAll(/\b(RT|GW|CR|PL|LG|UP|OW|VS|WP)\d+\b/g)) add(m[0]);
  return out;
}

const STATUS = { VERIFIED: 'verified', INF: 'inferred', UNVERIFIED: 'unverified' };
const KINDS = ['part', 'setting', 'process', 'person'];
const CAN = ['yes', 'partly', 'no'];

function build() {
  const text = readFileSync(join(ROOT, SRC_REL), 'utf8');
  const problems = [];
  const entries = [];
  const seen = new Set();
  let stage = null;
  let stageName = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^#{2,3} Stage (\d): ([A-Za-z -]+?)(?: \((?:added|added entries)\))?\s*$/.exec(line);
    if (h) { stage = Number(h[1]); stageName = h[2].trim(); continue; }
    if (/^## /.test(line) && !/^## Stage/.test(line) && !/^## Added after reconciliation/.test(line)) stage = null;
    if (!line.startsWith('| WP')) continue;
    const c = cells(line);
    const id = c[0];
    if (!/^WP\d+$/.test(id)) continue;
    if (c.length !== 13) { problems.push(`${id}: ${c.length} cells where the register has 13`); continue; }
    if (seen.has(id)) problems.push(`${id}: appears twice`);
    seen.add(id);
    if (stage === null) problems.push(`${id}: not under a "Stage" heading`);
    const weak = tidy(c[3]);
    const statusWord = c[12].split(/[\s(]/)[0];
    let status = STATUS[statusWord];
    if (!status) problems.push(`${id}: status "${c[12]}" is not VERIFIED, INF or UNVERIFIED`);
    if (/^withdrawn:/i.test(weak)) status = 'withdrawn';
    const stops = tidy(c[6]);
    const e = {
      id,
      stage,
      stageName,
      component: tidy(c[1]),
      kind: c[2].trim(),
      weak,
      usedBy: list(tidy(c[4])),
      how: tidy(c[5]),
      stops,
      stoppedBy: /^nothing\b/i.test(stops) ? null : rowIds(c[6]),
      check: { how: tidy(c[7]), canRun: c[8].trim() },
      fix: tidy(c[9]),
    };
    // A condition the weak point depends on: "Only when/where/on/for/with ...", "On Kubernetes ...",
    // "On the VM driver ...", "On an install that ...", "Withdrawn: ...". Kept up to its colon or full stop.
    if (/^(Only (?:when|where|on|for|with|in)\b|On (?:the )?(?:Kubernetes|macOS|VM driver|Kubernetes driver|an install|these three drivers)\b|Withdrawn:)/.test(weak)) {
      e.limit = weak.split(/(?<=[.:])\s/)[0];
    }
    e.asi = list(tidy(c[10]));
    e.rows = list(c[11]).length ? rowIds(c[11]) : [];
    e.status = status || 'unverified';
    // Every field the register promises must be there.
    for (const k of ['component', 'weak', 'how', 'stops', 'fix']) if (!e[k]) problems.push(`${id}: "${k}" is empty`);
    if (!e.usedBy.length) problems.push(`${id}: "Who can use it" is empty`);
    if (!e.check.how) problems.push(`${id}: "Check" is empty`);
    if (!CAN.includes(e.check.canRun)) problems.push(`${id}: "Can check" is "${e.check.canRun}", not yes, partly or no`);
    if (!KINDS.includes(e.kind)) problems.push(`${id}: kind "${e.kind}" is not one of ${KINDS.join(', ')}`);
    if (!e.rows.length && c[11].trim().toLowerCase() !== 'none') problems.push(`${id}: Evidence names no row and does not say "none"`);
    entries.push(e);
  }
  // Coverage: every stage, every kind, people included.
  for (let s = 1; s <= 9; s++) if (!entries.some(e => e.stage === s)) problems.push(`stage ${s} has no entry`);
  for (const k of KINDS) if (!entries.some(e => e.kind === k)) problems.push(`no entry of kind "${k}"`);
  // The stated number counts the published entries: a withheld stub (tools/withhold.mjs) keeps only its id.
  const stated = /lists (\d+) weak points/.exec(text);
  const published = entries.filter(e => !/^WP\d+: withheld until /.test(e.weak)).length;
  if (stated && Number(stated[1]) !== published) problems.push(`the file says ${stated[1]} weak points; ${published} published entries were read`);
  return { entries, problems };
}

async function inspectorInfo() {
  const controlsPath = join(ROOT, CONTROLS_REL);
  const controls = existsSync(controlsPath) ? JSON.parse(readFileSync(controlsPath, 'utf8')) : { controls: [] };
  const withControl = new Set();
  for (const c of controls.controls || []) {
    const kinds = new Set((c.cases || []).map(x => x.expect));
    if (kinds.has('weak') && kinds.has('sound')) for (const id of [].concat(c.ids || c.id)) withControl.add(id);
  }
  let checks = {};
  const checksPath = join(ROOT, CHECKS_REL);
  if (existsSync(checksPath)) ({ CHECKS: checks } = await import(pathToFileURL(checksPath).href));
  return { withControl, checks };
}

function serialise(entries) {
  return `[\n${entries.map(e => JSON.stringify(e)).join(',\n')}\n]\n`;
}

const { entries, problems } = build();
const { withControl, checks } = await inspectorInfo();
for (const e of entries) {
  const ch = checks[e.id];
  e.inspector = {
    check: ch && e.check.canRun !== 'no' ? e.id : null,
    control: ch && withControl.has(e.id) ? 'positive' : 'untested',
    testedOn: ch && e.check.canRun !== 'no' ? (ch.docsOnly ? 'written from the docs, not run' : 'docker-wsl2') : null,
  };
}
for (const id of withControl) if (!entries.some(e => e.id === id)) problems.push(`${CONTROLS_REL} has a control for ${id}, which is not in the register`);
for (const id of Object.keys(checks)) if (!entries.some(e => e.id === id)) problems.push(`${CHECKS_REL} has a check for ${id}, which is not in the register`);
const fresh = serialise(entries);

const count = (f) => entries.reduce((t, e) => { const k = f(e); t[k] = (t[k] || 0) + 1; return t; }, {});
const fmt = t => Object.entries(t).map(([k, v]) => `${k} ${v}`).join(', ');
const machine = entries.filter(e => e.check.canRun !== 'no');
const summary = verb => `${verb} ${OUT_REL}: ${entries.length} entries in ${new Set(entries.map(e => e.stage)).size} stages ` +
  `(kinds: ${fmt(count(e => e.kind))}; can check: ${fmt(count(e => e.check.canRun))}). ` +
  `Inspector checks for ${machine.filter(e => e.inspector.check).length} of the ${machine.length} entries a machine can check; ` +
  `${entries.filter(e => e.inspector.control === 'positive').length} with a positive control. ${Buffer.byteLength(fresh)} bytes.`;

if (problems.length) {
  console.log(`${SRC_REL}: ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const p of problems) console.log(`  ${p}`);
}

if (opt.check) {
  if (!existsSync(OUT)) { console.log(`${OUT_REL} is missing. Build it with: node tools/build-register.mjs`); process.exit(1); }
  const disk = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n');
  if (disk === fresh && !problems.length) { console.log(summary('up to date:')); process.exit(0); }
  if (disk !== fresh) {
    let old = [];
    try { old = JSON.parse(disk); } catch (e) { console.log(`${OUT_REL} is not valid JSON: ${e.message}`); process.exit(1); }
    const byId = new Map(old.map(e => [e.id, e]));
    const diff = [];
    for (const e of entries) {
      const o = byId.get(e.id);
      if (!o) diff.push(`${e.id}: in the register, not in the file`);
      else if (JSON.stringify(o) !== JSON.stringify(e)) diff.push(`${e.id}: ${Object.keys({ ...o, ...e }).filter(k => JSON.stringify(o[k]) !== JSON.stringify(e[k])).join(', ')} differ`);
      byId.delete(e.id);
    }
    for (const id of byId.keys()) diff.push(`${id}: in the file, not in the register`);
    if (!diff.length) diff.push('the entries are the same; only the layout differs');
    console.log(`${OUT_REL} is out of date: ${diff.length} difference${diff.length === 1 ? '' : 's'}.`);
    for (const d of diff.slice(0, 100)) console.log(`  ${d}`);
    console.log('Rebuild with: node tools/build-register.mjs');
  }
  process.exit(1);
}
if (problems.length) { console.log('Not written: fix the register first.'); process.exit(1); }
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, fresh);
console.log(summary('wrote'));
