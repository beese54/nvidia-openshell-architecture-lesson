#!/usr/bin/env node
// Proves that the starter kit (guide/kit/) holds the text the page shows, for every one of the
// 2,048 combinations of answers, byte for byte.
//
// For each combination, the page's text comes from tools/kit-source.mjs: the rules resolved by
// guide/src/rules.js, the checklist rendered by the plan section's own functions and read as the
// reader sees it (it fails if plan.js stops showing these fields that way). The kit's files are
// read as they are on disk; nothing here uses tools/build-kit.mjs. Then:
//
//   the policy     index.json names the file for these answers, and it is the file the page's
//                  download link names (guide/src/kit.js). Every part the page shows is in that
//                  file, exactly, in the page's order, starting on a line of its own; every other
//                  line of the file is a comment or blank, and nothing follows the last part. There
//                  is no allowed difference: the page opens each top-level key once, and no
//                  top-level key may appear twice in the file (PL2).
//                  Every key the file writes is written in backticks in a row of
//                  tasks/audit_v12/PL.md (names directly under network_policies are rule names).
//   the checklist  index.json gives the items in order; each item file's first line is
//                  "- [ ] " and the item's text as the page shows it, then "  Why: " and its why,
//                  then, when the page shows one, "  Detail: " and its detail; the list is the
//                  page's list, item for item.
//   coverage       index.json lists every combination and no other; every file in guide/kit/ is
//                  used, apart from README.md.
//
// Then it plants one-character differences in copies held in memory (a policy file, a checklist
// item file, the page's policy text, the page's checklist text) and an unknown key, and fails
// unless each one is caught.
//
//   node tools/check-kit.mjs        exit 1 on any difference, or on a planted one not caught
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA, KIT, readJson, combos, answersKey, pageText, plRows } from './kit-source.mjs';
import { yamlKeys } from './kit-source.mjs';
import { policyPath } from '../guide/src/kit.js';

// One policy file against the parts the page shows. Returns the problems.
function checkPolicy(name, text, parts, known) {
  const out = [];
  let at = 0;
  for (const part of parts) {
    const seg = part.text;
    let idx = text.indexOf(seg + '\n', at);
    while (idx > 0 && text[idx - 1] !== '\n') idx = text.indexOf(seg + '\n', idx + 1);
    if (idx < 0) { out.push(`${name}: part ${part.id} is not in the file as the page shows it, after part ${parts[parts.indexOf(part) - 1]?.id || '(start)'}`); return out; }
    const between = text.slice(at, idx).split('\n').slice(0, -1);
    const stray = between.find((l) => l.trim() && !l.startsWith('#'));
    if (stray !== undefined) out.push(`${name}: before part ${part.id}, a line that is not the page's text and not a comment: "${stray}"`);
    at = idx + seg.length + 1;
  }
  if (text.slice(at) !== '') out.push(`${name}: text after the last part: "${text.slice(at).split('\n')[0]}"`);
  const tops = text.split('\n').map((l) => /^([A-Za-z0-9_.-]+):/.exec(l)).filter(Boolean).map((m) => m[1]);
  for (const k of new Set(tops)) if (tops.filter((x) => x === k).length > 1) out.push(`${name}: top-level key "${k}" appears ${tops.filter((x) => x === k).length} times`);
  for (const k of yamlKeys(text)) {
    if (k.flow) out.push(`${name}: a flow map ({ }) this check does not read: "${k.line}"`);
    else if (!k.name && !known.has(k.key)) out.push(`${name}: key "${k.key}" is not written in backticks in any PL row`);
  }
  return out;
}

function checkItem(id, text, item) {
  if (text === null) return [`checklist item file checklist/${id}.md is missing`];
  const lines = text.split('\n');
  const want = [`- [ ] ${item.text}`, `  Why: ${item.why}`, ...(item.detail ? [`  Detail: ${item.detail}`] : [])];
  const out = [];
  want.forEach((w, i) => {
    if (lines[i] !== w) out.push(`checklist/${id}.md line ${i + 1} is not the page's text. page: ${JSON.stringify(w)} file: ${JSON.stringify(lines[i])}`);
  });
  if (!item.detail && /^ {2}Detail: /.test(lines[2] || '')) out.push(`checklist/${id}.md has a detail the page does not show`);
  return out;
}

// Everything above, for every combination. read(rel) gives a kit file's text or null.
export async function verify(file, read, { known, files }) {
  const problems = [];
  const sit = file.situation;
  let index;
  try { index = JSON.parse(read('index.json')); } catch (e) { return [`guide/kit/index.json cannot be read: ${e.message}`]; }
  const all = combos(sit);
  const keys = new Set();
  const doneP = new Set();
  const doneI = new Set();
  const used = new Set(['index.json', 'README.md']);
  for (const a of all) {
    const key = answersKey(sit, a);
    keys.add(key);
    const hit = index.combinations && index.combinations[key];
    if (!hit) { problems.push(`index.json: no entry for ${key}`); continue; }
    const page = await pageText(file, a);
    const link = policyPath(sit, page.policy.map((p) => p.id));
    if (`kit/${hit.policy}` !== link) problems.push(`${key}: index.json gives ${hit.policy}, the page links to ${link}`);
    used.add(hit.policy);
    const memo = `${hit.policy}|${page.policy.map((p) => p.id + '\u0000' + p.text).join('\u0001')}`;
    if (!doneP.has(memo)) {
      doneP.add(memo);
      const text = read(hit.policy);
      if (text === null) problems.push(`${key}: ${hit.policy} is missing`);
      else problems.push(...checkPolicy(hit.policy, text, page.policy, known).map((p) => `${p} (for ${key})`));
    }
    const list = (index.checklist.lists[hit.checklist] || []).map((n) => index.checklist.items[n]);
    if (list.join() !== page.checklist.map((c) => c.id).join()) {
      problems.push(`${key}: the checklist in index.json is not the page's. page: ${page.checklist.map((c) => c.id).join(' ')} kit: ${list.join(' ')}`);
      continue;
    }
    for (const item of page.checklist) {
      used.add(`checklist/${item.id}.md`);
      const memoI = `${item.id}\u0000${item.text}\u0000${item.why}\u0000${item.detail}`;
      if (doneI.has(memoI)) continue;
      doneI.add(memoI);
      problems.push(...checkItem(item.id, read(`checklist/${item.id}.md`), item).map((p) => `${p} (for ${key})`));
    }
  }
  const extra = Object.keys(index.combinations || {}).filter((k) => !keys.has(k));
  if (extra.length) problems.push(`index.json lists ${extra.length} combinations that are not answers the page accepts, e.g. ${extra[0]}`);
  for (const f of files) if (!used.has(f)) problems.push(`guide/kit/${f} is not used by any combination`);
  return problems;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const file = readJson(DATA);
  const { known } = plRows();
  if (!existsSync(KIT)) {
    console.log('guide/kit/ is missing: run node tools/build-kit.mjs');
    process.exit(1);
  }
  const files = readdirSync(KIT, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(KIT, join(d.parentPath ?? d.path, d.name)).split('\\').join('/'));
  const disk = new Map(files.map((f) => [f, readFileSync(join(KIT, f), 'utf8')]));
  const read = (over = new Map()) => (rel) => (over.has(rel) ? over.get(rel) : disk.has(rel) ? disk.get(rel) : null);

  const problems = await verify(file, read(), { known, files });
  for (const p of problems.slice(0, 20)) console.log('  ' + p);
  if (problems.length > 20) console.log(`  ... and ${problems.length - 20} more`);
  const index = JSON.parse(disk.get('index.json') || '{}');
  const policies = files.filter((f) => f.startsWith('policies/'));
  const items = files.filter((f) => f.startsWith('checklist/'));

  // ---------------------------------------------------------------- planted differences
  // One character changed in a line of the page's text, wherever the change lands.
  const nudge = (s, at) => s.slice(0, at) + (s[at] === 'x' ? 'y' : 'x') + s.slice(at + 1);
  const plants = [];
  {
    const name = policies.find((f) => /\n {6}- host: /.test(disk.get(f))) || policies[0];
    const t = disk.get(name);
    plants.push(['a policy file, one character of a part', { over: new Map([[name, nudge(t, t.lastIndexOf('port: ') + 1)]]) }]);
  }
  {
    // a key no PL row writes, in the page and in every policy file alike: only the key check sees it
    const f1 = structuredClone(file);
    const v = Object.values(f1.situation.policyBlocks).find((b) => b.yaml === 'version: 1');
    v.yaml += '\ncolour: red';
    const over = new Map(policies.map((f) => [f, disk.get(f).replace('\nversion: 1\n', '\nversion: 1\ncolour: red\n')]));
    plants.push(['a key no PL row writes, in the page and the files alike', { file: f1, over, expect: /key "colour"/ }]);
  }
  {
    // the network list opened a second time, between two network rules: a repeated key (PL2)
    const name = policies.find((f) => (disk.get(f).match(/\n {2}[a-z_]+:\n/g) || []).length > 1);
    const t = disk.get(name);
    const at = t.indexOf('\n# ---', t.indexOf('\n  ', t.indexOf('\nnetwork_policies:\n') + 1));
    plants.push(['a policy file that opens network_policies twice', { over: new Map([[name, t.slice(0, at) + '\nnetwork_policies:' + t.slice(at)]]), expect: /top-level key "network_policies" appears 2 times/ }]);
  }
  {
    const name = 'checklist/' + index.checklist.items[0] + '.md';
    const t = disk.get(name);
    plants.push(['a checklist item file, one character of its text', { over: new Map([[name, nudge(t, 8)]]) }]);
  }
  {
    const f2 = structuredClone(file);
    const b = f2.situation.policyBlocks[Object.keys(f2.situation.policyBlocks).find((id) => f2.situation.policyBlocks[id].yaml.includes('\n'))];
    b.yaml = nudge(b.yaml, b.yaml.indexOf('\n') + 3);
    plants.push(["the page's policy text, one character", { file: f2 }]);
  }
  {
    const f3 = structuredClone(file);
    const c = f3.situation.checklist[index.checklist.items[0]];
    c.text = nudge(c.text, 2);
    plants.push(["the page's checklist text, one character", { file: f3 }]);
  }
  const missed = [];
  const caught = [];
  for (const [what, p] of plants) {
    const got = (await verify(p.file || file, read(p.over), { known, files })).filter((g) => !p.expect || p.expect.test(g));
    if (got.length) caught.push(`${what}: caught (${got[0].slice(0, 110)}${got[0].length > 110 ? '...' : ''})`);
    else missed.push(what);
  }
  for (const c of caught) console.log('  planted ' + c);
  for (const m of missed) console.log(`  planted difference NOT caught: ${m}`);

  const n = combos(file.situation).length;
  console.log(
    `${n} combinations compared with guide/kit/ (${policies.length} policy files, ${index.checklist?.lists?.length ?? 0} checklists of ${items.length} item files): ` +
      `${problems.length} differences; ${caught.length} of ${plants.length} planted differences caught.`,
  );
  process.exit(problems.length || missed.length ? 1 : 0);
}
