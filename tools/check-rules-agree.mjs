#!/usr/bin/env node
// Proves that the page's rule resolution (guide/src/rules.js) agrees with the checker
// (tools/check-situation.mjs), combination by combination.
//
// The checker is not copied or rewritten here. Its source is read at run time, one hook is added
// at the end of its loop over the combinations (it hands this script what the checker resolved for
// each one), its exit is turned off, and it runs on guide/lessons/parts/situation.json. So a change
// to the checker or to the data flows into this test with no edit.
//
// For every combination the checker walks (all of them; at least 50 are required, the busiest
// included), these must be the same: the rules that fire, the variants applied and their order,
// the boxes drawn, the lines drawn, every box's name, second line and place, every line's words
// and kind, the checklist and the policy blocks in order, the checklist as the plan ranks it (most
// important for these answers first: rankChecklist), the verdicts, and the level of every risk
// note.
//
//   node tools/check-rules-agree.mjs          exit 1 on any disagreement
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve as resolveRules, fires, rankChecklist } from '../guide/src/rules.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECKER = join(ROOT, 'tools', 'check-situation.mjs');
const DATA = join(ROOT, 'guide', 'lessons', 'parts', 'situation.json');
const MIN_SAMPLE = 50;

export async function agree({ quiet = false } = {}) {
  let src = await readFile(CHECKER, 'utf8');
  const problems = [];
  const patch = (re, to, what) => {
    if (!re.test(src)) problems.push(`could not find ${what} in the checker; the hook needs updating`);
    src = src.replace(re, to);
  };
  patch(/const ROOT = [^\n]+\n/, `const ROOT = ${JSON.stringify(ROOT)};\n`, 'the ROOT line');
  patch(
    /\r?\n\}\r?\n(\s*\r?\n)*if \(count !== expected\)/,
    `\n  globalThis.__AGREE__ && globalThis.__AGREE__(a, { on: on.map((r) => r.id), vids, visible, edgeHidden, at, by, items, pids, verdict, level: typeof level === 'undefined' ? null : level, ranked: typeof ranked === 'undefined' ? null : ranked });\n}\n\nif (count !== expected)`,
    'the end of the loop over combinations',
  );
  patch(/process\.exit\(problems\.length \? 1 : 0\);?/, 'globalThis.__CHECKER_PROBLEMS__ = problems.length;', 'the final exit');
  if (problems.length) {
    if (!quiet) for (const p of problems) console.log('  ' + p);
    return { problems, compared: 0 };
  }

  await mkdir(join(ROOT, '.cache'), { recursive: true });
  const tmp = join(ROOT, '.cache', 'check-situation.hooked.mjs');
  await writeFile(tmp, src);

  const seen = [];
  globalThis.__AGREE__ = (a, got) => seen.push({ a: structuredClone(a), got });
  const argv = process.argv;
  const log = console.log;
  process.argv = [argv[0], tmp, '--quiet'];
  console.log = () => {};
  try {
    await import(pathToFileURL(tmp).href + `?t=${Date.now()}`);
  } finally {
    process.argv = argv;
    console.log = log;
    delete globalThis.__AGREE__;
  }

  const file = JSON.parse(await readFile(DATA, 'utf8'));
  const nodes = file.topology.nodes;
  const edges = file.topology.edges;
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  let busiest = null;
  let compared = 0;
  for (const { a, got } of seen) {
    const res = resolveRules(file, a);
    const where = Object.entries(a).map(([k, v]) => `${k}=${[].concat(v).join('+')}`).join(' ');
    const bad = (what, mine, theirs) => problems.push(`${where}: ${what} differs. page: ${JSON.stringify(mine)} checker: ${JSON.stringify(theirs)}`);
    compared++;

    const on = file.situation.rules.filter((r) => fires(r, a)).map((r) => r.id);
    if (!same(on, got.on) || !same(res.on.map((r) => r.id), got.on)) bad('the rules that fire', res.on.map((r) => r.id), got.on);
    if (!same(res.variantIds, got.vids)) bad('the variants', res.variantIds, got.vids);

    const visMine = nodes.filter((n) => res.nodes.get(n.id).visible).map((n) => n.id);
    const visTheirs = nodes.filter((n) => got.visible.get(n.id)).map((n) => n.id);
    if (!same(visMine, visTheirs)) bad('the boxes drawn', visMine, visTheirs);

    const liveTheirs = edges.filter((e) => !got.edgeHidden.get(e.id) && got.visible.get(e.from) && got.visible.get(e.to)).map((e) => e.id);
    const liveMine = res.edges.map((e) => e.id);
    if (!same(liveMine, liveTheirs)) bad('the lines drawn', liveMine, liveTheirs);

    for (const n of nodes) {
      const r = got.by.rename.get(n.id);
      const ren = r ? JSON.parse(r.text) : {};
      const theirs = { name: ren.name ?? n.name, sub: ren.sub ?? n.sub, at: got.at.get(n.id) };
      const m = res.nodes.get(n.id);
      const mine = { name: m.name, sub: m.sub, at: m.at };
      if (!same(mine, theirs)) bad(`box ${n.id}`, mine, theirs);
    }
    for (const e of edges) {
      const r = got.by.edge.get(e.id);
      const ed = r ? JSON.parse(r.text) : {};
      const theirs = { label: ed.label ?? e.label, kind: ed.kind ?? e.kind };
      const m = res.edges.find((x) => x.id === e.id);
      if (m && !same({ label: m.label, kind: m.kind }, theirs)) bad(`line ${e.id}`, { label: m.label, kind: m.kind }, theirs);
    }
    if (!same(res.checklist, got.items)) bad('the checklist', res.checklist, got.items);
    if (!got.ranked) problems.push('the checker no longer ranks the checklist (ranked); the hook needs updating');
    else if (!same(rankChecklist(res), got.ranked)) bad('the checklist as the plan ranks it', rankChecklist(res), got.ranked);
    if (!same(res.policy, got.pids)) bad('the policy blocks', res.policy, got.pids);
    const vMine = Object.fromEntries([...res.verdict].map(([k, v]) => [k, v.word]));
    const vTheirs = Object.fromEntries([...got.verdict].map(([k, v]) => [k, v.word]));
    if (!same(vMine, vTheirs)) bad('the verdicts', vMine, vTheirs);
    if (got.level) {
      const lMine = Object.fromEntries([...res.level].sort());
      const lTheirs = Object.fromEntries([...got.level].map(([k, v]) => [k, v.level]).sort());
      if (!same(lMine, lTheirs)) bad('the risk levels', lMine, lTheirs);
    }
    const size = visMine.length + liveMine.length;
    if (!busiest || size > busiest.size) busiest = { size, where };
  }
  if (compared < MIN_SAMPLE) problems.push(`only ${compared} combinations were compared; at least ${MIN_SAMPLE} are required`);
  if (!quiet) {
    for (const p of problems.slice(0, 20)) console.log('  ' + p);
    if (problems.length > 20) console.log(`  ... and ${problems.length - 20} more`);
  }
  return { problems, compared, busiest, checkerProblems: globalThis.__CHECKER_PROBLEMS__ };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const r = await agree();
  console.log(
    `${r.compared} combinations compared between guide/src/rules.js and tools/check-situation.mjs` +
      (r.busiest ? `; busiest (${r.busiest.size} boxes and lines): ${r.busiest.where}` : '') +
      `. ${r.problems.length} disagreements.`,
  );
  process.exit(r.problems.length ? 1 : 0);
}
