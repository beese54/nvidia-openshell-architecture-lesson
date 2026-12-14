#!/usr/bin/env node
// Stops one machine's details, and withheld weak points, from being published.
//
//   node tools/check-public.mjs                 every file git would track (tracked + new, not ignored)
//   node tools/check-public.mjs --range A..B    every line added by every commit in A..B, history
//                                               included (the pre-push hook): a value removed in a
//                                               later commit is still published by the earlier one
//   --values <file>     read the machine's values from <file> (default local/machine-values.txt)
//   --withheld <file>   read the withheld ids from <file> (default guide/data/withheld.json)
//
// It fails (exit 1), printing file:line for each hit, when a line holds
//   - a value from local/machine-values.txt: what one machine has installed (versions, a distro
//     name), one per line; blank lines and lines starting with # are skipped. That file is under
//     local/, so it is git-ignored and never published. Values are matched as written, and not
//     inside a longer number ("1.2.3" is not found in "11.2.3", "1.2.30" or "1.2.3.4").
//     The value itself is never printed, only its line number in the values file, so the output
//     can be shown anywhere.
//   - an id listed in guide/data/withheld.json (WPnn), anywhere but in that file, unless the line
//     is the stub tools/withhold.mjs leaves: "WPnn: withheld until OpenShell's maintainers have
//     answered a private report".
// If local/machine-values.txt is missing or holds no value, it says so and fails: a check with
// nothing to look for would pass anything.
//
// It reads only. It is one net, beside tools/check-secrets.mjs; both run in the pre-push hook.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 8 * 1024 * 1024;
const WITHHELD_REL = 'guide/data/withheld.json';
export const STUB = (id) => `${id}: withheld until OpenShell's maintainers have answered a private report`;

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

// ---- what to look for -------------------------------------------------------------------------

const valuesFile = resolve(ROOT, opt('--values', 'local/machine-values.txt'));
if (!existsSync(valuesFile)) {
  console.log(`No list of this machine's values at ${valuesFile.startsWith(ROOT) ? valuesFile.slice(ROOT.length + 1).replace(/\\/g, '/') : valuesFile}.`);
  console.log('Create local/machine-values.txt (git-ignored) with one installed value per line, such as each');
  console.log('version your machine runs and its distribution name, then run this again. Nothing was checked.');
  process.exit(1);
}
const values = [];
readFileSync(valuesFile, 'utf8').split(/\r?\n/).forEach((raw, i) => {
  const v = raw.trim();
  if (v && !v.startsWith('#')) values.push({ n: i + 1, v });
});
if (!values.length) {
  console.log('local/machine-values.txt holds no value (only blank lines or comments). Nothing was checked.');
  process.exit(1);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const valueRes = values.map(({ n, v }) => ({ n, re: new RegExp(`(?<![0-9.])${esc(v)}(?![0-9]|\\.[0-9])`) }));

const withheldFile = resolve(ROOT, opt('--withheld', WITHHELD_REL));
let ids = [];
if (existsSync(withheldFile)) {
  try { ids = JSON.parse(readFileSync(withheldFile, 'utf8')).ids || []; } catch (e) { console.log(`${WITHHELD_REL} is not valid JSON: ${e.message}`); process.exit(1); }
}
const bad = ids.filter((id) => !/^WP\d+$/.test(id));
if (bad.length) { console.log(`${WITHHELD_REL} lists ids that are not WPnn: ${bad.join(', ')}`); process.exit(1); }
const idRes = ids.map((id) => ({ id, re: new RegExp(`\\b${id}\\b`), stub: STUB(id) }));

// ---- scanning ---------------------------------------------------------------------------------

const findings = [];
function scanLine(path, n, line) {
  for (const { n: vn, re } of valueRes) if (re.test(line)) findings.push(`${path}:${n}: a value from local/machine-values.txt (its line ${vn})`);
  if (path === WITHHELD_REL) return;
  for (const { id, re, stub } of idRes) if (re.test(line) && !line.includes(stub)) findings.push(`${path}:${n}: the withheld id ${id}`);
}
function scanText(path, text, nums) {
  if (text.includes('\u0000')) return; // binary
  text.split(/\r?\n/).forEach((l, i) => scanLine(path, nums ? nums[i] : i + 1, l));
}

let scope;
if (args.includes('--range')) {
  const range = opt('--range');
  if (!range || !range.includes('..')) { console.log('usage: node tools/check-public.mjs --range A..B'); process.exit(2); }
  const [a, b] = range.split('..');
  // A base that is a tree (the empty tree, when the remote has nothing in common) means "all of B's history".
  let isTree = false;
  try { isTree = git('cat-file', '-t', a).trim() === 'tree'; } catch {}
  const revs = isTree ? [b] : [range];
  scope = `every line added by the commits in ${isTree ? `${b} and all its history` : range}`;
  let path = null, n = 0;
  const log = git('log', '-p', '--format=', '--unified=0', '--no-color', '--no-ext-diff', ...revs, '--');
  for (const l of log.split(/\r?\n/)) {
    if (l.startsWith('+++ ')) { path = l.startsWith('+++ b/') ? l.slice(6) : null; continue; }
    if (l.startsWith('diff --git') || l.startsWith('--- ')) continue;
    const h = l.match(/^@@ -\S+ \+(\d+)/);
    if (h) { n = Number(h[1]); continue; }
    if (path && l.startsWith('+')) scanLine(path, n++, l.slice(1));
  }
} else {
  scope = 'every file git would track';
  for (const p of git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    const abs = join(ROOT, p);
    if (!existsSync(abs) || !statSync(abs).isFile() || statSync(abs).size > MAX_BYTES) continue;
    scanText(p, readFileSync(abs, 'utf8'));
  }
}

const uniq = [...new Set(findings)];
for (const f of uniq) console.log(f);
console.log(uniq.length
  ? `\n${uniq.length} line${uniq.length === 1 ? '' : 's'} in ${scope} would publish this machine's details or a withheld weak point. Make them general, or run tools/withhold.mjs for a withheld id.`
  : `Clean: ${scope} checked against ${values.length} machine value${values.length === 1 ? '' : 's'} and ${ids.length} withheld id${ids.length === 1 ? '' : 's'}.`);
process.exit(uniq.length ? 1 : 0);
