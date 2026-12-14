#!/usr/bin/env node
// Checks guide/data/weakmap-plain.json against guide/data/weakmap.json.
//
// The plain file holds one plain-words version of each weak point, for a reader
// who is not technical: { about, needsReview?: { id: reason }, entries: { id: { weak, how, fix } } }.
// The technical text, the status and the sources stay in weakmap.json; this file
// only carries the words.
//
// Fails (exit 1) when:
//   - an id in weakmap.json has no plain entry, or a plain entry lacks weak, how or fix;
//   - the plain file has an id that weakmap.json does not;
//   - a field is not exactly one sentence;
//   - a field holds a backtick, a file path, a URL, a {{citation}} or an ALL-CAPS
//     acronym that is not in ALLOWED_CAPS below;
//   - a field is over its word limit, unless the id is listed under needsReview
//     (then the overrun is reported, not failed);
//   - needsReview names an id that does not exist, or gives no reason.
//
// Usage: node tools/check-weakmap-plain.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const techFile = path.join(root, 'guide/data/weakmap.json');
const plainFile = path.join(root, 'guide/data/weakmap-plain.json');

const LIMITS = { weak: 22, how: 25, fix: 22 };
const FIELDS = Object.keys(LIMITS);

// Upper-case words the plain text may use. Each one is a name the page itself
// already uses and explains; anything else must be said in words.
const ALLOWED_CAPS = new Set([
  'AI',     // the page calls the agent "an AI program" (glossary: agent)
  'NVIDIA', // the company that makes OpenShell; the page names it as such
  'OWASP',  // the security body whose agent-risk list the page cites by name
]);

const tech = JSON.parse(fs.readFileSync(techFile, 'utf8'));
const plain = JSON.parse(fs.readFileSync(plainFile, 'utf8'));

const techIds = tech.entries.map(e => e.id);
const techSet = new Set(techIds);
const entries = plain.entries || {};
const review = plain.needsReview || {};

const failures = [];
const reported = [];
const fail = (id, msg) => failures.push(`${id}: ${msg}`);

if (typeof plain.about !== 'string' || !plain.about.trim()) fail('(file)', 'missing "about"');

const words = s => s.trim().split(/\s+/).filter(Boolean).length;

const BAD = [
  [/`/, 'backtick'],
  [/\{\{|\}\}/, 'citation brace'],
  [/https?:\/\/|\bwww\.|\b[\w-]+\.(?:com|org|io|net|dev|date|ai)\b/i, 'URL or web address'],
  [/(?:^|[\s("'])(?:~|\.{1,2})?\/[\w.-]+/, 'file path'],
  [/\b[\w.-]+\/[\w.-]+\/[\w.-]*/, 'file path'],
  [/[A-Za-z]:\\|\\[\w.-]+\\/, 'file path'],
  [/\b[\w-]+\.(?:json|ya?ml|toml|sh|md|mjs|js|py|rb|txt|log|db|conf|pem|key)\b/i, 'file name'],
];

for (const id of techIds) {
  const e = entries[id];
  if (!e) { fail(id, 'no plain entry'); continue; }
  for (const f of FIELDS) {
    const s = e[f];
    if (typeof s !== 'string' || !s.trim()) { fail(id, `missing ${f}`); continue; }
    for (const [re, what] of BAD) if (re.test(s)) fail(id, `${f} has a ${what}: "${s.match(re)[0].trim()}"`);
    for (const m of s.matchAll(/\b[A-Z]{2,}s?\b/g)) {
      const w = m[0].replace(/s$/, '');
      if (!ALLOWED_CAPS.has(m[0]) && !ALLOWED_CAPS.has(w)) fail(id, `${f} has an acronym not on the allow-list: ${m[0]}`);
    }
    // One sentence: no sentence end followed by a new capitalised sentence.
    if (/[.!?]["')]?\s+[A-Z]/.test(s)) fail(id, `${f} is more than one sentence`);
    if (!/[.!?]["')]?$/.test(s.trim())) fail(id, `${f} does not end as a sentence`);
    const n = words(s);
    if (n > LIMITS[f]) {
      if (review[id]) reported.push(`${id}: ${f} has ${n} words (limit ${LIMITS[f]}), listed for review`);
      else fail(id, `${f} has ${n} words (limit ${LIMITS[f]})`);
    }
  }
  for (const k of Object.keys(e)) if (!FIELDS.includes(k)) fail(id, `unexpected field "${k}"`);
}

for (const id of Object.keys(entries)) if (!techSet.has(id)) fail(id, 'not in weakmap.json');
for (const [id, why] of Object.entries(review)) {
  if (!techSet.has(id)) fail(id, 'needsReview names an id not in weakmap.json');
  if (typeof why !== 'string' || !why.trim()) fail(id, 'needsReview gives no reason');
}

// Counts.
const all = Object.values(entries).flatMap(e => FIELDS.map(f => e?.[f]).filter(s => typeof s === 'string'));
const longest = Object.fromEntries(FIELDS.map(f => [f, Math.max(0, ...Object.values(entries).map(e => typeof e?.[f] === 'string' ? words(e[f]) : 0))]));
const byStage = {};
for (const t of tech.entries) {
  const k = `stage ${t.stage}`;
  byStage[k] ??= { ids: 0, plain: 0 };
  byStage[k].ids++;
  if (entries[t.id] && FIELDS.every(f => typeof entries[t.id][f] === 'string')) byStage[k].plain++;
}

console.log(`weak points in weakmap.json: ${techIds.length}`);
console.log(`plain entries: ${Object.keys(entries).length}; sentences: ${all.length}; words: ${all.reduce((a, s) => a + words(s), 0)}`);
console.log(`longest sentence (words): weak ${longest.weak}, how ${longest.how}, fix ${longest.fix} (limits ${LIMITS.weak}/${LIMITS.how}/${LIMITS.fix})`);
console.log(`by stage: ${Object.entries(byStage).map(([k, v]) => `${k} ${v.plain}/${v.ids}`).join(', ')}`);
console.log(`listed for review: ${Object.keys(review).length}${Object.keys(review).length ? ' (' + Object.keys(review).join(', ') + ')' : ''}`);
for (const r of reported) console.log(`  report  ${r}`);
if (failures.length) {
  console.log(`FAILED: ${failures.length} problem(s)`);
  for (const f of failures) console.log(`  fail    ${f}`);
  process.exit(1);
}
console.log('OK');
