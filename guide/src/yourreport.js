// The reader's own Inspector report: checked here, held in this page's memory, and nothing else.
//
// checkReport(text) is the only way a report gets in. It is written by hand, not with a schema
// library, and it is strict: a file that is too big, is not JSON, holds a name that could reach
// an object's prototype (__proto__, constructor, prototype), or is not shaped like a report from
// watch/lib/report.mjs is refused with one plain sentence. What it accepts is copied, field by
// field, into new objects that hold only the fields the page reads, as plain strings, numbers and
// booleans. Nothing in a report is ever turned into HTML, followed as a link or loaded as an image:
// the sections that show it write it with textContent.
//
// The report store has no persistence: no storage API, no cookie, no address parameter, no
// request. Clear() forgets it. tools/build-weakmap.mjs imports checkReport to check the example.

import { looksTechnical } from './markup.js';

export const MAX_BYTES = 2 * 1024 * 1024;
export const ANSWERS = ['weak', 'unknown', 'cannot-be-checked', 'sound'];
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const LIMITS = { findings: 5000, couldNotSee: 200, text: 4000, short: 300, nodes: 300000, depth: 24 };

const refuse = (why) => ({ ok: false, why });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Every object in the parsed file, walked once: no name that could reach a prototype, not too deep,
// not too many values.
function walkOk(root) {
  const stack = [[root, 0]];
  let n = 0;
  while (stack.length) {
    const [v, d] = stack.pop();
    if (++n > LIMITS.nodes) return 'it holds far more values than a report does';
    if (d > LIMITS.depth) return 'it is nested far deeper than a report is';
    if (v === null || typeof v !== 'object') continue;
    for (const k of Object.keys(v)) {
      if (BAD_KEYS.has(k)) return `it holds a field named "${k}", which a report never has`;
      stack.push([v[k], d + 1]);
    }
  }
  return null;
}

function text(v, max, where, { optional = true, nullable = false } = {}) {
  if (v === undefined || (nullable && v === null)) {
    if (optional || nullable) return { v: null };
    return { e: `${where} is missing` };
  }
  if (typeof v !== 'string') return { e: `${where} is not text` };
  if (v.length > max) return { e: `${where} is longer than a report would write` };
  return { v: String(v) };
}

// Text in, a checked copy out: { ok: true, report } or { ok: false, why }.
export function checkReport(raw) {
  if (typeof raw !== 'string') return refuse('This is not a file the page can read.');
  if (raw.length > MAX_BYTES) return refuse(`This file is larger than ${MAX_BYTES / 1024 / 1024} MB, and an Inspector report is much smaller. It was not opened.`);
  let j;
  try {
    j = JSON.parse(raw);
  } catch {
    return refuse('This file is not an Inspector report: it is not written in JSON, the format the Inspector uses.');
  }
  const bad = walkOk(j);
  if (bad) return refuse(`This file was not opened: ${bad}.`);
  const notReport = (why) => refuse(`This file is not an Inspector report: ${why}.`);
  if (!isObj(j)) return notReport('it is not a single record');
  if (j.report !== 'OpenShell Inspector') return notReport('it does not say it was written by the OpenShell Inspector');
  const when = text(j.when, 40, 'its date', { optional: false });
  if (when.e) return notReport(when.e);
  if (!/^\d{4}-\d{2}-\d{2}/.test(when.v)) return notReport('its date is not a date');
  if (!isObj(j.counts)) return notReport('it has no counts');
  const counts = {};
  for (const a of ANSWERS) {
    const c = j.counts[a];
    if (!Number.isInteger(c) || c < 0 || c > LIMITS.findings) return notReport(`its count of "${a}" is not a number`);
    counts[a] = c;
  }
  if (!Array.isArray(j.findings) || !j.findings.length) return notReport('it has no list of findings');
  if (j.findings.length > LIMITS.findings) return notReport('it has more findings than the register has weak points');
  const machine = j.machine === undefined ? {} : j.machine;
  if (!isObj(machine)) return notReport('its machine record is not a record');
  const openshell = text(machine.openshell, 60, 'the OpenShell version', { nullable: true });
  const describes = text(machine.registerDescribes, 60, 'the version the register describes', { nullable: true });
  if (openshell.e || describes.e) return notReport(openshell.e || describes.e);

  const findings = [];
  const seen = Object.fromEntries(ANSWERS.map((a) => [a, 0]));
  for (let i = 0; i < j.findings.length; i++) {
    const f = j.findings[i];
    const at = `finding ${i + 1}`;
    if (!isObj(f)) return notReport(`${at} is not a record`);
    if (typeof f.id !== 'string' || !/^WP\d{1,4}$/.test(f.id)) return notReport(`${at} does not name a weak point (WP and a number)`);
    if (!ANSWERS.includes(f.answer)) return notReport(`${at} answers "${String(f.answer).slice(0, 30)}", not sound, weak, unknown or cannot be checked`);
    if (f.stage !== undefined && !(Number.isInteger(f.stage) && f.stage >= 1 && f.stage <= 9)) return notReport(`${at} has a stage that is not 1 to 9`);
    if (f.applies !== undefined && typeof f.applies !== 'boolean') return notReport(`${at} has an "applies" that is not yes or no`);
    if (f.serious !== undefined && !(typeof f.serious === 'number' && Number.isFinite(f.serious))) return notReport(`${at} has a seriousness that is not a number`);
    const out = { id: f.id, answer: f.answer, stage: f.stage ?? null, applies: f.applies ?? null, serious: f.serious ?? 9 };
    const fields = [['component', LIMITS.short], ['family', 40], ['seen', LIMITS.text], ['means', LIMITS.text], ['fix', LIMITS.text], ['detail', LIMITS.text], ['question', LIMITS.text]];
    for (const [k, max] of fields) {
      const t = text(f[k], max, `the "${k}" of ${at}`);
      if (t.e) return notReport(t.e);
      out[k] = t.v;
    }
    seen[f.answer]++;
    findings.push(Object.freeze(out));
  }
  for (const a of ANSWERS) if (seen[a] !== counts[a]) return notReport(`its counts do not match its findings (it says ${counts[a]} ${a}, and lists ${seen[a]})`);
  let couldNotSee = [];
  if (j.couldNotSee !== undefined) {
    if (!Array.isArray(j.couldNotSee) || j.couldNotSee.length > LIMITS.couldNotSee || j.couldNotSee.some((s) => typeof s !== 'string' || s.length > LIMITS.text)) return notReport('its list of what it could not see is not a list of sentences');
    couldNotSee = j.couldNotSee.map(String);
  }
  return {
    ok: true,
    report: Object.freeze({ when: when.v, openshell: openshell.v, registerDescribes: describes.v, counts: Object.freeze(counts), findings: Object.freeze(findings), couldNotSee: Object.freeze(couldNotSee) }),
  };
}

// The four answers in the page's words.
export const ANSWER_WORDS = {
  weak: { word: 'Weak', say: 'something to look at and fix' },
  unknown: { word: 'Unknown', say: 'the Inspector could not tell' },
  'cannot-be-checked': { word: 'A question for you', say: 'a machine cannot check these' },
  sound: { word: 'Sound', say: 'sound, as far as the Inspector could see' },
};

// A report's sentence, added to an element as text. A sentence that reads as a command, a file path
// or a setting name goes in a span shown only with "Show the detail", as the page's own words do.
// Nothing is parsed as HTML: every piece is a text node.
export function splitText(el, value) {
  const parts = String(value).match(/[^.!?]+(?:[.!?]+(?:["”)]+)?|$)\s*/g) || [String(value)];
  for (const s of parts) {
    if (!s.trim()) continue;
    if (looksTechnical(s)) {
      const span = document.createElement('span');
      span.className = 'd2';
      span.textContent = s;
      el.appendChild(span);
    } else el.appendChild(document.createTextNode(s));
  }
  return el;
}

// The worst of several answers, for an entry with more than one finding and for a square of the map.
const WORST = ['weak', 'unknown', 'cannot-be-checked', 'sound'];
export const worstAnswer = (list) => WORST.find((a) => list.includes(a)) || null;

// ------------------------------------------------------------------ the page's memory
const subs = new Set();
let current = null; // { report, name, byId: Map(id -> { answer, findings[] }) }

export const yourReport = {
  get value() {
    return current;
  },
  set(report, name) {
    const byId = new Map();
    for (const f of report.findings) {
      const e = byId.get(f.id) || { answer: null, findings: [] };
      e.findings.push(f);
      e.answer = worstAnswer(e.findings.map((x) => x.answer));
      byId.set(f.id, e);
    }
    current = { report, name: String(name || ''), byId };
    for (const fn of subs) fn(current);
  },
  clear() {
    current = null;
    for (const fn of subs) fn(null);
  },
  subscribe(fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },
};
