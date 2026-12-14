// What the starter kit (guide/kit/) is made from and checked against. Used by tools/build-kit.mjs
// and tools/check-kit.mjs; it writes nothing except one generated module in .cache/.
//
//   the answers     every valid combination of the six answers, as the page and
//                   tools/check-situation.mjs count them (the multi question: every non-empty set
//                   of its ordinary choices, or one exclusive choice alone)
//   the page text   for one combination, the policy parts and checklist items exactly as the plan
//                   section (guide/src/sections/plan.js) shows them with the detail on, the checklist
//                   in the plan's order (rankChecklist: most important for these answers first). The rules
//                   are resolved by guide/src/rules.js itself; checklist text is rendered by the
//                   page's own plainText() (read out of guide/src/sections/situation.js at run time,
//                   as tools/check-rules-agree.mjs reads the checker) and rich() (guide/src/markup.js),
//                   then reduced to the words a reader sees. If plan.js stops rendering these fields
//                   the way this file expects, pageText() throws and names the line to look at.
//   the PL rows     tasks/audit_v12/PL.md: each row's claim, and the known keys, every word written
//                   in backticks in a PL claim (`filesystem_policy.read_only` gives both words)
//   yamlKeys()      the keys a policy text writes, with their place; names directly under
//                   network_policies are rule names the author chooses, not keys. A part written
//                   under a top-level key is read with that key above it.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve as resolveRules, rankChecklist } from '../guide/src/rules.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = join(ROOT, 'guide', 'lessons', 'parts', 'situation.json');
export const KIT = join(ROOT, 'guide', 'kit');
export const PL = join(ROOT, 'tasks', 'audit_v12', 'PL.md');
export const OPENSHELL = '0.1.12';

export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

// ------------------------------------------------------------------ the answers
export function optionsOf(q) {
  const ch = q.choices || [];
  if (!q.multi) return ch.map((c) => c.id);
  const normal = ch.filter((c) => !c.exclusive).map((c) => c.id);
  const out = [];
  for (let mask = 1; mask < 1 << normal.length; mask++) out.push(normal.filter((_, i) => mask & (1 << i)));
  for (const c of ch.filter((x) => x.exclusive)) out.push([c.id]);
  return out;
}
export function combos(sit) {
  let out = [{}];
  for (const q of sit.questions) out = out.flatMap((a) => optionsOf(q).map((o) => ({ ...a, [q.id]: o })));
  return out;
}
// The answers as the page writes them in its address: where=docker&...&reach=model-api,registry&...
export const answersKey = (sit, a) => sit.questions.map((q) => `${q.id}=${[].concat(a[q.id]).join(',')}`).join('&');

// ------------------------------------------------------------------ the page text
const PLAN_JS = join(ROOT, 'guide', 'src', 'sections', 'plan.js');
const SITUATION_JS = join(ROOT, 'guide', 'src', 'sections', 'situation.js');
const MARKUP_JS = join(ROOT, 'guide', 'src', 'markup.js');

// How plan.js shows each field. A field shown any other way must be taught to this file first.
const PLAN_SHOWS = [
  ['a policy part as its YAML, escaped, in a pre', '<pre class="pb-y"><code>${esc(b.yaml)}</code></pre>'],
  ['the parts in the order the rules give', '${res.policy.map(blockHtml).join(\'\')}'],
  ['a checklist item\'s text through plainText', '<span class="ck-text">${plainText(c.text, lesson)}</span>'],
  ['a checklist item\'s why through plainText', '${plainText(c.why, lesson)}${mark(c.rows)}'],
  ['a checklist item\'s detail through rich', '<span class="tag">The detail</span>${t(c.detail)}'],
  ['the items in the order the plan ranks them, the first five, then the rest', "const ranked = rankChecklist(res);\n      const first = ranked.slice(0, FIRST_CHECKS).map(ckItem).join('');\n      const rest = ranked.slice(FIRST_CHECKS).map(ckItem).join('');"],
];

let page = null;
export async function loadPage() {
  if (page) return page;
  const plan = readFileSync(PLAN_JS, 'utf8').replace(/\r\n/g, '\n');
  const missing = PLAN_SHOWS.filter(([, s]) => !plan.includes(s)).map(([what, s]) => `${what}: ${s.split('\n')[0]}`);
  if (missing.length) throw new Error(`guide/src/sections/plan.js no longer shows these as tools/kit-source.mjs expects; update PLAN_SHOWS and the kit together:\n  ${missing.join('\n  ')}`);

  // The page's own plainText(), read out of situation.js (it cannot be imported in Node: the
  // module reads the address bar when it loads).
  const src = readFileSync(SITUATION_JS, 'utf8').replace(/\r\n/g, '\n');
  const fn = /\nexport function plainText\([^)]*\) \{\n[\s\S]*?\n\}\n/.exec(src);
  if (!fn) throw new Error('could not find plainText() in guide/src/sections/situation.js; tools/kit-source.mjs needs updating');
  mkdirSync(join(ROOT, '.cache'), { recursive: true });
  const tmp = join(ROOT, '.cache', 'kit-plaintext.mjs');
  writeFileSync(tmp, `import { rich, sentences, looksTechnical } from ${JSON.stringify(pathToFileURL(MARKUP_JS).href)};\n${fn[0]}`);
  const { plainText } = await import(pathToFileURL(tmp).href + `?t=${Date.now()}`);
  const { rich, esc } = await import(pathToFileURL(MARKUP_JS).href);

  // The lesson whose plan section reads this data file: its glossary shapes rich()'s output.
  const lessonsDir = join(ROOT, 'guide', 'lessons');
  const lesson = readJson(join(lessonsDir, 'index.json'))
    .map((id) => readJson(join(lessonsDir, `${id}.json`)))
    .find((l) => (l.sections || []).some((s) => s.type === 'plan' && join(lessonsDir, s.data) === DATA));
  if (!lesson) throw new Error('no lesson has a plan section that reads guide/lessons/parts/situation.json');
  page = { plainText, rich, esc, lesson };
  return page;
}

// The words a reader sees in an HTML fragment: source marks (a small button showing a count) and
// tags dropped, entities read, white space as the browser lays it out.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ENT[e]);
export const seen = (html) =>
  unesc(
    String(html)
      .replace(/<(button|span)\b[^>]*\bclass="src\b[^"]*"[^>]*>[\s\S]*?<\/\1>/g, '')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/⁠/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// For one combination: the policy parts and the checklist the plan section shows.
export async function pageText(file, answers) {
  const { plainText, rich, esc, lesson } = await loadPage();
  const sit = file.situation;
  const res = resolveRules(file, answers);
  // a pre keeps its white space: what the reader sees is the escaped YAML, read back
  const policy = res.policy.map((id) => ({ id, text: unesc(esc(sit.policyBlocks[id].yaml)) }));
  const checklist = rankChecklist(res).map((id) => {
    const c = sit.checklist[id];
    return { id, text: seen(plainText(c.text, lesson)), why: seen(plainText(c.why, lesson)), detail: c.detail ? seen(rich(c.detail, lesson)) : '' };
  });
  return { res, policy, checklist };
}

// ------------------------------------------------------------------ the PL rows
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
  return out.slice(1, -1).map((s) => s.trim());
}
export function plRows() {
  const rows = new Map();
  for (const raw of readFileSync(PL, 'utf8').split(/\r?\n/)) {
    if (!raw.startsWith('|')) continue;
    const c = cells(raw);
    if (c.length >= 3 && /^PL\d+$/.test(c[0])) rows.set(c[0], c[1]);
  }
  const known = new Map(); // key word -> the PL rows that write it in backticks, in file order
  for (const [id, claim] of rows) {
    for (const span of claim.match(/`[^`]+`/g) || []) {
      for (const w of new Set(span.match(/[A-Za-z_][A-Za-z0-9_-]*/g) || [])) known.set(w, [...(known.get(w) || []), id]);
    }
  }
  return { rows, known };
}

// ------------------------------------------------------------------ keys in a policy text
// `under` names the top-level key a part is written under (a policy block's `under`): its lines are
// read as if that key stood above them.
export function yamlKeys(text, under) {
  const out = [];
  const stack = under ? [{ indent: -1, key: under }] : []; // { indent, key }
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    if (/[{}]/.test(t.replace(/#.*$/, ''))) { out.push({ key: '{', path: [], flow: true, line: t }); continue; }
    let indent = raw.length - raw.trimStart().length;
    let rest = t;
    if (rest.startsWith('- ')) { indent += 2; rest = rest.slice(2).trim(); }
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const m = /^([A-Za-z0-9_.-]+):(\s|$)/.exec(rest);
    if (!m) continue;
    const path = stack.map((s) => s.key);
    const name = path.length === 1 && path[0] === 'network_policies';
    out.push({ key: m[1], path, name, line: t });
    stack.push({ indent, key: m[1] });
  }
  return out;
}
