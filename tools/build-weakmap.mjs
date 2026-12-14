#!/usr/bin/env node
// Builds the data of the guide's weak-point map, guide/data/weakmap.json, from the weak-point
// register (register/weak-points.json), and the made-up example report the page can load,
// guide/data/example-report.json. The register is the source; this tool only reads it.
//
//   node tools/build-weakmap.mjs            write guide/data/weakmap.json
//   node tools/build-weakmap.mjs --example  also run the Inspector against the planted machine in
//                                           watch/test/fixtures/, with every value that identifies
//                                           the machine it was made from swapped for an invented
//                                           one (INVENTED), and write the example report
//   node tools/build-weakmap.mjs --check    write nothing; exit 1 if weakmap.json differs from a
//                                           fresh build, the plain-words file is there but lacks
//                                           an entry, or the example report is missing, is
//                                           refused by the page's own check (guide/src/yourreport.js),
//                                           trips the secret scan, names a withheld id, or names a
//                                           value of the fixture machine (machineValues)
//   --plain <file>                          for tests: read this plain-words file in place of
//                                           guide/data/weakmap-plain.json (a missing path: none)
//   --withheld <file> --out <file>          for tests: build a copy of the map's data with another
//                                           withheld list, written to <file> (tools/selftest.mjs)
//
// Withheld ids. guide/data/withheld.json lists weak-point ids to leave out of the guide (items
// reported privately to OpenShell, until its maintainers answer). A listed id is left out of
// weakmap.json and of the example report, so the page never shows it. Withdrawn entries are left
// out too. Nothing in the output says how many were left out, or why.
//
// What each entry carries (one entry per line, in register order):
//   id, stage, kind            as in the register (kind: part | setting | process | person)
//   component                  the register's name for it (the page shows it as a small label, and
//                              only in the detail when it reads as a setting or a file)
//   title                      one plain sentence that says what the weak point is: the first
//                              sentence of the weak point that does not read as a command, a file
//                              path or a setting name (the page's own test, src/markup.js
//                              looksTechnical); failing that, the first such sentence of "how it
//                              is used"; failing both, null (the page then says the words are in
//                              the detail). titleFrom says which field it came from.
//   weak, how, stops, check, fix   the register's text as sentences: [[sentence, technical], ...],
//                              technical 1 when the sentence reads as a command, a file path or a
//                              setting name (shown only with "Show the detail"). Row ids written
//                              inside the text ("(UP52, UP54)") are taken out; the entry's rows
//                              are shown as one source mark instead. Backticks are kept.
//   usedBy                     the register's "who can use it" words
//   stopped                    false when the register says nothing in OpenShell stops it
//   canRun, inspector          whether a machine can check it (yes | partly | no), and whether the
//                              Inspector has a check for it
//   status                     verified | inferred | unverified (the register's evidence status)
//   rows, asi                  the audit rows behind it, and the OWASP risks it bears on
//   people                     true when a person is the weak point (kind person) or a way in
//                              (usedBy names a tricked user, a compromised user, an insider or the
//                              supplier): the map's "only people" filter
//   who                        for kind person: you | team | either
//   plain                      present when guide/data/weakmap-plain.json is: { weak, how, fix },
//                              the weak point, how it is used and the fix in plain words. The map
//                              shows these with the detail off, and weak, how and fix above only
//                              with the detail on. See "plain words" below.
//   only                       present when the entry is tied to a setup the reader's answers can
//                              rule out: a list of alternatives, each { questionId: [choiceIds] };
//                              the entry is relevant when any one alternative is met by every
//                              question it names. See RELEVANCE below.
//
// RELEVANCE: the rule behind "only what my answers make relevant". It reads the register's
// component name and its stated condition (the "limit": "Only when ...", "On the Kubernetes driver
// only ..."), never the rest of the text, and uses two of the reader's answers (src/state.js):
//   1. Where the room is built. An entry that names a way of building the room (Docker or the
//      Compose gateway; Podman; the microVM or VM driver, libkrun, virtiofs, QEMU; Kubernetes,
//      Helm, a Pod, the CNI, the Agent Sandbox controller) applies only to the ways it names.
//   2. Who uses it. An entry about single sign-on (OIDC, a single sign-on account, machine
//      sign-in, sign-in through a reverse proxy) applies to a team, or to one person on a cluster,
//      because there the docs recommend single sign-on even for one person (the situation's own
//      rule for who=me and where=kubernetes). An entry about several people sharing a setup (a
//      shared certificate, an insider) applies only to a team.
//   When an entry is tied both ways, both must hold. Everything else is relevant to every
//   reader: a weak point with no such tie can reach any setup.
//   tools/selftest.mjs checks the page's counts against this file for two sets of answers.
//
// No timestamp in weakmap.json: a rebuild from unchanged inputs is byte-identical.

import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { looksTechnical } from '../guide/src/markup.js';
import { checkReport } from '../guide/src/yourreport.js';
import { scanText } from '../watch/lib/secrets.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REL = { register: 'register/weak-points.json', withheld: 'guide/data/withheld.json', out: 'guide/data/weakmap.json', example: 'guide/data/example-report.json', fixture: 'watch/test/fixtures/clean.json', plain: 'guide/data/weakmap-plain.json' };
const at = (rel) => join(ROOT, rel);

const argv = process.argv.slice(2);
const opt = { check: false, example: false, withheld: null, out: null, plain: null };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--check') opt.check = true;
  else if (a === '--example') opt.example = true;
  // For tests: another withheld list, and another place to write the map's data (with --out, the
  // example report is not written and --check is not allowed).
  else if (a === '--withheld' && argv[i + 1]) opt.withheld = argv[++i];
  // For tests: another plain-words file (a path that does not exist means none).
  else if (a === '--plain' && argv[i + 1]) opt.plain = argv[++i];
  else if (a === '--out' && argv[i + 1]) opt.out = argv[++i];
  else {
    console.error(`unknown argument: ${a}\nusage: node tools/build-weakmap.mjs [--example | --check] [--plain <file>] [--withheld <file> --out <file>]`);
    process.exit(2);
  }
}
if (opt.out && (opt.check || opt.example)) {
  console.error('--out writes a test copy of the map data only; it cannot be used with --check or --example');
  process.exit(2);
}

const problems = [];

// ------------------------------------------------------------------ the withheld list
function readWithheld() {
  const p = opt.withheld || at(REL.withheld);
  if (!existsSync(p)) {
    problems.push(`${REL.withheld} is missing; start it as { "about": "...", "ids": [] }`);
    return new Set();
  }
  let w;
  try {
    w = JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    problems.push(`${REL.withheld} is not valid JSON: ${e.message}`);
    return new Set();
  }
  if (!w || !Array.isArray(w.ids) || w.ids.some((id) => typeof id !== 'string' || !/^WP\d+$/.test(id))) {
    problems.push(`${REL.withheld}: "ids" must be a list of weak-point ids like "WP12"`);
    return new Set();
  }
  return new Set(w.ids);
}

// ------------------------------------------------------------------ plain words
// guide/data/weakmap-plain.json, when it is there: one plain-words version of each weak point,
// { about, needsReview?, entries: { WPn: { weak, how, fix } } }, written apart from the register
// and checked on its own by tools/check-weakmap-plain.mjs. Each entry of the map gets its three
// fields as `plain`; the map shows them with the detail off and the register's text only with the
// detail on. Without the file, the map is built as before. With it, every entry of the map must
// have all three fields, as one line of plain text each (no row list, no markup, no backticks),
// and every id in it must be a weak point of the register.
const PLAIN_FIELDS = ['weak', 'how', 'fix'];
function readPlain(reg) {
  const p = opt.plain || at(REL.plain);
  if (!existsSync(p)) return null;
  let j;
  try {
    j = JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    problems.push(`${REL.plain} is not valid JSON: ${e.message}`);
    return null;
  }
  if (!j || typeof j.entries !== 'object' || j.entries === null || Array.isArray(j.entries)) {
    problems.push(`${REL.plain}: "entries" must be an object of weak-point ids, each { weak, how, fix }`);
    return null;
  }
  const known = new Set(reg.map((e) => e.id));
  const stray = Object.keys(j.entries).filter((id) => !known.has(id));
  if (stray.length) problems.push(`${REL.plain} has ${stray.length} id${stray.length === 1 ? '' : 's'} the register does not: ${stray.slice(0, 12).join(', ')}`);
  return j.entries;
}
function plainFor(plain, e, missing) {
  const p = plain[e.id];
  if (!p || typeof p !== 'object') {
    missing.push(e.id);
    return null;
  }
  const out = {};
  for (const k of PLAIN_FIELDS) {
    const s = typeof p[k] === 'string' ? p[k].replace(/\s+/g, ' ').trim() : '';
    if (!s) missing.push(`${e.id}.${k}`);
    else if (/\[\[|\{\{|\}\}|`|</.test(s)) problems.push(`${REL.plain}: ${e.id}.${k} holds markup ([[, {{, a backtick or <); plain words only`);
    out[k] = s;
  }
  return out;
}

// ------------------------------------------------------------------ text
const ID =String.raw`\b(?:RT|GW|CR|PL|LG|UP|OW|VS|WP)\d+\b`;
const LIST = String.raw`${ID}(?:\s*(?:,|;|and|to|or)\s*(?:see\s+)?${ID})*`;
const ROW_STEPS = [
  [new RegExp(String.raw`\s*\(\s*(?:see|looked in)?\s*${LIST}\s*\)`, 'g'), ''], // "(UP52, UP54)", "(see GW19)"
  [new RegExp(String.raw`\s*[,;:]\s*(?:see\s+|looked in\s+)?${LIST}(?=\s*\))`, 'g'), ''], // "(off by default, GW19)"
  [new RegExp(String.raw`\(\s*(?:see\s+)?${LIST}\s*[,;:]\s*`, 'g'), '('], // "(UP7; not the default)"
  [new RegExp(String.raw`[:,;]?\s*(?:see|looked in)\s+${LIST}`, 'g'), ''], // "see WP23"
  [new RegExp(LIST, 'g'), ''], // anything left
];
// Row ids written inside a sentence are taken out; code in backticks is left alone.
export function stripRows(text) {
  const codes = [];
  let t = String(text).replace(/`[^`]*`/g, (m) => `\u0001${codes.push(m) - 1}\u0002`);
  for (const [re, to] of ROW_STEPS) t = t.replace(re, to);
  t = t
    .replace(/\(\s*\)/g, '')
    .replace(/\(\s*[,;:]\s*/g, '(')
    .replace(/\s*[,;:]\s*\)/g, ')')
    .replace(/\s+([.,;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/([.;:,])\1+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return t.replace(/\u0001(\d+)\u0002/g, (_, i) => codes[i]);
}

// Sentences, split where a full stop, ! or ? is followed by a space and a capital, a quote, a
// bracket or code. Dots inside code ("24.04") and inside numbers ("0.1.12") never split.
export function sentencesOf(text) {
  const codes = [];
  const masked = String(text).replace(/`[^`]*`/g, (m) => `\u0001${codes.push(m) - 1}\u0002`);
  return masked
    .split(/(?<=[.!?]["”)]?)\s+(?=[A-Z"“(\u0001])/)
    .map((s) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => codes[i]).trim())
    .filter(Boolean);
}
// A sentence that reads as technical is split once more at its semicolons, so a plain clause at its
// start ("Verify the attestation before installing;") still reads at the first depth. A clause after
// a technical one stays with it in the detail: alone it would read as a fragment.
function clausesOf(s) {
  const codes = [];
  const masked = s.replace(/`[^`]*`/g, (m) => `\u0001${codes.push(m) - 1}\u0002`);
  let tech = false;
  return masked
    .split(/(?<=;)\s+/)
    .map((c) => c.replace(/\u0001(\d+)\u0002/g, (_, i) => codes[i]))
    .map((c) => {
      tech = tech || looksTechnical(c);
      return [c, tech ? 1 : 0];
    });
}
const toSentences = (text) => sentencesOf(stripRows(text)).flatMap((s) => (looksTechnical(s) ? clausesOf(s) : [[s, 0]]));
const firstPlain = (list) => (list.find(([, t]) => !t) || [null])[0];

// ------------------------------------------------------------------ the relevance tags
const DRIVERS = {
  docker: /\bDocker\b(?! Desktop)|\bCompose\b/,
  podman: /\bPodman\b/,
  microvm: /\bmicro ?VM\b|\bVM driver\b|\blibkrun\b|\bvirtiofs\b|\bQEMU\b/i,
  kubernetes: /\bKubernetes\b|\bHelm\b|\bPods?\b|\bCNI\b|Agent Sandbox controller|\bhostUsers\b|allowed_pod_labels/,
};
const SIGN_IN = /\bOIDC\b|single sign-on|Machine sign-in|Reverse-proxy sign-in/i;
const SHARED = /several people|\binsider\b/i;

function onlyFor(e) {
  const s = `${e.component} ${e.limit || ''}`;
  const where = Object.keys(DRIVERS).filter((k) => DRIVERS[k].test(s));
  let alts = [{}];
  if (where.length) alts = [{ where }];
  const who = SHARED.test(s) ? [{ who: ['team'] }] : SIGN_IN.test(s) ? [{ who: ['team'] }, { where: ['kubernetes'] }] : null;
  if (who) {
    // both ties must hold: every pair of alternatives, merged; a "where" on both sides is intersected
    const out = [];
    for (const a of alts) {
      for (const b of who) {
        const m = { ...a };
        let ok = true;
        for (const [k, v] of Object.entries(b)) {
          m[k] = m[k] ? m[k].filter((x) => v.includes(x)) : v;
          if (!m[k].length) ok = false;
        }
        if (ok) out.push(m);
      }
    }
    alts = out;
  }
  return alts.length === 1 && !Object.keys(alts[0]).length ? null : alts;
}

const PERSON_WAYS = new Set(['tricked user', 'compromised user', 'insider', 'supplier']);
const whoOf = (e) => (/several people|\binsider\b/i.test(e.component) ? 'team' : /approv(er|al)|reviewer|nobody/i.test(e.component) ? 'either' : 'you');

function build(withheld) {
  const reg = JSON.parse(readFileSync(at(REL.register), 'utf8'));
  const plain = readPlain(reg);
  const missing = [];
  const entries = [];
  for (const e of reg) {
    if (withheld.has(e.id) || e.status === 'withdrawn') continue;
    for (const k of ['weak', 'how', 'stops', 'fix']) if (/\[\[|\{\{|\}\}/.test(e[k])) problems.push(`${e.id}: "${k}" holds [[ or {{, which the page would read as markup`);
    const weak = toSentences(e.weak);
    const how = toSentences(e.how);
    let title = firstPlain(weak);
    let titleFrom = title ? 'weak' : null;
    if (!title) {
      title = firstPlain(how);
      titleFrom = title ? 'how' : null;
    }
    const out = {
      id: e.id,
      stage: e.stage,
      kind: e.kind,
      component: e.component,
      title,
      titleFrom,
      weak,
      how,
      stops: toSentences(e.stops),
      check: toSentences(e.check.how),
      fix: toSentences(e.fix),
      usedBy: e.usedBy,
      stopped: e.stoppedBy !== null,
      canRun: e.check.canRun,
      inspector: Boolean(e.inspector && e.inspector.check),
      status: e.status,
      rows: e.rows,
      asi: e.asi,
      people: e.kind === 'person' || e.usedBy.some((u) => PERSON_WAYS.has(u)),
    };
    if (e.kind === 'person') out.who = whoOf(e);
    const only = onlyFor(e);
    if (only) out.only = only;
    if (plain) {
      const p = plainFor(plain, e, missing);
      if (p) out.plain = p;
    }
    entries.push(out);
  }
  if (missing.length) problems.push(`${REL.plain} has no plain words for ${missing.length} of the map's entries or fields: ${missing.slice(0, 12).join(', ')}${missing.length > 12 ? ', ...' : ''}`);
  const stages = [];
  for (const e of reg) if (!stages.some((s) => s.n === e.stage)) stages.push({ n: e.stage, name: e.stageName });
  stages.sort((a, b) => a.n - b.n);
  for (let s = 1; s <= 9; s++) if (!entries.some((e) => e.stage === s)) problems.push(`stage ${s} has no entry left`);
  return { stages, entries, plain: Boolean(plain) };
}

function serialise({ stages, entries, plain }) {
  const head = {
    about: 'The data of the guide\'s weak-point map, built from register/weak-points.json by tools/build-weakmap.mjs. Do not edit by hand; edit the register (tasks/audit_v12/WP.md) and rebuild.',
    source: REL.register,
    ...(plain ? { plain: `Each entry's "plain" is its weak point, how it is used and the fix in plain words, from ${REL.plain}: the map shows them with the detail off, and the register's own text only with the detail on.` } : {}),
    relevance: 'An entry with "only" applies to the reader when any one of its alternatives is met by every question it names; an entry without "only" applies to every reader. See RELEVANCE in tools/build-weakmap.mjs.',
    stages,
    count: entries.length,
  };
  const top = JSON.stringify(head, null, 1).replace(/\n}$/, '');
  return `${top},\n "entries": [\n${entries.map((e) => JSON.stringify(e)).join(',\n')}\n ]\n}\n`;
}

// ------------------------------------------------------------------ the example report
// The planted machine of watch/test/fixtures/clean.json, with a few made-up weaknesses planted the
// way tools/check-inspector.mjs plants them. Only settings are planted, never older versions: the
// example must not look like any real machine's list of missing fixes.
const EXAMPLE_PLANTS = ['WP149', 'WP160', 'WP211', 'WP282', 'WP303', 'WP313', 'WP122'];

// The machine is invented. watch/test/fixtures/ is planted, with realistic values (a distribution,
// WSL and kernel versions, the container engine's versions, a user name and home folder) that look
// like a real machine's. So that the example cannot be read as anyone's machine, each one is
// swapped for a plainly invented value before the Inspector reads the planted machine, in
// the command output, the files and the feed answers alike, feed addresses included. A version is
// swapped together with every other version of the same part that the feeds name, keeping their
// order and their gaps, so the Inspector reaches the same answers about the invented machine
// (Docker 29.x becomes 9.x, containerd 2.x becomes 5.x, runc 1.x becomes 4.x, the WSL kernel's
// 6.18 line becomes 6.0). OpenShell's own version is the guide's subject, not the machine's, and
// is kept. checkExample() fails if a value that identifies the fixture machine (machineValues())
// is still in the example.
const INVENTED = [
  // the distribution
  ['Ubuntu-Dev', 'ExampleLinux-1.0'],
  ['Ubuntu 24.04.9 LTS', 'ExampleLinux 1.0.3'],
  ['VERSION_ID="24.04"', 'VERSION_ID="1.0"'],
  // WSL, and its kernel line (the installed tag, an older tag, the upstream long-term release)
  ['3.2.7.0', '9.1.2.0'],
  ['3.2.7', '9.1.2'],
  ['6.18.64.2-microsoft-standard-WSL2', '6.0.10.1-example-microsoft-standard-WSL2'],
  ['6.18.64.2', '6.0.10.1'],
  ['6.18.52.3', '6.0.4.1'],
  ['6.18.67', '6.0.13'],
  // Docker Engine, its branches, releases and advisory ranges
  ['docker-29.x', 'docker-9.x'],
  ['docker-28.x', 'docker-8.x'],
  ['29.10.2', '9.10.2'],
  ['29.8.2', '9.8.2'],
  ['29.7.4', '9.7.4'],
  // containerd
  ['2.4.3', '5.4.3'],
  ['2.4.1', '5.4.1'],
  ['2.3.8', '5.3.8'],
  ['2.3.6', '5.3.6'],
  ['2.3.2', '5.3.2'],
  ['2.3.0', '5.3.0'],
  ['2.0.13', '5.0.13'],
  ['2.0.0', '5.0.0'],
  // runc
  ['1.6.0', '4.6.0'],
  ['1.5.3', '4.5.3'],
  ['1.5.2', '4.5.2'],
  ['1.5.0', '4.5.0'],
  // the user and the home folder
  ['/home/user', '/home/exampleuser'],
  ['1000(user)', '1000(exampleuser)'],
  ['user user', 'exampleuser exampleuser'],
];
const EXAMPLE_USER = 'exampleuser';
// One pass, longest value first, so a swapped value is never swapped again. A value is not swapped
// inside a longer number or name ("2.3.0" is not touched inside "12.3.0" or "2.3.01").
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SWAP = new Map(INVENTED);
const SWAP_RE = new RegExp(`(?<![0-9.])(?:${[...SWAP.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|')})(?![0-9A-Za-z_]|\\.[0-9])`, 'g');
export const invent = (text, used = new Set()) => String(text).replace(SWAP_RE, (m) => (used.add(m), SWAP.get(m)));

// The values in watch/test/fixtures/clean.json that identify the machine it was made from, read
// from the fixture itself (so a changed fixture is checked as it is): [what, value].
export function machineValues(clean) {
  const c = clean.commands || {};
  const t = (v) => (typeof v === 'string' ? v : v && v.json !== undefined ? JSON.stringify(v.json) : (v && v.stdout) || '');
  const out = [];
  const add = (what, v) => { if (v && String(v).trim()) out.push([what, String(v).trim()]); };
  add('distribution name', (/^\*\s+(\S+)/m.exec(t(c['wsl-list'])) || [])[1]);
  const os = t(c['os-release']);
  add('distribution', (/^PRETTY_NAME="?([^"\n]+)"?/m.exec(os) || [])[1]);
  add('distribution version', (/^PRETTY_NAME="?[^"\n]*?(\d+\.\d+(?:\.\d+)?)/m.exec(os) || [])[1]);
  add('WSL version', (/WSL[^:\n]*version[^:\n]*:\s*(\S+)/i.exec(t(c['wsl-version'])) || [])[1]);
  add('kernel version', (/Kernel[^:\n]*:\s*(\d+(?:\.\d+)+)/i.exec(t(c['wsl-version'])) || [])[1]);
  add('kernel release', t(c.uname));
  add('kernel version', (/^(\d+(?:\.\d+)+)/.exec(t(c.uname).trim()) || [])[1]);
  const eng = c['engine-version'] && c['engine-version'].json;
  if (eng) {
    add('Docker Engine version', eng.Version);
    for (const p of eng.Components || []) if (p.Name !== 'Engine') add(`${p.Name} version`, String(p.Version || '').replace(/^v/, ''));
  }
  add('home folder', t(c.home));
  return [...new Map(out.map(([w, v]) => [v, [w, v]])).values()];
}

const EXAMPLE_MANIFEST = {
  about: 'example: an invented machine, made from the planted machine of watch/test/fixtures/clean.json',
  components: [
    { part: 'windows-wsl', kind: 'os', version: '9.1.2.0' }, { part: 'examplelinux', kind: 'os', version: '1.0.3' },
    { part: 'wsl-kernel', kind: 'host', version: '6.0.10.1' }, { part: 'openshell', kind: 'host', version: '0.1.12' },
    { part: 'docker-engine', kind: 'host', version: '9.10.2' }, { part: 'containerd', kind: 'host', version: '5.4.3' },
    { part: 'runc', kind: 'host', version: '4.6.0' },
    { part: 'agent-image', kind: 'agent', version: null, room: 'dev' }, { part: 'agent-policy', kind: 'agent', version: null, room: 'dev' },
  ],
};

async function buildExample(withheld) {
  // The published example is made from the published checks only (see watch/lib/local.mjs): a path
  // that does not exist keeps any local add-on out, so every copy of the repository builds the same.
  process.env.INSPECTOR_LOCAL_CHECKS = 'local/no-add-on-for-the-published-example.mjs';
  const { main } = await import('../watch/inspect.mjs');
  const { loadAllowList } = await import('../watch/lib/runner.mjs');
  const CLEAN = JSON.parse(readFileSync(at(REL.fixture), 'utf8'));
  const CONTROLS = JSON.parse(readFileSync(at('watch/test/fixtures/controls.json'), 'utf8')).controls;
  const ALLOW = loadAllowList(at('watch/commands.json'));
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // One plant made of the first "weak" case of each chosen control.
  const plant = { replace: [], append: [], commands: {}, files: {}, feeds: {}, ctx: {} };
  for (const id of EXAMPLE_PLANTS) {
    const c = CONTROLS.find((x) => [].concat(x.ids || x.id).includes(id));
    const w = c && c.cases.find((k) => k.expect === 'weak');
    if (!w) throw new Error(`no planted weakness for ${id} in controls.json`);
    const p = w.plant || {};
    plant.replace.push(...(p.replace || []));
    plant.append.push(...(p.append || []));
    Object.assign(plant.commands, p.commands || {});
    Object.assign(plant.files, p.files || {});
    Object.assign(plant.feeds, p.feeds || {});
    if (p.ctx) plant.ctx = { ...plant.ctx, inspector: { ...(plant.ctx.inspector || {}), ...(p.ctx.inspector || {}) } };
  }

  // The fake machine, as tools/check-inspector.mjs builds it (materialise, fakeExec, fakeFetch).
  const normCommand = (v) => (typeof v === 'string' ? { code: 0, stdout: v, stderr: '' } : v.json !== undefined ? { code: 0, stdout: JSON.stringify(v.json), stderr: '' } : v.timeout ? { timeout: true } : { code: v.code ?? 0, stdout: v.stdout ?? '', stderr: v.stderr ?? '' });
  const isHttpError = (v) => v && typeof v === 'object' && !Array.isArray(v) && typeof v.status === 'number' && Object.keys(v).every((k) => ['status', 'text'].includes(k));
  const normFeed = (v) => (isHttpError(v) ? { status: v.status, text: v.text || '' } : { status: 200, text: typeof v === 'string' ? v : JSON.stringify(v) });
  const m = { commands: {}, files: clone(CLEAN.files), feeds: {}, osv: clone(CLEAN.osv || {}) };
  for (const [k, v] of Object.entries(CLEAN.commands)) m.commands[k] = normCommand(v);
  for (const [k, v] of Object.entries(CLEAN.feeds)) m.feeds[k] = normFeed(v);
  for (const [k, v] of Object.entries(plant.commands)) m.commands[k] = normCommand(v);
  for (const [k, v] of Object.entries(plant.feeds)) m.feeds[k] = normFeed(v);
  for (const [k, v] of Object.entries(plant.files)) m.files[k] = v;
  const slot = (key) => (key in m.files ? ['files', key] : key in m.commands ? ['commands', key] : key in m.feeds ? ['feeds', key] : null);
  const textOf = ([kind, key]) => (kind === 'files' ? m.files[key] : m[kind][key].stdout ?? m[kind][key].text);
  const setText = ([kind, key], t) => {
    if (kind === 'files') m.files[key] = t;
    else if (kind === 'commands') m.commands[key].stdout = t;
    else m.feeds[key].text = t;
  };
  for (const [key, from, to] of plant.replace) {
    const s = slot(key);
    if (!s || !textOf(s).includes(from)) throw new Error(`example plant: "${from}" is not in ${key}`);
    setText(s, textOf(s).split(from).join(to));
  }
  for (const [key, add] of plant.append) {
    const s = slot(key);
    if (!s) throw new Error(`example plant: nothing to append to in ${key}`);
    setText(s, textOf(s) + add);
  }
  // The planted machine becomes the invented one (INVENTED): every text and every feed address.
  const used = new Set();
  const sw = (s) => (typeof s === 'string' ? invent(s, used) : s);
  for (const v of Object.values(m.commands)) for (const k of ['stdout', 'stderr']) if (typeof v[k] === 'string') v[k] = sw(v[k]);
  for (const k of Object.keys(m.files)) m.files[k] = sw(m.files[k]);
  m.feeds = Object.fromEntries(Object.entries(m.feeds).map(([url, v]) => [sw(url), { ...v, text: sw(v.text) }]));
  m.osv = JSON.parse(sw(JSON.stringify(m.osv)));
  const unused = INVENTED.map(([from]) => from).filter((from) => !used.has(from));
  if (unused.length) problems.push(`the planted machine no longer holds these values that INVENTED swaps: ${unused.join(', ')}; update INVENTED in tools/build-weakmap.mjs`);
  const TEMPLATES = Object.entries(ALLOW.commands).map(([id, c]) => ({ id, where: c.where, res: c.argv.map((a) => new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{([a-z]+)\\\}/g, '(?<$1>.+)')}$`)) }));
  const idOf = (args) => {
    const wsl = args[0] === 'wsl.exe' && args[1] === '-d' && args[3] === '--exec';
    const rest = wsl ? args.slice(4) : args;
    for (const tpl of TEMPLATES) {
      if ((tpl.where === 'wsl') !== wsl || tpl.res.length !== rest.length) continue;
      const groups = {};
      if (tpl.res.every((re, i) => { const mm = re.exec(rest[i]); if (mm) Object.assign(groups, mm.groups); return mm; })) return groups.sandbox ? `${tpl.id}:${groups.sandbox}` : tpl.id;
    }
    return null;
  };
  const FILE_OF = { 'gateway-toml-keys': 'gateway-toml', 'gateway-toml-values': 'gateway-toml', 'gateway-env-keys': 'gateway-env', 'gateway-env-values': 'gateway-env', 'gateway-metadata': 'gateway-metadata' };
  const grep = (args, txt, path) => {
    const flags = new Set();
    let i = 1;
    for (; i < args.length && /^-/.test(args[i]); i++) flags.add(args[i]);
    const re = new RegExp(args[i].replace(/\[\[:space:\]\]/g, '\\s'));
    if (txt === null || txt === undefined) return { code: 2, stdout: '', stderr: `grep: ${path}: No such file or directory` };
    const out = [];
    for (const line of txt.split(/\n/)) {
      const mm = re.exec(line);
      if (mm) out.push(flags.has('-o') ? mm[0] : line);
    }
    return { code: out.length ? 0 : 1, stdout: out.length ? `${out.join('\n')}\n` : '', stderr: '' };
  };
  const exec = async (args) => {
    const key = idOf(args);
    if (key && FILE_OF[key]) return grep(args.slice(4), m.files[FILE_OF[key]], args[args.length - 1]);
    const v = key && m.commands[key];
    if (!v) return { code: 127, stdout: '', stderr: `the fixture has no output for ${key || args.join(' ')}` };
    if (v.timeout) return { code: -1, stdout: '', stderr: '', timedOut: true };
    return { code: v.code, stdout: v.stdout, stderr: v.stderr };
  };
  const fetchImpl = async (url, { method, body }) => {
    let status = 404;
    let txt = 'not in the fixture';
    if (method === 'POST') {
      const qs = JSON.parse(body).queries;
      status = 200;
      txt = JSON.stringify({ results: qs.map((q) => m.osv[`${q.package.name}@${q.version}`]?.results?.[0] || {}) });
    } else if (m.feeds[url]) ({ status, text: txt } = m.feeds[url]);
    return { ok: status >= 200 && status < 300, status, text: async () => txt };
  };

  const dir = mkdtempSync(join(tmpdir(), 'weakmap-example-'));
  try {
    // the register without what is withheld, so no finding names a withheld id
    const reg = JSON.parse(readFileSync(at(REL.register), 'utf8')).filter((e) => !withheld.has(e.id));
    writeFileSync(join(dir, 'register.json'), JSON.stringify(reg));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(EXAMPLE_MANIFEST));
    const errs = [];
    const origErr = console.error;
    console.error = (...a) => errs.push(a.join(' '));
    let code;
    try {
      code = await main(['--out', join(dir, 'reports'), '--fingerprints', join(dir, 'fingerprints.txt')], {
        exec,
        fetch: fetchImpl,
        cacheDir: join(dir, 'cache'),
        winUser: EXAMPLE_USER,
        wait: async () => {},
        repoWsl: '/mnt/c/example/watch',
        now: () => new Date('2026-12-14T09:00:00Z'),
        log: () => {},
        reportDirLabel: 'D:/example/reports',
        registerPath: join(dir, 'register.json'),
        manifestPath: join(dir, 'manifest.json'),
      });
    } finally {
      console.error = origErr;
    }
    if (code !== 0) throw new Error(`the Inspector did not write the example (exit ${code}): ${errs.join(' | ')}`);
    const file = readdirSync(join(dir, 'reports')).find((f) => f.endsWith('.json'));
    const j = JSON.parse(readFileSync(join(dir, 'reports', file), 'utf8'));
    // A fixed, made-up time with no time zone of any real place, and a note that says what this is.
    j.when = '2026-12-14T09:00:00+00:00';
    j.example = 'Made up. Written by tools/build-weakmap.mjs --example from the planted machine in watch/test/fixtures/clean.json, with its distribution, versions, user name and home folder swapped for invented ones, and these weaknesses planted on purpose: ' + EXAMPLE_PLANTS.join(', ') + '. It describes no real machine.';
    const missed = EXAMPLE_PLANTS.filter((id) => !j.findings.some((f) => f.id === id && f.answer === 'weak'));
    if (missed.length) problems.push(`the example plants did not come out weak: ${missed.join(', ')}`);
    return JSON.stringify(j, null, 1) + '\n';
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function checkExample(text, withheld) {
  const out = [];
  const r = checkReport(text);
  if (!r.ok) out.push(`${REL.example} is refused by the page's own check: ${r.why}`);
  const hits = scanText(text);
  if (hits.length) out.push(`${REL.example} trips the secret scan: ${hits.slice(0, 3).join(' | ')}`);
  for (const id of withheld) if (new RegExp(`"${id}"`).test(text)) out.push(`${REL.example} names the withheld id ${id}`);
  if (!/"example":\s*"Made up\./.test(text)) out.push(`${REL.example} does not say it is made up`);
  // No value that identifies the machine the fixtures were made from. The register's own words are
  // left out of the search: the guide publishes them anyway, and they name versions of their own.
  let j = null;
  try { j = JSON.parse(text); } catch {}
  if (j) {
    const reg = JSON.parse(readFileSync(at(REL.register), 'utf8'));
    const regText = new Set(reg.flatMap((e) => [e.component, e.weak, e.how, e.stops, e.fix, e.stageName, e.check && e.check.how]).filter((s) => typeof s === 'string'));
    const own = [];
    const walk = (v) => {
      if (typeof v === 'string') { if (!regText.has(v)) own.push(v); }
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { own.push(k); walk(x); }
    };
    walk(j);
    const hay = own.join('\n');
    for (const [what, v] of machineValues(JSON.parse(readFileSync(at(REL.fixture), 'utf8')))) {
      if (new RegExp(`(?<![0-9.])${escRe(v)}(?![0-9A-Za-z_]|\\.[0-9])`).test(hay)) out.push(`${REL.example} names the fixture machine's ${what}, "${v}"`);
    }
  }
  return { problems: out, report: r.ok ? r.report : null };
}

// ------------------------------------------------------------------ run
const withheld = readWithheld();
const data = build(withheld);
const fresh = serialise(data);
const summary = (verb) => {
  const n = data.entries.length;
  const c = (f) => data.entries.filter(f).length;
  return `${verb} ${REL.out}: ${n} entries in ${data.stages.length} stages; ${c((e) => e.people)} with a person as the weak point or a way in; ${c((e) => e.inspector)} the Inspector checks; ${c((e) => e.only)} tied to an answer; ${c((e) => !e.title)} with no plain title; ${data.plain ? `${c((e) => e.plain)} with plain words from ${REL.plain}` : `no plain-words file (${REL.plain})`}. ${Buffer.byteLength(fresh)} bytes.`;
};

if (opt.check) {
  const bad = [...problems];
  const outPath = at(REL.out);
  if (!existsSync(outPath)) bad.push(`${REL.out} is missing. Build it with: node tools/build-weakmap.mjs`);
  else if (readFileSync(outPath, 'utf8').replace(/\r\n/g, '\n') !== fresh) {
    let old = null;
    try {
      old = JSON.parse(readFileSync(outPath, 'utf8'));
    } catch {}
    const was = new Map(((old && old.entries) || []).map((e) => [e.id, JSON.stringify(e)]));
    const diff = data.entries.filter((e) => was.get(e.id) !== JSON.stringify(e)).map((e) => e.id);
    const gone = [...was.keys()].filter((id) => !data.entries.some((e) => e.id === id));
    bad.push(`${REL.out} is out of date (${diff.length} entries differ or are new${diff.length ? `: ${diff.slice(0, 12).join(', ')}` : ''}${gone.length ? `; ${gone.length} should not be there: ${gone.slice(0, 12).join(', ')}` : ''}). Rebuild with: node tools/build-weakmap.mjs`);
  }
  const exPath = at(REL.example);
  let ex = null;
  if (!existsSync(exPath)) bad.push(`${REL.example} is missing. Build it with: node tools/build-weakmap.mjs --example`);
  else {
    const c = checkExample(readFileSync(exPath, 'utf8'), withheld);
    bad.push(...c.problems);
    ex = c.report;
  }
  if (bad.length) {
    console.log(`${bad.length} problem${bad.length === 1 ? '' : 's'}:`);
    for (const p of bad) console.log(`  ${p}`);
    process.exit(1);
  }
  console.log(summary('up to date:'));
  if (ex) console.log(`up to date: ${REL.example}: accepted by the page's check; ${ex.findings.length} findings (${ex.counts.weak} weak, ${ex.counts.unknown} unknown, ${ex.counts['cannot-be-checked']} cannot be checked, ${ex.counts.sound} sound); no withheld id; no secret.`);
  process.exit(0);
}

if (problems.length) {
  console.log(`Not written: ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const p of problems) console.log(`  ${p}`);
  process.exit(1);
}
if (opt.out) {
  writeFileSync(opt.out, fresh);
  console.log(summary('wrote a test copy of'));
  process.exit(0);
}
writeFileSync(at(REL.out), fresh);
console.log(summary('wrote'));
if (opt.example) {
  const text = await buildExample(withheld);
  const c = checkExample(text, withheld);
  if (problems.length || c.problems.length) {
    console.log('Example not written:');
    for (const p of [...problems, ...c.problems]) console.log(`  ${p}`);
    process.exit(1);
  }
  writeFileSync(at(REL.example), text);
  console.log(`wrote ${REL.example}: ${c.report.findings.length} findings (${c.report.counts.weak} weak, ${c.report.counts.unknown} unknown, ${c.report.counts['cannot-be-checked']} cannot be checked, ${c.report.counts.sound} sound), ${Buffer.byteLength(text)} bytes.`);
}
