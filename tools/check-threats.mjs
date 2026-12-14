#!/usr/bin/env node
// Checks the threat map's verdicts and second marks (guide/lessons/parts/threats.json) without a
// browser.
//
//   the verdict   every risk's verdict is "limits" or "not-its-job". A stronger word ("contains")
//                 is accepted only for a risk listed in OVERRIDES below, with the rows that
//                 support it; each such row must be in guide/data/claims.json and be neither
//                 withdrawn nor unverified. The list is empty: no risk is contained as shipped.
//   the mark      the second mark beside each verdict is computed by the page's own function
//                 (shippedMark in guide/src/shipped.js, which src/sections/threatmap.js uses), so
//                 the rule is not copied here. The mark must be one of the three the page allows,
//                 and it must equal EXPECTED below, written out by hand. A rewording of a
//                 condition that silently flips a mark therefore fails here, and EXPECTED (and the
//                 SHIP table in tools/selftest.mjs) must be changed on purpose.
//   the list      the risks are exactly the ten of EXPECTED, each once.
//
// Then it plants two faults in copies held in memory, "contains" on one risk and a condition
// reworded so that its mark flips on another, and fails unless each one is caught.
//
//   node tools/check-threats.mjs                 check the file, then the planted copies
//   node tools/check-threats.mjs --file <path>   check another copy of the file (for testing)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shippedMark } from '../guide/src/shipped.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT = join(ROOT, 'guide/lessons/parts/threats.json');
const CLAIMS = join(ROOT, 'guide/data/claims.json');

const VERDICTS = ['limits', 'not-its-job'];

// A risk whose verdict may be stronger than "limits", with the rows that support it.
//   ASI00: { verdict: 'contains', rows: ['PL1', 'RT2'], why: 'one sentence' }
const OVERRIDES = {};

// The three marks the page can show: kind, and the words it shows for that kind.
const MARKS = {
  shipped: 'works as shipped',
  needs: 'needs you to switch something on',
  none: 'no setting changes this',
};

// The mark each risk should get, written out by hand from the ten conditions.
const EXPECTED = {
  ASI01: 'shipped',
  ASI02: 'needs',
  ASI03: 'needs',
  ASI04: 'shipped',
  ASI05: 'needs',
  ASI06: 'none',
  ASI07: 'needs',
  ASI08: 'needs',
  ASI09: 'shipped',
  ASI10: 'needs',
};

function check(threats, rows) {
  const problems = [];
  const items = Array.isArray(threats.items) ? threats.items : [];
  const seen = new Set();
  for (const x of items) {
    const id = x.id;
    if (seen.has(id)) problems.push(`${id}: listed twice`);
    seen.add(id);
    if (!(id in EXPECTED)) problems.push(`${id}: not one of the ten risks this check knows`);
    if (!VERDICTS.includes(x.verdict)) {
      const o = OVERRIDES[id];
      if (!o || o.verdict !== x.verdict) problems.push(`${id}: verdict "${x.verdict}" is not ${VERDICTS.join(' or ')}, and no override for it is listed in tools/check-threats.mjs`);
      else {
        const bad = (o.rows || []).filter((r) => !rows[r] || ['withdrawn', 'unverified'].includes(rows[r].status));
        if (!o.rows || !o.rows.length || bad.length) problems.push(`${id}: the override for "${x.verdict}" needs rows that exist and are not withdrawn or unverified${bad.length ? ` (${bad.join(', ')})` : ''}`);
      }
    }
    const m = shippedMark(x);
    if (!(m.kind in MARKS) || MARKS[m.kind] !== m.word) problems.push(`${id}: second mark "${m.word}" (${m.kind}) is not one of: ${Object.values(MARKS).join('; ')}`);
    else if (id in EXPECTED && m.kind !== EXPECTED[id]) problems.push(`${id}: second mark is "${m.word}", expected "${MARKS[EXPECTED[id]]}" (from the condition: "${String(x.verdictWhen || '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').trim()}")`);
  }
  for (const id of Object.keys(EXPECTED)) if (!seen.has(id)) problems.push(`${id}: missing`);
  return { problems, items };
}

const args = process.argv.slice(2);
const fi = args.indexOf('--file');
const file = fi >= 0 ? args[fi + 1] : DEFAULT;
if (fi >= 0 && !file) { console.error('usage: node tools/check-threats.mjs [--file <threats.json>]'); process.exit(2); }

const threats = JSON.parse(readFileSync(file, 'utf8'));
const rows = JSON.parse(readFileSync(CLAIMS, 'utf8')).rows || {};
const { problems, items } = check(threats, rows);
for (const p of problems) console.log(`  ${p}`);

// The planted faults, in copies held in memory.
const copy = () => JSON.parse(JSON.stringify(threats));
const plants = [];
{
  const t = copy();
  const x = t.items.find((r) => r.verdict === 'limits');
  if (x) { x.verdict = 'contains'; plants.push([`"contains" planted on ${x.id}`, check(t, rows).problems]); }
}
{
  const t = copy();
  const x = t.items.find((r) => shippedMark(r).kind === 'shipped');
  if (x) { x.verdictWhen = `${x.verdictWhen || ''} It holds once you switch it on.`.trim(); plants.push([`condition reworded on ${x.id} (works as shipped -> needs you to switch something on)`, check(t, rows).problems]); }
}
let caught = 0;
for (const [what, got] of plants) {
  const ok = got.length > problems.length;
  if (ok) caught++;
  console.log(`  planted ${what}: ${ok ? `caught (${got.find((p) => !problems.includes(p))})` : 'NOT caught'}`);
}

const marks = items.map((x) => `${x.id} ${shippedMark(x).kind}`).join(', ');
console.log(`${items.length} risks: verdicts ${[...new Set(items.map((x) => x.verdict))].join(', ')}; marks ${marks}. ${problems.length} problems; ${caught} of 2 planted faults caught.`);
process.exit(problems.length || caught !== 2 || plants.length !== 2 ? 1 : 0);
