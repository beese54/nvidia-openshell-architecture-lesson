#!/usr/bin/env node
// Writes the starter kit, guide/kit/, from guide/lessons/parts/situation.json: the starter policy
// and the checklist the plan section shows, as files a reader can take away.
//
// Every one of the 2,048 combinations of answers is resolved with the page's own resolver
// (guide/src/rules.js) and its text taken as the page shows it (tools/kit-source.mjs). Then:
//
//   policies/<parts>.yaml   one file per distinct policy (24 today), named by guide/src/kit.js
//                           from its parts beyond the base. A comment header says what it is,
//                           which answers it is for, the OpenShell version, that it was not run
//                           through lint or the prover; before each part, comments give the part's
//                           purpose, its rows, and the PL rows that name every key it writes. The
//                           parts themselves are the page's text, byte for byte, with no exception:
//                           the page opens each top-level key once (guide/src/rules.js puts the
//                           network rules together under one network_policies part), so the file
//                           is a policy OpenShell will read, and the build fails on a key that
//                           appears twice (PL2).
//   checklist/<item>.md     one file per checklist item (46), not one per checklist: the answers
//                           give hundreds of distinct checklists, so the items are written once and
//                           index.json lists each checklist as items in the plan's order (most
//                           important for these answers first; the plan shows the first five and
//                           folds the rest)
//   index.json              every combination (written as the page's address writes the answers)
//                           with its policy file and its checklist; every policy with its parts
//                           and the answers it is for; the questions and their choices
//
// guide/kit/README.md is written by hand and left alone.
//
//   node tools/build-kit.mjs                      write guide/kit/
//   node tools/build-kit.mjs --check              exit 1 if guide/kit/ differs from what would be written
//   node tools/build-kit.mjs --checklist "<answers>"   print one combination's checklist as one Markdown file
//                                                 (answers as in index.json, e.g. "where=docker&who=me&...")
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA, KIT, OPENSHELL, readJson, combos, answersKey, pageText, plRows, yamlKeys } from './kit-source.mjs';
import { plain } from '../guide/src/markup.js';
import { baseBlocks, policyName } from '../guide/src/kit.js';

const HAND_WRITTEN = new Set(['README.md']);
export const NOT_RUN = "Not checked with OpenShell's lint or prover: OpenShell 0.1.12 is not installed on the machine this was built on.";
export const CHECKLIST_HEADING = '# Before you let it run';

// One comment paragraph, wrapped at about 100 columns.
function comment(text, width = 98) {
  const out = [];
  let line = '#';
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if (line.length + 1 + w.length > width && line !== '#') { out.push(line); line = '#'; }
    line += ' ' + w;
  }
  out.push(line);
  return out;
}

const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

// A rule's condition in words: reach includes "A package registry"; where is "Docker" or "Podman".
function clauseWords(sit, clause) {
  return Object.entries(clause)
    .map(([qid, want]) => {
      const q = sit.questions.find((x) => x.id === qid);
      const labels = [].concat(want).map((id) => `"${q.choices.find((c) => c.id === id).label}"`);
      return q.multi ? `${qid} includes ${list(labels)}` : `${qid} is ${list(labels)}`;
    })
    .join(', and ');
}
function partWhen(sit, blockId) {
  return sit.rules
    .filter((r) => ((r.set && r.set.policy) || []).includes(blockId))
    .map((r) => {
      const when = [].concat(r.when === undefined ? [] : r.when).map((c) => clauseWords(sit, c)).join('; or ');
      const unless = [].concat(r.unless === undefined ? [] : r.unless).map((c) => clauseWords(sit, c)).join('; or ');
      return `${when || 'any answers'}${unless ? `, unless ${unless}` : ''}`;
    })
    .join('; or ');
}

export async function build() {
  const file = readJson(DATA);
  const sit = file.situation;
  const { rows: plClaims, known } = plRows();
  const base = new Set(baseBlocks(sit));
  const all = combos(sit);
  const files = new Map(); // path inside guide/kit -> text

  const policies = new Map(); // name -> { ids, parts, combos: [] }
  const checklists = new Map(); // ids joined -> index
  const lists = [];
  const items = new Map(); // id -> page text of the item
  const combinations = [];
  for (const a of all) {
    const p = await pageText(file, a);
    const ids = p.policy.map((x) => x.id);
    const name = policyName(sit, ids);
    if (!policies.has(name)) policies.set(name, { ids, parts: p.policy, combos: [] });
    const pol = policies.get(name);
    if (pol.ids.join() !== ids.join()) throw new Error(`two different policies get the file name ${name}: ${pol.ids} and ${ids}`);
    pol.combos.push(a);
    const ck = p.checklist.map((x) => x.id);
    if (!checklists.has(ck.join())) { checklists.set(ck.join(), lists.length); lists.push(ck); }
    for (const it of p.checklist) {
      const had = items.get(it.id);
      if (had && JSON.stringify(had) !== JSON.stringify(it)) throw new Error(`checklist item ${it.id} reads differently in two combinations`);
      items.set(it.id, it);
    }
    combinations.push([answersKey(sit, a), `policies/${name}`, checklists.get(ck.join())]);
  }

  // ---------------------------------------------------------------- the policies
  const allParts = Object.keys(sit.policyBlocks).filter((id) => !base.has(id));
  for (const [name, pol] of policies) {
    const extra = pol.ids.filter((id) => !base.has(id));
    const without = allParts.filter((id) => !pol.ids.includes(id));
    const L = [];
    L.push(`# OpenShell starter policy: ${name}`);
    L.push(...comment(`What this is: the starter rules that the guide's plan section shows under "The starter rules for these answers", as one file. It is a starting point to read and adapt, not a guarantee that a setup is safe. A line the page marks as yours is an example (a host name, a program) to replace with your own.`));
    L.push(...comment(`Which answers it is for: ${pol.combos.length} of the ${all.length} combinations of the guide's six questions; index.json in this folder lists every one under "combinations". In short, the parts beyond the base (${[...base].join(', ')}) are: ${extra.length ? extra.map((id) => (sit.policyBlocks[id].opens ? `${id}, given once, before the parts written under ${sit.policyBlocks[id].opens}` : `${id}, given when ${partWhen(sit, id)}`)).join('; ') : 'none'}.${without.length ? ` It has none of: ${without.join(', ')}.` : ''}`));
    L.push(`# Written for OpenShell ${OPENSHELL}.`);
    L.push(...comment(`Every key is taken from rows in tasks/audit_v12/PL.md, the guide's record of the OpenShell ${OPENSHELL} policy docs; before each part, a comment names the PL rows that state each key it writes.`));
    L.push(`# Lint and prover: not run.`);
    L.push(`# ${NOT_RUN}`);
    L.push(...comment(`To check it once OpenShell ${OPENSHELL} is installed: openshell policy lint ${name} (PL145; it checks the file only, not providers or whether the room will start, PL146). The boundary check of the prover: openshell-prover check ${name} --boundary boundary.yaml (PL187).`));
    L.push(`# Made by tools/build-kit.mjs from guide/lessons/parts/situation.json; do not edit by hand.`);

    pol.parts.forEach((part, i) => {
      const b = sit.policyBlocks[part.id];
      L.push('');
      L.push(`# ${'-'.repeat(96)}`);
      L.push(...comment(`Part ${i + 1} of ${pol.parts.length} (${part.id}). ${plain(b.why)}`));
      if (b.ours) L.push(`# The page marks this part "our advice": the guide's own reading of the docs.`);
      if (b.gap) L.push(...comment(`The page marks this part "the docs do not say": ${b.gap.join(', ')}.`));
      L.push(...comment(`Rows: ${(b.rows || []).join(', ')}.`));
      const found = yamlKeys(part.text, b.under).filter((k) => !k.name);
      for (const k of found) if (k.flow || !known.has(k.key)) throw new Error(`policy part ${part.id}: key "${k.key}" is not written in backticks in any PL row`);
      // Each key once per place, named with the key it sits under (binaries.path, allow.path).
      const keys = [...new Map(found.map((k) => {
        const parent = [...k.path].reverse().find((p) => known.has(p)) || '';
        return [`${parent}.${k.key}`, { key: k.key, parent }];
      })).values()];
      if (keys.length) {
        // The rows that write the key, best first: rows the part cites that also write the key it
        // sits under (or name it in words: binary for binaries); other rows that do; rows the part
        // cites; any row that writes it.
        const cite = ({ key, parent }) => {
          const naming = [...new Set(known.get(key))];
          const stem = new RegExp(`\\b${parent.replace(/ies$/, 'y').replace(/s$/, '')}`, 'i');
          const under = (r) => !parent || known.get(parent).includes(r) || stem.test(plClaims.get(r));
          const cited = (r) => (b.rows || []).includes(r);
          const tiers = [naming.filter((r) => cited(r) && under(r)), naming.filter(under), naming.filter(cited), naming];
          return tiers.find((t) => t.length).slice(0, 3).join(', ');
        };
        L.push(...comment(`Keys, each with the PL rows that state it: ${keys.map((k) => `${k.parent && k.parent !== 'network_policies' ? `${k.parent}.` : ''}${k.key} (${cite(k)})`).join(', ')}.`));
      }
      const yours = (b.tokens || []).filter((t) => t.yours).map((t) => t.t.trim());
      if (yours.length) L.push(...comment(`Yours to replace: ${yours.join('; ')}.`));
      L.push(part.text);
    });
    const tops = L.map((l) => /^([A-Za-z0-9_.-]+):/.exec(l)).filter(Boolean).map((m) => m[1]);
    const twice = tops.find((k, i) => tops.indexOf(k) !== i);
    if (twice) throw new Error(`policy ${name}: the top-level key "${twice}" appears twice (PL2); the page's parts must open each key once`);
    files.set(`policies/${name}`, L.join('\n') + '\n');
  }

  // ---------------------------------------------------------------- the checklist items
  const order = Object.keys(sit.checklist).filter((id) => items.has(id));
  for (const id of order) {
    const it = items.get(id);
    const c = sit.checklist[id];
    const L = [`- [ ] ${it.text}`, `  Why: ${it.why}`];
    if (it.detail) L.push(`  Detail: ${it.detail}`);
    if (c.ours) L.push(`  The page marks this "ours": the guide's own advice, not the docs' words.`);
    if (c.gap) L.push(`  The page marks this "the docs do not say": ${c.gap.join(', ')}.`);
    L.push(`  Rows: ${(c.rows || []).join(', ')}.`);
    files.set(`checklist/${id}.md`, L.join('\n') + '\n');
  }

  // ---------------------------------------------------------------- the index
  const num = new Map(order.map((id, i) => [id, i]));
  const pols = [...policies].map(([name, pol]) => [name, { parts: pol.ids, combinations: pol.combos.length }]);
  const j = (x) => JSON.stringify(x);
  const out = [];
  out.push('{');
  out.push(`  "about": ${j(`The starter kit of the guide's plan section, for OpenShell ${OPENSHELL}. Find your answers under "combinations" (written as the page's address writes them: question=choice, the choices of the multi question joined with commas). "policy" is the file to start from. "checklist" is a number in "checklist.lists": that list's numbers point into "checklist.items", and each item is the file checklist/<item>.md; put the item files together in that order, under the heading, to get your checklist. The order is the plan's: most important for your answers first (the checks for the risks your answers make higher, then those your answers added); the plan shows the first five and folds the rest.`)},`);
  out.push(`  "openshell": ${j(OPENSHELL)},`);
  out.push(`  "lintAndProver": "not run",`);
  out.push(`  "notRun": ${j(NOT_RUN)},`);
  out.push(`  "madeBy": "tools/build-kit.mjs from guide/lessons/parts/situation.json",`);
  out.push(`  "questions": [`);
  out.push(sit.questions.map((q) => `    ${j({ id: q.id, ask: q.ask, multi: !!q.multi, choices: q.choices.map((c) => ({ id: c.id, label: c.label, ...(c.exclusive ? { alone: true } : {}) })) })}`).join(',\n'));
  out.push(`  ],`);
  out.push(`  "policies": {`);
  out.push(pols.map(([name, p]) => `    ${j(`policies/${name}`)}: ${j(p)}`).join(',\n'));
  out.push(`  },`);
  out.push(`  "checklist": {`);
  out.push(`    "heading": ${j(CHECKLIST_HEADING)},`);
  out.push(`    "items": ${j(order)},`);
  out.push(`    "lists": [`);
  out.push(lists.map((l) => `      ${j(l.map((id) => num.get(id)))}`).join(',\n'));
  out.push(`    ]`);
  out.push(`  },`);
  out.push(`  "combinations": {`);
  out.push(combinations.map(([k, pol, ck]) => `    ${j(k)}: ${j({ policy: pol, checklist: ck })}`).join(',\n'));
  out.push(`  }`);
  out.push('}');
  files.set('index.json', out.join('\n') + '\n');
  return { files, policies: policies.size, checklists: lists.length, items: order.length, combinations: all.length };
}

// One combination's checklist as one Markdown file, put together from the kit's own files.
export function composeChecklist(kitDir, key) {
  const index = JSON.parse(readFileSync(join(kitDir, 'index.json'), 'utf8'));
  const hit = index.combinations[key];
  if (!hit) throw new Error(`no combination "${key}" in index.json`);
  const ids = index.checklist.lists[hit.checklist].map((n) => index.checklist.items[n]);
  return `${index.checklist.heading}\n\nFor the answers ${key}.\n\n${ids.map((id) => readFileSync(join(kitDir, 'checklist', `${id}.md`), 'utf8')).join('')}`;
}

function onDisk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(dir, join(d.parentPath ?? d.path, d.name)).split('\\').join('/'));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === '--checklist') {
    process.stdout.write(composeChecklist(KIT, args[1] || ''));
    process.exit(0);
  }
  const r = await build();
  const have = onDisk(KIT).filter((f) => !HAND_WRITTEN.has(f));
  const summary = `${r.combinations} combinations: ${r.policies} distinct policies, ${r.checklists} distinct checklists of ${r.items} items`;
  if (args.includes('--check')) {
    const problems = [];
    for (const [f, text] of r.files) {
      const p = join(KIT, f);
      if (!existsSync(p)) problems.push(`missing: guide/kit/${f}`);
      else if (readFileSync(p, 'utf8') !== text) problems.push(`differs from what the data gives: guide/kit/${f}`);
    }
    for (const f of have) if (!r.files.has(f)) problems.push(`not made by the build: guide/kit/${f}`);
    for (const p of problems.slice(0, 20)) console.log('  ' + p);
    if (problems.length > 20) console.log(`  ... and ${problems.length - 20} more`);
    console.log(`guide/kit/: ${summary}. ${problems.length ? `${problems.length} problems; run node tools/build-kit.mjs` : 'In step with the data.'}`);
    process.exit(problems.length ? 1 : 0);
  }
  for (const f of have) if (!r.files.has(f)) rmSync(join(KIT, f));
  for (const [f, text] of r.files) {
    mkdirSync(dirname(join(KIT, f)), { recursive: true });
    writeFileSync(join(KIT, f), text);
  }
  console.log(`Wrote guide/kit/: ${summary}, and index.json.`);
}
