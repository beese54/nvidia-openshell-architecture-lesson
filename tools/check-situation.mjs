#!/usr/bin/env node
// Checks guide/lessons/parts/situation.json: the diagram (topology) and the rules that tailor
// the diagram, the checklist and the starter policy to a reader's six answers.
//
// It walks EVERY valid combination of answers and, for each one, applies the rules and fails if
//   - no diagram variant resolves, or a variant names a node or edge that does not exist
//   - two rules set contradictory values (show and hide, two names, two places, two edge labels)
//   - the checklist is empty, or the policy has no block, no `version`, or two blocks that conflict
//   - the policy as the page shows it (its blocks, in order, one after another) does not read as
//     one YAML document: a key repeated in any map at any depth (PL2), a line it cannot read, or an
//     entry that lands outside the top-level key it is written under
//   - a verdict word is invalid, or one risk gets two different verdicts
//   - a risk has no risk note, or two notes give one risk different levels
//   - a risk note names a checklist item that is not in that combination's checklist
//   - a box leaves the 12-column grid, leaves its zone, or overlaps another box
//   - more than 18 boxes and chips are visible
//   - two checklist items advise different answers to one question (`advises`): a plan gives one
//     recommendation per question
//   - a place that brings in what others wrote (a choice marked `others`) is chosen, and goal
//     hijack (ASI01) is still rated lower: content from such a place is content from strangers
// It also fails, once for the file, on
//   - an output line (rule, checklist item, policy block, variant, edge) with no row
//   - a row id that is not in tasks/audit_v12/*.md or tasks/doc_audit.md, or a WP row
//   - a line with no VERIFIED row; an UNVERIFIED row outside `gap`; an INF row on a line not marked ours
//   - a number of combinations other than EXPECTED_COMBINATIONS (change it when a choice is added
//     or taken away on purpose)
//   - a question's hint (one plain line under its choices) that is longer than 260 characters,
//     uses backticks, or cites a row that does not exist or no VERIFIED row
//   - an unknown layer id, a layer with no node, a rule that never fires, a choice no rule reads,
//     a variant, checklist item or policy block that no rule uses
//   - a YAML key in a policy block that no PL row mentions; a value that is neither in a PL row,
//     nor in a row the block cites, nor marked as the reader's own
//   - a policy line that no token explains
//   - a block written under a top-level key (`under`) that is not indented, or that no single
//     block opens (`opens`); an opening block whose yaml is not its key alone, or that a rule names
//   - a YAML reader that does not reject a repeated key (proved on four small texts first)
//   - a rule that sets the verdict "contains" (the threat map gives no risk "contains")
//   - a risk note with an unknown risk id, an invalid level, no row, a row that does not exist,
//     a "higher" level that names no checklist item, or the word "contain" in its text
//
// The summary line also counts the risks whose level differs between at least two combinations.
//
// It also ranks each combination's checklist the way the plan shows it (rankChecklist below, written
// apart from guide/src/rules.js so that tools/check-rules-agree.mjs can compare the two).
//
// It reads only. Usage:
//   node tools/check-situation.mjs                 the file in guide/lessons/parts/
//   node tools/check-situation.mjs <path.json>     another copy (used to prove the checks work)
//   node tools/check-situation.mjs --quiet         the summary line only

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIT = join(ROOT, 'tasks', 'audit_v12');
const OLD_AUDIT = join(ROOT, 'tasks', 'doc_audit.md');

const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const given = args.find(a => !a.startsWith('--'));
const FILE = given ? resolve(given) : join(ROOT, 'guide', 'lessons', 'parts', 'situation.json');

const LAYERS = ['boundary', 'fence', 'locks', 'guard', 'rulebook', 'keys', 'desk', 'witness'];
const QUESTIONS = ['where', 'who', 'meets', 'reach', 'model', 'audit'];
const VERDICTS = ['contains', 'limits', 'not-its-job'];
const LEVELS = ['higher', 'lower', 'same'];
const NOTE_FIELDS = ['level', 'say', 'rows', 'ours', 'gap', 'detail', 'checklist'];
const RISKS = Array.from({ length: 10 }, (_, i) => `ASI${String(i + 1).padStart(2, '0')}`);
const COLUMNS = 12;
const MAX_VISIBLE = 18;
// where 4 x who 2 x meets 2 x reach 32 (every non-empty set of five places, or nothing) x model 2 x audit 2
const EXPECTED_COMBINATIONS = 2048;
const GAP_WORDS = /do(es)? not say|disagree|nothing was found|was not found|could not confirm/i;
const OURS_WORDS = /\bour\b/i;

// ------------------------------------------------------------------ problems
const problems = [];
const seen = new Map(); // message -> { count, first }
function fail(msg, combo) {
  const hit = seen.get(msg);
  if (hit) { hit.count++; return; }
  seen.set(msg, { count: 1, first: combo || null });
  problems.push(msg);
}

// ------------------------------------------------------------------ the rows
// Split a table row on bars that are not escaped and not inside backticks (as check-audit.mjs).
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

const rows = new Map(); // id -> { status: VERIFIED|INF|UNVERIFIED|WP, claim, file }
function statusOf(cell) {
  const s = cell.replace(/\*/g, '').trim().toUpperCase();
  if (s.startsWith('VERIFIED') || s.startsWith('CORRECTED')) return 'VERIFIED';
  if (s.startsWith('INF')) return 'INF';
  return 'UNVERIFIED';
}
function loadRows() {
  if (!existsSync(AUDIT)) { console.error(`Missing ${AUDIT}`); process.exit(2); }
  for (const f of readdirSync(AUDIT).filter(x => /^[A-Z]{2}\.md$/.test(x)).sort()) {
    const prefix = f.slice(0, 2);
    const idRe = new RegExp(`^${prefix}\\d+$`);
    for (const raw of readFileSync(join(AUDIT, f), 'utf8').split(/\r?\n/)) {
      if (!raw.startsWith('|')) continue;
      const c = cells(raw);
      if (c.length < 3 || !idRe.test(c[0])) continue;
      const status = prefix === 'WP' ? 'WP' : (c.length >= 4 ? statusOf(c[c.length - 1]) : 'UNVERIFIED');
      rows.set(c[0], { status, claim: c[1], file: f });
    }
  }
  if (existsSync(OLD_AUDIT)) {
    for (const raw of readFileSync(OLD_AUDIT, 'utf8').split(/\r?\n/)) {
      if (!raw.startsWith('|')) continue;
      const c = cells(raw);
      if (c.length < 4 || !/^[A-Z]\d+$/.test(c[0])) continue;
      if (!rows.has(c[0])) rows.set(c[0], { status: statusOf(c[c.length - 1]), claim: c[1], file: 'doc_audit.md' });
    }
  }
}
loadRows();
const plText = [...rows].filter(([id]) => /^PL\d+$/.test(id)).map(([, r]) => r.claim).join('\n');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordIn = (word, text) => new RegExp(`(^|[^A-Za-z0-9_])${esc(word)}([^A-Za-z0-9_]|$)`).test(text);

// One output line: it must name rows, and the rows must carry it.
let lineCount = 0;
function checkLine(where, obj, text, sentence = true) {
  lineCount++;
  const list = obj.rows;
  if (!Array.isArray(list) || !list.length) { fail(`${where}: no row`); return; }
  const gap = Array.isArray(obj.gap) ? obj.gap : [];
  if (obj.gap !== undefined && !gap.length) fail(`${where}: gap is present but empty`);
  let verified = 0;
  for (const id of [...list, ...gap]) {
    const r = rows.get(id);
    if (!r) { fail(`${where}: row ${id} does not exist in the row files`); continue; }
    if (r.status === 'WP') { fail(`${where}: row ${id} is a weak-point row; cite the row it rests on`); continue; }
    if (!list.includes(id)) continue; // a gap-only row shows the gap, it does not carry the line
    if (r.status === 'VERIFIED') verified++;
    else if (r.status === 'UNVERIFIED' && !gap.includes(id)) fail(`${where}: row ${id} is UNVERIFIED; it may only be named under gap`);
    else if (r.status === 'INF' && !obj.ours) fail(`${where}: row ${id} is reasoning (INF); the line must be marked ours`);
  }
  if (!verified) fail(`${where}: no VERIFIED row supports it`);
  if (gap.length && !GAP_WORDS.test(text)) fail(`${where}: names gap rows but does not say in words that the docs do not say or disagree`);
  // An edge label is a few words, not a sentence; its ours flag is enough.
  if (sentence && obj.ours && !OURS_WORDS.test(text)) fail(`${where}: marked ours but not worded as ours ("our advice", "our reading", "our addition")`);
}
// Rows on things that are not output lines by themselves (nodes, choices): checked when present.
function checkRowsIfAny(where, obj) {
  if (obj.rows === undefined) return;
  if (!Array.isArray(obj.rows) || !obj.rows.length) { fail(`${where}: rows is present but empty`); return; }
  for (const id of obj.rows) {
    const r = rows.get(id);
    if (!r) fail(`${where}: row ${id} does not exist in the row files`);
    else if (r.status === 'WP') fail(`${where}: row ${id} is a weak-point row`);
    else if (r.status !== 'VERIFIED') fail(`${where}: row ${id} is not VERIFIED`);
  }
}
const plain = (where, s) => {
  if (typeof s !== 'string' || !s.trim()) { fail(`${where}: missing text`); return; }
  if (s.includes('`')) fail(`${where}: a command or setting in backticks at the first depth (move it to detail)`);
};

// ------------------------------------------------------------------ load the data
if (!existsSync(FILE)) { console.error(`Missing ${FILE}`); process.exit(2); }
let data;
try { data = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { console.error(`${FILE} is not valid JSON: ${e.message}`); process.exit(2); }
const topo = data.topology || {};
const sit = data.situation || {};
const nodes = Array.isArray(topo.nodes) ? topo.nodes : [];
const edges = Array.isArray(topo.edges) ? topo.edges : [];
const variants = topo.variants || {};
const questions = Array.isArray(sit.questions) ? sit.questions : [];
const rules = Array.isArray(sit.rules) ? sit.rules : [];
const checklist = sit.checklist || {};
const blocks = sit.policyBlocks || {};

// ------------------------------------------------------------------ topology, fixed part
const isAt = a => Array.isArray(a) && a.length === 4 && a.every(Number.isInteger);
function checkAt(where, at) {
  if (!isAt(at)) { fail(`${where}: at must be [col,row,w,h] of whole numbers`); return false; }
  const [c, r, w, h] = at;
  if (c < 0 || r < 0 || w < 1 || h < 1 || c + w > COLUMNS) { fail(`${where}: [${at}] is outside the ${COLUMNS}-column grid`); return false; }
  return true;
}
const nodeById = new Map();
for (const n of nodes) {
  const where = `node ${n.id}`;
  if (!n.id || nodeById.has(n.id)) fail(`${where}: missing or repeated id`);
  nodeById.set(n.id, n);
  if (!['zone', 'box', 'chip'].includes(n.kind)) fail(`${where}: kind "${n.kind}" is not zone, box or chip`);
  plain(`${where} name`, n.name);
  if (typeof n.sub !== 'string' || !n.sub.trim()) fail(`${where}: no sub (the technical name)`);
  checkAt(where, n.at);
  if (n.layer !== undefined && !LAYERS.includes(n.layer)) fail(`${where}: unknown layer id "${n.layer}"`);
  checkRowsIfAny(where, n);
}
for (const n of nodes) {
  if (n.zone === undefined) continue;
  const z = nodeById.get(n.zone);
  if (!z || z.kind !== 'zone') fail(`node ${n.id}: zone "${n.zone}" is not a zone node`);
}
for (const l of LAYERS) if (!nodes.some(n => n.layer === l)) fail(`layer "${l}" has no node in the diagram`);

const edgeById = new Map();
for (const e of edges) {
  const where = `edge ${e.id}`;
  if (!e.id || edgeById.has(e.id) || nodeById.has(e.id)) fail(`${where}: missing or repeated id`);
  edgeById.set(e.id, e);
  for (const end of ['from', 'to']) if (!nodeById.has(e[end])) fail(`${where}: ${end} "${e[end]}" is not a node`);
  if (!['one', 'two', 'blocked'].includes(e.kind)) fail(`${where}: kind "${e.kind}" is not one, two or blocked`);
  if (!['allowed', 'checked', 'blocked'].includes(e.status)) fail(`${where}: status "${e.status}" is not allowed, checked or blocked`);
  if ((e.kind === 'blocked') !== (e.status === 'blocked')) fail(`${where}: kind and status disagree about blocked`);
  plain(`${where} label`, e.label);
  checkLine(where, e, e.label || '', false);
}

for (const [vid, v] of Object.entries(variants)) {
  const where = `variant ${vid}`;
  for (const key of Object.keys(v)) if (!['hide', 'show', 'rename', 'move', 'edge', 'why', 'rows', 'gap', 'ours'].includes(key)) fail(`${where}: unknown field "${key}"`);
  for (const op of ['hide', 'show']) for (const id of v[op] || []) if (!nodeById.has(id) && !edgeById.has(id)) fail(`${where}: ${op} names "${id}", which is not a node or an edge`);
  for (const [id, r] of Object.entries(v.rename || {})) {
    if (!nodeById.has(id)) { fail(`${where}: rename names "${id}", which is not a node`); continue; }
    plain(`${where} rename ${id}`, r && r.name);
    if (!r || typeof r.sub !== 'string' || !r.sub.trim()) fail(`${where}: rename ${id} has no sub`);
  }
  for (const [id, at] of Object.entries(v.move || {})) {
    if (!nodeById.has(id)) { fail(`${where}: move names "${id}", which is not a node`); continue; }
    checkAt(`${where} move ${id}`, at);
  }
  for (const [id, r] of Object.entries(v.edge || {})) {
    if (!edgeById.has(id)) { fail(`${where}: edge names "${id}", which is not an edge`); continue; }
    plain(`${where} edge ${id}`, r && r.label);
    if (!r || !['one', 'two', 'blocked'].includes(r.kind)) fail(`${where}: edge ${id} has an invalid kind`);
  }
  if (typeof v.why !== 'string' || !v.why.trim()) fail(`${where}: no why`);
  checkLine(where, v, v.why || '');
}

// ------------------------------------------------------------------ questions
const qById = new Map(questions.map(q => [q.id, q]));
if (questions.length < 4 || questions.length > 7) fail(`there are ${questions.length} questions; the shape allows 4 to 7`);
for (const id of QUESTIONS) if (!qById.has(id)) fail(`question "${id}" is missing (the six ids are fixed)`);
for (const q of questions) {
  plain(`question ${q.id} ask`, q.ask);
  const ch = Array.isArray(q.choices) ? q.choices : [];
  if (ch.length < 2 || ch.length > 6) fail(`question ${q.id}: ${ch.length} choices; the shape allows 2 to 6`);
  if (q.hint !== undefined) {
    plain(`question ${q.id} hint`, q.hint);
    if (typeof q.hint === 'string' && q.hint.length > 260) fail(`question ${q.id} hint: ${q.hint.length} characters; one plain line, at most 260`);
    const ids = [...String(q.hint).matchAll(/\{\{([^}]*)\}\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()).filter(Boolean));
    if (!ids.length) fail(`question ${q.id} hint: no source mark`);
    for (const id of ids) if (!rows.has(id)) fail(`question ${q.id} hint: row ${id} does not exist in the row files`);
    if (ids.length && !ids.some((id) => rows.get(id) && rows.get(id).status === 'VERIFIED')) fail(`question ${q.id} hint: no VERIFIED row supports it`);
  }
  if (new Set(ch.map(c => c.id)).size !== ch.length) fail(`question ${q.id}: repeated choice id`);
  for (const c of ch) {
    plain(`question ${q.id} choice ${c.id} label`, c.label);
    plain(`question ${q.id} choice ${c.id} note`, c.note);
    checkRowsIfAny(`question ${q.id} choice ${c.id}`, c);
    if (c.others !== undefined && (c.others !== true || !q.multi)) fail(`question ${q.id} choice ${c.id}: others is true or absent, and only on the multi question of places`);
    if (c.exclusive && !q.multi) fail(`question ${q.id} choice ${c.id}: exclusive only has a meaning on a multi question`);
  }
}
// Every question, and the start, shows a picture: a base name (a drawing stands in until the file
// is saved) and what it shows, in words, for a reader who cannot see it.
const PICTURE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
function checkPicture(where, o) {
  if (typeof o.picture !== 'string' || !PICTURE.test(o.picture)) fail(`${where}: picture must be a kebab-case base name with no extension`);
  plain(`${where} alt`, o.alt);
  if (typeof o.alt === 'string' && (o.alt.length < 40 || o.alt.length > 260)) fail(`${where}: alt is ${o.alt.length} characters; say what the picture shows in 40 to 260`);
}
for (const q of questions) checkPicture(`question ${q.id}`, q);
const pics = questions.map(q => q.picture).filter(Boolean);
if (new Set(pics).size !== pics.length) fail('two questions name the same picture');
const start = sit.start;
if (start === undefined) fail('situation.start is missing (the picture and sentence before the first question, and the reading path)');
else {
  checkPicture('start', start);
  if (pics.includes(start.picture)) fail('start: its picture is also a question\'s picture');
  for (const k of ['say', 'legend']) {
    plain(`start ${k}`, start[k]);
    if (typeof start[k] === 'string' && start[k].length > 200) fail(`start ${k}: longer than 200 characters`);
  }
  const path = Array.isArray(start.path) ? start.path : [];
  if (path.length < 3 || path.length > 12) fail(`start path: ${path.length} stops; the shape allows 3 to 12`);
  const seen = new Set();
  path.forEach((st, i) => {
    const where = `start path[${i}]`;
    const ids = Array.isArray(st.nodes) ? st.nodes : [];
    if (!ids.length) fail(`${where}: nodes must list one node, or alternatives`);
    for (const id of ids) {
      const n = nodeById.get(id);
      if (!n) fail(`${where}: "${id}" is not a node`);
      else if (n.kind === 'zone') fail(`${where}: "${id}" is a zone; a stop sits on a box`);
      if (seen.has(id)) fail(`${where}: "${id}" is already a stop`);
      seen.add(id);
    }
    plain(`${where} name`, st.name);
    // the tour's caption for this stop: one plain line
    plain(`${where} say`, st.say);
    if (typeof st.say === 'string' && (st.say.length < 8 || st.say.length > 80)) fail(`${where}: say is ${st.say.length} characters; one line about the box, 8 to 80`);
  });
  // the path starts at the reader, and its first stop is drawn whatever the answers
  if (path.length && (path[0].nodes || []).some(id => nodeById.get(id)?.hidden)) fail('start path: the first stop must be a node that is always drawn');
}
const choiceIds = q => new Set((q.choices || []).map(c => c.id));

// Every valid answer to one question. A multi question: any non-empty set of the ordinary
// choices, or one exclusive choice by itself.
function optionsOf(q) {
  const ch = q.choices || [];
  if (!q.multi) return ch.map(c => c.id);
  const normal = ch.filter(c => !c.exclusive).map(c => c.id);
  const out = [];
  for (let mask = 1; mask < (1 << normal.length); mask++) out.push(normal.filter((_, i) => mask & (1 << i)));
  for (const c of ch.filter(x => x.exclusive)) out.push([c.id]);
  return out;
}
const optionLists = questions.map(optionsOf);
const expected = optionLists.reduce((n, l) => n * l.length, 1);
function* combos(i = 0, acc = {}) {
  if (i === questions.length) { yield { ...acc }; return; }
  for (const opt of optionLists[i]) { acc[questions[i].id] = opt; yield* combos(i + 1, acc); }
}
const show = a => questions.map(q => `${q.id}=${Array.isArray(a[q.id]) ? a[q.id].join('+') : a[q.id]}`).join(' ');

// The default answers must be one of the valid combinations.
if (!sit.default) fail('situation.default is missing');
else for (const q of questions) {
  const d = sit.default[q.id];
  const ok = optionLists[questions.indexOf(q)].some(o => JSON.stringify(o) === JSON.stringify(d));
  if (!ok) fail(`situation.default: "${q.id}" is not a valid answer`);
}

// ------------------------------------------------------------------ rules, fixed part
const usedChoice = new Set();
function checkClause(where, clause) {
  if (clause === null || typeof clause !== 'object' || Array.isArray(clause)) { fail(`${where}: a condition must be an object`); return; }
  for (const [qid, want] of Object.entries(clause)) {
    const q = qById.get(qid);
    if (!q) { fail(`${where}: "${qid}" is not a question`); continue; }
    for (const w of [].concat(want)) {
      if (!choiceIds(q).has(w)) fail(`${where}: "${w}" is not a choice of "${qid}"`);
      usedChoice.add(`${qid}=${w}`);
    }
  }
}
const alternatives = c => (c === undefined ? [] : Array.isArray(c) ? c : [c]);
const ruleIds = new Set();
for (const r of rules) {
  const where = `rule ${r.id}`;
  if (!r.id || ruleIds.has(r.id)) fail(`${where}: missing or repeated id`);
  ruleIds.add(r.id);
  if (r.when === undefined) fail(`${where}: no when`);
  for (const c of alternatives(r.when)) checkClause(`${where} when`, c);
  for (const c of alternatives(r.unless)) checkClause(`${where} unless`, c);
  const set = r.set || {};
  if (r.set === undefined) fail(`${where}: no set`);
  for (const k of Object.keys(set)) if (!['variant', 'checklist', 'policy', 'verdict', 'risk'].includes(k)) fail(`${where}: set has an unknown field "${k}"`);
  if (set.variant !== undefined && !variants[set.variant]) fail(`${where}: variant "${set.variant}" does not exist`);
  for (const id of set.checklist || []) if (!checklist[id]) fail(`${where}: checklist item "${id}" does not exist`);
  for (const id of set.policy || []) {
    if (!blocks[id]) fail(`${where}: policy block "${id}" does not exist`);
    else if (blocks[id].opens !== undefined) fail(`${where}: names policy block "${id}", which opens a key; it is placed by the blocks written under it, not by a rule`);
  }
  for (const [risk, word] of Object.entries(set.verdict || {})) {
    if (!RISKS.includes(risk)) fail(`${where}: "${risk}" is not a risk id (ASI01 to ASI10)`);
    if (!VERDICTS.includes(word)) fail(`${where}: verdict "${word}" is not one of ${VERDICTS.join(', ')}`);
    if (word === 'contains') fail(`${where}: sets ${risk} to "contains"; the threat map gives no risk "contains", so no setup may`);
  }
  if (set.verdict && Object.keys(set.verdict).length && !r.ours) fail(`${where}: sets a verdict, which is this project's mapping, but is not marked ours`);
  if (set.risk !== undefined) {
    if (set.risk === null || typeof set.risk !== 'object' || Array.isArray(set.risk) || !Object.keys(set.risk).length) fail(`${where}: risk must be a non-empty map of risk ids to notes`);
    else for (const [risk, note] of Object.entries(set.risk)) {
      const nw = `${where} risk ${risk}`;
      if (!RISKS.includes(risk)) fail(`${where}: "${risk}" is not a risk id (ASI01 to ASI10)`);
      if (note === null || typeof note !== 'object' || Array.isArray(note)) { fail(`${nw}: a note must be an object`); continue; }
      for (const k of Object.keys(note)) if (!NOTE_FIELDS.includes(k)) fail(`${nw}: unknown field "${k}"`);
      if (!LEVELS.includes(note.level)) fail(`${nw}: level "${note.level}" is not one of ${LEVELS.join(', ')}`);
      plain(`${nw} say`, note.say);
      if (/contain/i.test(note.say || '')) fail(`${nw}: the note uses the word "contain"; a plan must never say a risk is contained`);
      if (note.detail !== undefined && (typeof note.detail !== 'string' || !note.detail.trim())) fail(`${nw}: detail is present but empty`);
      const items = note.checklist === undefined ? [] : note.checklist;
      if (!Array.isArray(items)) fail(`${nw}: checklist must be a list of item ids`);
      else for (const id of items) if (!checklist[id]) fail(`${nw}: checklist item "${id}" does not exist`);
      if (note.level === 'higher' && !(Array.isArray(items) && items.length)) fail(`${nw}: a "higher" note must name a checklist item the reader can act on`);
      checkLine(nw, note, note.say || '');
    }
  }
  // A rule that only sets risk notes may leave out its own say and rows: each note carries them.
  const riskOnly = Object.keys(set).length > 0 && Object.keys(set).every(k => k === 'risk');
  if (riskOnly && r.say === undefined && r.rows === undefined && r.gap === undefined) continue;
  plain(`${where} say`, r.say);
  checkLine(where, r, r.say || '');
}
for (const q of questions) for (const c of q.choices || []) {
  if (!usedChoice.has(`${q.id}=${c.id}`)) fail(`choice ${q.id}=${c.id}: no rule reads it, so choosing it changes nothing`);
}

for (const [id, c] of Object.entries(checklist)) {
  const where = `checklist ${id}`;
  if (c.advises !== undefined) {
    if (c.advises === null || typeof c.advises !== 'object' || Array.isArray(c.advises)) fail(`${where}: advises must map a question id to the answers it recommends`);
    else for (const [qid, want] of Object.entries(c.advises)) {
      const q = qById.get(qid);
      if (!q) fail(`${where}: advises names "${qid}", which is not a question`);
      else for (const w of [].concat(want)) if (!choiceIds(q).has(w)) fail(`${where}: advises "${w}", which is not a choice of "${qid}"`);
    }
  }
  plain(`${where} text`, c.text);
  if (typeof c.why !== 'string' || !c.why.trim()) fail(`${where}: no why`);
  if (c.detail !== undefined && (typeof c.detail !== 'string' || !c.detail.trim())) fail(`${where}: detail is present but empty`);
  checkLine(where, c, `${c.text || ''} ${c.why || ''}`);
}

// ------------------------------------------------------------------ policy blocks
// A small reader for the YAML these blocks use: maps, lists, plain scalars, whole-line comments.
function parseYaml(text) {
  const lines = text.split(/\r?\n/)
    .map(raw => ({ raw, indent: raw.length - raw.trimStart().length, text: raw.trim() }))
    .filter(l => l.text && !l.text.startsWith('#'));
  for (const l of lines) if (l.raw.includes('\t')) throw new Error('tab character');
  let i = 0;
  const scalar = s => {
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (/^-?\d+$/.test(s)) return Number(s);
    return s.replace(/^(['"])(.*)\1$/, '$2');
  };
  const pair = s => {
    const m = /^([A-Za-z0-9_.\-]+):(?:\s+(.*))?$/.exec(s);
    return m ? { key: m[1], value: m[2] } : null;
  };
  function block(indent) {
    if (i >= lines.length || lines[i].indent < indent) return null;
    indent = lines[i].indent;
    if (lines[i].text.startsWith('- ')) {
      const list = [];
      while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('- ')) {
        const rest = lines[i].text.slice(2).trim();
        const p = pair(rest);
        if (!p) { list.push(scalar(rest)); i++; continue; }
        // "- key: value" opens a map whose other keys sit two columns further in.
        lines[i] = { ...lines[i], indent: indent + 2, text: rest };
        list.push(map(indent + 2));
      }
      if (i < lines.length && lines[i].indent > indent) throw new Error(`unexpected indent at "${lines[i].text}"`);
      return list;
    }
    return map(indent);
  }
  function map(indent) {
    const out = {};
    while (i < lines.length && lines[i].indent === indent && !lines[i].text.startsWith('- ')) {
      const p = pair(lines[i].text);
      if (!p) throw new Error(`not "key: value": "${lines[i].text}"`);
      if (p.key in out) throw new Error(`key "${p.key}" appears twice`);
      i++;
      if (p.value !== undefined && p.value !== '') { out[p.key] = scalar(p.value); continue; }
      const child = block(indent + 1);
      out[p.key] = child === null ? null : child;
    }
    if (i < lines.length && lines[i].indent > indent) throw new Error(`unexpected indent at "${lines[i].text}"`);
    return out;
  }
  const doc = lines.length ? block(0) : {};
  if (i < lines.length) throw new Error(`could not read "${lines[i].text}"`);
  return doc === null ? {} : doc;
}
// The reader is strict: a key repeated in any map, at any depth (a top-level section, a key of a
// rule, a key of one endpoint or one list item), is an error, as it is to OpenShell (PL2). Prove it
// on small texts before relying on it, so a reader that stops seeing duplicates fails here.
for (const [what, text] of [
  ['a top-level key', 'version: 1\nnetwork_policies:\n  a:\n    binaries: []\nnetwork_policies:\n  b:\n    binaries: []'],
  ['a key of a named rule', 'network_policies:\n  a:\n    endpoints:\n      - host: x\n    endpoints:\n      - host: y'],
  ['a key of one list item', 'network_policies:\n  a:\n    endpoints:\n      - host: x\n        port: 1\n        port: 2'],
  ['a rule name', 'network_policies:\n  a:\n    binaries: []\n  a:\n    binaries: []'],
]) {
  let threw = '';
  try { parseYaml(text); } catch (e) { threw = e.message; }
  if (!/appears twice/.test(threw)) fail(`the YAML reader does not reject a repeated key (${what}); the whole-policy check cannot be trusted`);
}

// Every key and every scalar in a parsed block. Keys directly under network_policies are rule
// names the author chooses, not schema keys.
function walk(value, path, keys, scalars) {
  if (Array.isArray(value)) { for (const v of value) walk(v, path, keys, scalars); return; }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const name = path.length === 1 && path[0] === 'network_policies';
      if (!name) keys.add(k);
      walk(v, [...path, k], keys, scalars);
    }
    return;
  }
  if (value !== null) scalars.push({ key: path[path.length - 1], value: String(value), listItem: false });
}

const parsed = new Map();
for (const [id, b] of Object.entries(blocks)) {
  const where = `policy block ${id}`;
  if (typeof b.yaml !== 'string' || !b.yaml.trim()) { fail(`${where}: no yaml`); continue; }
  if (typeof b.why !== 'string' || !b.why.trim()) fail(`${where}: no why`);
  checkLine(where, b, b.why || '');
  // A block that opens a top-level key is that key alone; a block written under one is an entry,
  // indented, read as if under that key. Every key that blocks are written under has exactly one
  // block that opens it.
  if (b.opens !== undefined && b.under !== undefined) fail(`${where}: a block cannot both open a key and be written under one`);
  if (b.opens !== undefined && b.yaml !== `${b.opens}:`) fail(`${where}: opens "${b.opens}", so its yaml must be "${b.opens}:" alone`);
  if (b.under !== undefined) {
    const openers = Object.keys(blocks).filter(x => blocks[x].opens === b.under);
    if (openers.length !== 1) fail(`${where}: written under "${b.under}", which ${openers.length ? `${openers.length} blocks open` : 'no block opens'}; exactly one must`);
    const flush = b.yaml.split(/\r?\n/).find(l => l.trim() && !l.trim().startsWith('#') && !/^ {2}/.test(l));
    if (flush !== undefined) fail(`${where}: written under "${b.under}", so every line must be indented; "${flush}" is not`);
  }
  let doc;
  try { doc = parseYaml(b.yaml); } catch (e) { fail(`${where}: yaml does not parse (${e.message})`); continue; }
  if (Array.isArray(doc)) { fail(`${where}: yaml must be a map at the top`); continue; }
  if (b.under !== undefined) doc = { [b.under]: doc };
  parsed.set(id, doc);
  const tokens = Array.isArray(b.tokens) ? b.tokens : [];
  if (!tokens.length) fail(`${where}: no tokens`);
  for (const t of tokens) {
    if (typeof t.t !== 'string' || !t.t || typeof t.means !== 'string' || !t.means.trim()) { fail(`${where}: a token needs t and means`); continue; }
    if (!b.yaml.includes(t.t)) fail(`${where}: token "${t.t.split('\n')[0]}" is not in the yaml`);
    if (t.means.includes('`')) fail(`${where}: token "${t.t.split('\n')[0]}" explains with backticks; use plain words`);
  }
  const covers = line => tokens.filter(t => typeof t.t === 'string' && (line.includes(t.t) || t.t.includes(line)));
  for (const raw of b.yaml.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#\s*/, '');
    if (line && !covers(line).length && !covers(raw.trim()).length) fail(`${where}: no token explains the line "${raw.trim()}"`);
  }
  const keys = new Set();
  const scalars = [];
  walk(doc, [], keys, scalars);
  for (const k of keys) if (!wordIn(k, plText)) fail(`${where}: key "${k}" is not mentioned by any PL row`);
  const cited = (b.rows || []).map(r => (rows.get(r) || {}).claim || '').join('\n');
  for (const s of scalars) {
    if (s.value === 'true' || s.value === 'false') continue;
    const mine = tokens.some(t => t.yours && typeof t.t === 'string' && t.t.includes(s.value));
    if (mine) continue;
    if (!wordIn(s.value, plText) && !wordIn(s.value, cited)) {
      fail(`${where}: value "${s.value}" (${s.key}) is in no PL row and no row the block cites, and is not marked as the reader's own`);
    }
  }
  for (const k of b.absent || []) if (k in doc) fail(`${where}: says "${k}" is absent and also writes it`);
}

// Merge the blocks of one combination. Returns the merged policy; reports conflicts.
function mergePolicy(ids, combo) {
  const merged = {};
  const owner = {};
  const endpoints = new Map();
  for (const id of ids) {
    const doc = parsed.get(id);
    if (!doc) continue;
    for (const [k, v] of Object.entries(doc)) {
      if (k === 'network_policies' && v && typeof v === 'object' && !Array.isArray(v)) {
        merged[k] = merged[k] || {};
        owner[k] = owner[k] || id;
        for (const [name, rule] of Object.entries(v)) {
          if (name in merged[k]) fail(`policy conflict: blocks ${owner[`np.${name}`]} and ${id} both write the rule "${name}"`, combo);
          merged[k][name] = rule;
          owner[`np.${name}`] = id;
          for (const ep of (rule && rule.endpoints) || []) {
            const ports = [].concat(ep.ports !== undefined ? ep.ports : ep.port);
            for (const p of ports) {
              const key = `${String(ep.host).toLowerCase()}:${p}`;
              if (endpoints.has(key)) fail(`policy conflict: blocks ${endpoints.get(key)} and ${id} both write an endpoint for ${key}`, combo);
              endpoints.set(key, id);
            }
          }
        }
        continue;
      }
      if (k in merged) fail(`policy conflict: blocks ${owner[k]} and ${id} both write "${k}"`, combo);
      merged[k] = v;
      owner[k] = id;
    }
  }
  for (const id of ids) for (const k of (blocks[id] && blocks[id].absent) || []) {
    if (k in merged) fail(`policy conflict: block ${id} says "${k}" is absent and block ${owner[k] || 'another'} writes it`, combo);
  }
  return merged;
}

// ------------------------------------------------------------------ the checklist, most important first
// The plan shows each combination's checklist in this order, the first FIRST_CHECKS in full:
//   1. by how many of the risks these answers rate "higher" name the item in a note (more first);
//   2. then an item that an answer brought (a rule that reads at least one question gives it)
//      before one that every setup gets;
//   3. then the order the rules give.
// Written here on its own; guide/src/rules.js has the page's version (rankChecklist).
const readsAnswer = (r) => [...alternatives(r.when), ...alternatives(r.unless)].some((c) => c && Object.keys(c).length);
function rankChecklist(on, items, level) {
  const weight = new Map(items.map((id) => [id, 0]));
  for (const risk of RISKS) {
    if (!level.get(risk) || level.get(risk).level !== 'higher') continue;
    const named = new Set();
    for (const r of on) {
      const note = r.set && r.set.risk && r.set.risk[risk];
      if (note && Array.isArray(note.checklist)) for (const id of note.checklist) named.add(id);
    }
    for (const id of named) if (weight.has(id)) weight.set(id, weight.get(id) + 1);
  }
  const specific = new Set(on.filter(readsAnswer).flatMap((r) => (r.set && r.set.checklist) || []));
  return items
    .map((id, i) => ({ id, i, w: weight.get(id), s: specific.has(id) ? 0 : 1 }))
    .sort((a, b) => b.w - a.w || a.s - b.s || a.i - b.i)
    .map((x) => x.id);
}

// ------------------------------------------------------------------ every combination
// The blocks in the order the plan shows them: the blocks written under one top-level key stand
// together where the first of them would stand, after the one block that opens that key.
function arrange(ids) {
  const out = [];
  const placed = new Set();
  for (const id of ids) {
    const b = blocks[id] || {};
    if (b.opens !== undefined) continue;
    if (b.under === undefined) { out.push(id); continue; }
    if (placed.has(b.under)) continue;
    placed.add(b.under);
    for (const [oid, o] of Object.entries(blocks)) if (o.opens === b.under) out.push(oid);
    for (const x of ids) if ((blocks[x] || {}).under === b.under) out.push(x);
  }
  return out;
}
const matchClause = (clause, a) => Object.entries(clause).every(([qid, want]) => {
  const got = [].concat(a[qid]);
  return [].concat(want).some(w => got.includes(w));
});
const fires = (r, a) => alternatives(r.when).some(c => matchClause(c, a)) && !alternatives(r.unless).some(c => matchClause(c, a));
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const inside = (a, z) => a[0] >= z[0] && a[1] >= z[1] && a[0] + a[2] <= z[0] + z[2] && a[1] + a[3] <= z[1] + z[3];
function zoneChain(id) {
  const chain = [];
  for (let z = nodeById.get(id) && nodeById.get(id).zone; z && !chain.includes(z); z = nodeById.get(z) && nodeById.get(z).zone) chain.push(z);
  return chain;
}

const fired = new Map(rules.map(r => [r.id, 0]));
const usedVariant = new Set();
const usedItem = new Set();
const usedBlock = new Set();
let count = 0;
let wholeParsed = 0;
let maxVisible = 0;
let minChecklist = Infinity;
const levelsSeen = new Map(RISKS.map(r => [r, new Set()]));

for (const a of combos()) {
  count++;
  const combo = show(a);
  const on = rules.filter(r => fires(r, a));
  for (const r of on) fired.set(r.id, fired.get(r.id) + 1);

  // the diagram
  const vids = [...new Set(on.map(r => r.set && r.set.variant).filter(Boolean))];
  if (!vids.length) fail('no diagram variant resolves', combo);
  const visible = new Map(nodes.map(n => [n.id, !n.hidden]));
  const edgeHidden = new Map(edges.map(e => [e.id, !!e.hidden]));
  const at = new Map(nodes.map(n => [n.id, n.at]));
  const by = { vis: new Map(), rename: new Map(), move: new Map(), edge: new Map() };
  const setOnce = (kind, id, value, vid) => {
    const prev = by[kind].get(id);
    const text = JSON.stringify(value);
    if (prev && prev.text !== text) fail(`contradiction: variants ${prev.vid} and ${vid} set different ${kind === 'vis' ? 'visibility' : kind} for "${id}"`, combo);
    else by[kind].set(id, { text, vid });
  };
  for (const vid of vids) {
    const v = variants[vid];
    if (!v) continue;
    usedVariant.add(vid);
    for (const [op, flag] of [['show', true], ['hide', false]]) for (const id of v[op] || []) {
      setOnce('vis', id, flag, vid);
      if (visible.has(id)) visible.set(id, flag); else if (edgeHidden.has(id)) edgeHidden.set(id, !flag);
    }
    for (const [id, r] of Object.entries(v.rename || {})) setOnce('rename', id, r, vid);
    for (const [id, p] of Object.entries(v.move || {})) { setOnce('move', id, p, vid); if (isAt(p)) at.set(id, p); }
    for (const [id, r] of Object.entries(v.edge || {})) setOnce('edge', id, r, vid);
  }
  const shown = nodes.filter(n => visible.get(n.id));
  const things = shown.filter(n => n.kind !== 'zone');
  const zones = shown.filter(n => n.kind === 'zone');
  maxVisible = Math.max(maxVisible, things.length);
  if (things.length > MAX_VISIBLE) fail(`${things.length} boxes and chips are visible; the most allowed is ${MAX_VISIBLE}`, combo);
  for (const n of shown) {
    const p = at.get(n.id);
    if (!isAt(p)) continue;
    if (p[0] < 0 || p[1] < 0 || p[0] + p[2] > COLUMNS) fail(`node ${n.id} at [${p}] is outside the ${COLUMNS}-column grid`, combo);
    const chain = zoneChain(n.id);
    if (chain.length && visible.get(chain[0]) && isAt(at.get(chain[0])) && !inside(p, at.get(chain[0]))) {
      fail(`node ${n.id} at [${p}] is not inside its zone ${chain[0]} at [${at.get(chain[0])}]`, combo);
    }
    if (n.kind !== 'zone') for (const z of zones) {
      if (chain.includes(z.id) || !isAt(at.get(z.id))) continue;
      if (overlap(p, at.get(z.id))) fail(`node ${n.id} at [${p}] lies over zone ${z.id}, which it does not belong to`, combo);
    }
  }
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const p = at.get(things[i].id);
    const q = at.get(things[j].id);
    if (isAt(p) && isAt(q) && overlap(p, q)) {
      const same = (things[i].zone || '') === (things[j].zone || '');
      fail(`overlap: ${things[i].id} at [${p}] and ${things[j].id} at [${q}]${same ? ` in zone ${things[i].zone || '(none)'}` : ''}`, combo);
    }
  }
  const liveEdges = edges.filter(e => !edgeHidden.get(e.id) && visible.get(e.from) && visible.get(e.to));
  for (const n of things.filter(x => x.kind === 'chip')) {
    if (!liveEdges.some(e => e.from === n.id || e.to === n.id)) fail(`chip ${n.id} is visible with no edge to or from it`, combo);
  }

  // the checklist
  const items = [...new Set(on.flatMap(r => (r.set && r.set.checklist) || []))];
  for (const id of items) usedItem.add(id);
  minChecklist = Math.min(minChecklist, items.length);
  if (!items.length) fail('the checklist is empty', combo);

  // the policy
  const pids = arrange([...new Set(on.flatMap(r => (r.set && r.set.policy) || []))]);
  for (const id of pids) usedBlock.add(id);
  if (!pids.length) fail('the policy has no block', combo);
  else {
    const merged = mergePolicy(pids, combo);
    if (!('version' in merged)) fail('the policy has no version line', combo);
    // The policy as the page shows it, its parts one after another, read as one YAML document:
    // no key may appear twice anywhere in it (PL2), and it must read as one map.
    const whole = pids.map(id => (blocks[id] && blocks[id].yaml) || '').join('\n');
    try {
      const doc = parseYaml(whole);
      if (Array.isArray(doc)) fail('the policy as the page shows it is a list, not one map', combo);
      else {
        // each entry lands under the key it is written for, not inside another section
        const lost = pids.filter(id => blocks[id].under !== undefined && parsed.has(id))
          .flatMap(id => Object.keys(parsed.get(id)[blocks[id].under] || {}).filter(name => !(doc[blocks[id].under] && name in doc[blocks[id].under])).map(name => `${id}: ${name}`));
        if (lost.length) fail(`the policy as the page shows it puts entries outside the key they are written under: ${lost.join(', ')}`, combo);
        else wholeParsed++;
      }
    } catch (e) {
      fail(`the policy as the page shows it is not one valid YAML document: ${e.message} (PL2)`, combo);
    }
  }

  // the verdicts
  const verdict = new Map();
  for (const r of on) for (const [risk, word] of Object.entries((r.set && r.set.verdict) || {})) {
    const prev = verdict.get(risk);
    if (prev && prev.word !== word) fail(`risk ${risk} gets two verdicts: "${prev.word}" from rule ${prev.rule} and "${word}" from rule ${r.id}`, combo);
    else verdict.set(risk, { word, rule: r.id });
  }

  // the risk notes: every risk at least one, one level per risk, named checklist items present
  const level = new Map();
  for (const r of on) for (const [risk, note] of Object.entries((r.set && r.set.risk) || {})) {
    if (!note || typeof note !== 'object') continue;
    const prev = level.get(risk);
    if (prev && prev.level !== note.level) fail(`risk ${risk} gets two levels: "${prev.level}" from rule ${prev.rule} and "${note.level}" from rule ${r.id}`, combo);
    else if (!prev) level.set(risk, { level: note.level, rule: r.id });
    for (const id of Array.isArray(note.checklist) ? note.checklist : []) {
      if (checklist[id] && !items.includes(id)) fail(`rule ${r.id} risk ${risk}: names checklist item "${id}", which this combination's checklist does not hold`, combo);
    }
  }
  for (const risk of RISKS) {
    const got = level.get(risk);
    if (!got) fail(`risk ${risk} has no risk note`, combo);
    else levelsSeen.get(risk).add(got.level);
  }

  // content from others: a place that brings it in makes goal hijack not lower, whatever "meets" says
  const brings = questions.filter((q) => q.multi).flatMap((q) => (q.choices || []).filter((c) => c.others && [].concat(a[q.id]).includes(c.id)).map((c) => c.id));
  if (brings.length && level.get('ASI01') && level.get('ASI01').level === 'lower') fail(`goal hijack (ASI01) is rated lower, though ${brings.join(' and ')} brings in what others wrote`, combo);

  // one recommendation per question: every item that advises a question advises the same answers
  const advice = new Map();
  for (const id of items) for (const [qid, want] of Object.entries((checklist[id] && checklist[id].advises) || {})) {
    const key = [].concat(want).slice().sort().join('+');
    const prev = advice.get(qid);
    if (prev && prev.key !== key) fail(`two recommendations for "${qid}": ${prev.id} advises ${prev.key} and ${id} advises ${key}`, combo);
    else if (!prev) advice.set(qid, { key, id });
  }
  const ranked = rankChecklist(on, items, level);
}

if (count !== expected) fail(`walked ${count} combinations but the questions give ${expected}`);
if (expected !== EXPECTED_COMBINATIONS) fail(`the questions give ${expected} combinations; this checker expects ${EXPECTED_COMBINATIONS} (change EXPECTED_COMBINATIONS when a choice is added or taken away on purpose)`);
for (const [id, n] of fired) if (!n) fail(`rule ${id} never fires`);
for (const id of Object.keys(variants)) if (!usedVariant.has(id)) fail(`variant ${id}: no rule that fires uses it`);
for (const id of Object.keys(checklist)) if (!usedItem.has(id)) fail(`checklist ${id}: no rule that fires uses it`);
for (const id of Object.keys(blocks)) if (!usedBlock.has(id)) fail(`policy block ${id}: no rule that fires uses it`);

// ------------------------------------------------------------------ report
if (!quiet) for (const p of problems) {
  const hit = seen.get(p);
  console.log(hit.first ? `${p}  [${hit.count} of ${count} combinations; first: ${hit.first}]` : p);
}
console.log(
  `${count} combinations (${questions.map((q, i) => `${q.id} ${optionLists[i].length}`).join(' x ')}): ` +
  `${nodes.length} nodes, ${edges.length} edges, ${Object.keys(variants).length} variants, ${rules.length} rules, ` +
  `${Object.keys(checklist).length} checklist items, ${Object.keys(blocks).length} policy blocks; ` +
  `${lineCount} sourced lines against ${rows.size} rows; at most ${maxVisible} boxes visible, at least ${minChecklist === Infinity ? 0 : minChecklist} checklist items; ` +
  `${[...levelsSeen.values()].filter(s => s.size > 1).length} of ${RISKS.length} risks change level with the answers; ` +
  `${wholeParsed} of ${count} whole policies read as one YAML document with no repeated key. ` +
  `${problems.length} problems.`
);
process.exit(problems.length ? 1 : 0);
