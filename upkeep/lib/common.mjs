// Shared by the outside scripts (second opinion, approve, apply, go back). Nothing here runs a
// program or sends a request. The self-check inside the room does NOT import this file: it is
// copied into the room on its own, and is written separately on purpose, so that the Inspector's
// second opinion is not the same code checking itself.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText } from '../../watch/lib/secrets.mjs';

export const UPKEEP = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = join(UPKEEP, '..');

// ---- the parts Upkeep knows, and the one pattern each version must match -------------------------
// Host parts: Level 1, the owner runs every step (design note, answer 1). Agent parts: applied by
// script, beside the running room, switched in only after the Inspector passes the new one.

const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
export const PARTS = {
  openshell: { kind: 'host', version: SEMVER, feed: 'openshell' },
  'docker-engine': { kind: 'host', version: SEMVER, feed: 'docker' },
  containerd: { kind: 'host', version: SEMVER, feed: 'containerd' },
  runc: { kind: 'host', version: SEMVER, feed: 'runc' },
  'wsl-kernel': { kind: 'host', version: /^\d{1,4}\.\d{1,4}\.\d{1,4}\.\d{1,4}$/, feed: 'kernel' },
  'agent-image': { kind: 'agent', version: /^sha256:[0-9a-f]{64}$/ },
  'agent-policy': { kind: 'agent', version: /^sha256:[0-9a-f]{64}$/ },
};
export const ADVISORY_ID = /^(?:GHSA(?:-[23456789cfghjmpqrvwx]{4}){3}|CVE-\d{4}-\d{4,7})$/;
const PROPOSAL_KEYS = ['part', 'from', 'to', 'advisories'];
const MAX_PROPOSAL_BYTES = 16 * 1024;
const MAX_PROPOSALS = 10;
const MAX_ADVISORIES = 50;

// The proposal is untrusted data written by the agent. It is checked against one fixed shape and
// nothing in it is ever run, followed, or echoed back: error messages name the field, never the
// value, so a planted secret or command cannot travel into a log through an error.
export function checkProposal(p, at = 'proposal') {
  const errors = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return [`${at} is not an object`];
  const extra = Object.keys(p).filter(k => !PROPOSAL_KEYS.includes(k));
  if (extra.length) errors.push(`${at} has ${extra.length} field(s) that are not allowed (only part, from, to, advisories)`);
  for (const k of PROPOSAL_KEYS) if (!(k in p)) errors.push(`${at} is missing "${k}"`);
  const spec = typeof p.part === 'string' ? PARTS[p.part] : undefined;
  if (!spec) errors.push(`${at}.part is not one of: ${Object.keys(PARTS).join(', ')}`);
  for (const k of ['from', 'to']) {
    if (typeof p[k] !== 'string') errors.push(`${at}.${k} is not a string`);
    else if (spec && !spec.version.test(p[k])) errors.push(`${at}.${k} does not match the version pattern for ${p.part}`);
  }
  if (!Array.isArray(p.advisories)) errors.push(`${at}.advisories is not a list`);
  else {
    if (p.advisories.length > MAX_ADVISORIES) errors.push(`${at}.advisories has more than ${MAX_ADVISORIES} entries`);
    p.advisories.forEach((a, i) => { if (typeof a !== 'string' || !ADVISORY_ID.test(a)) errors.push(`${at}.advisories[${i}] is not a GHSA or CVE id`); });
    if (new Set(p.advisories).size !== p.advisories.length) errors.push(`${at}.advisories repeats an id`);
  }
  if (!errors.length && p.from === p.to) errors.push(`${at}.to is the same as from`);
  return errors;
}

// The file the agent writes: a JSON list of proposals. One bad entry rejects the whole file: a
// malformed proposal is a sign that something in the room is not behaving, so nothing in that
// file is acted on.
export function parseProposals(text) {
  if (typeof text !== 'string') return { ok: false, errors: ['the proposal file is not text'] };
  if (Buffer.byteLength(text) > MAX_PROPOSAL_BYTES) return { ok: false, errors: [`the proposal file is larger than ${MAX_PROPOSAL_BYTES} bytes`] };
  let j;
  try { j = JSON.parse(text); } catch { return { ok: false, errors: ['the proposal file is not valid JSON'] }; }
  // JSON.parse keeps the last of two equal keys; a repeated key could hide a value, so refuse it.
  for (const k of PROPOSAL_KEYS) {
    const n = (text.match(new RegExp(`"${k}"\\s*:`, 'g')) || []).length;
    const entries = Array.isArray(j) ? j.length : 1;
    if (n > entries) return { ok: false, errors: [`the key "${k}" appears more often than there are proposals (a repeated key)`] };
  }
  if (!Array.isArray(j)) return { ok: false, errors: ['the proposal file must be a JSON list of proposals'] };
  if (!j.length) return { ok: false, errors: ['the proposal file holds no proposal'] };
  if (j.length > MAX_PROPOSALS) return { ok: false, errors: [`the proposal file holds more than ${MAX_PROPOSALS} proposals`] };
  const errors = j.flatMap((p, i) => checkProposal(p, `proposal ${i + 1}`));
  if (new Set(j.map(p => p && p.part)).size !== j.length) errors.push('two proposals name the same part');
  if (errors.length) return { ok: false, errors };
  return { ok: true, proposals: j.map(p => ({ part: p.part, from: p.from, to: p.to, advisories: [...p.advisories] })) };
}

// ---- fingerprints -------------------------------------------------------------------------------

export const sha256 = data => createHash('sha256').update(data).digest('hex');

// Keys sorted at every level, so the same content always gives the same text.
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

// What is approved, exactly: the proposal, the second opinion (without the time it was written)
// and the fixed steps for that part. Change any of the three and the fingerprint changes.
export function fingerprint(proposal, secondOpinion, steps) {
  const { when, ...so } = secondOpinion || {};
  return sha256(canonical({ proposal, secondOpinion: so, steps }));
}

// ---- the manifest: one line per component, so git history is the change record -------------------

export const MANIFEST = join(UPKEEP, 'manifest.json');
const LINE_KEYS = ['part', 'name', 'kind', 'version', 'digest', 'channel', 'source', 'seen', 'evidence', 'note', 'room'];

// The parts list describes one machine, so upkeep/manifest.json is git-ignored and stays on it. A
// fresh copy of the repository has only upkeep/manifest.example.json, whose values are invented.
export function readManifest(file = MANIFEST) {
  if (!existsSync(file)) {
    throw new Error(`there is no parts list at ${file.replace(/\\/g, '/').split('/').slice(-2).join('/')}. Copy upkeep/manifest.example.json to upkeep/manifest.json, then replace every invented version in it with the version installed on this machine. The copy is git-ignored, so it stays on this machine.`);
  }
  const m = JSON.parse(readFileSync(file, 'utf8'));
  const errors = checkManifest(m);
  if (errors.length) throw new Error(`the manifest is not valid: ${errors.join('; ')}`);
  return m;
}

// Mirrors upkeep/manifest.schema.json (Node has no schema validator built in; the test checks the
// two agree on the planted cases).
export function checkManifest(m) {
  const errors = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['not an object'];
  const extraTop = Object.keys(m).filter(k => !['$schema', 'about', 'components'].includes(k));
  if (extraTop.length) errors.push(`unknown top-level field(s): ${extraTop.join(', ')}`);
  if (!Array.isArray(m.components) || !m.components.length) return [...errors, 'components must be a non-empty list'];
  const seen = new Set();
  m.components.forEach((c, i) => {
    const at = `components[${i}]`;
    if (!c || typeof c !== 'object') { errors.push(`${at} is not an object`); return; }
    const extra = Object.keys(c).filter(k => !LINE_KEYS.includes(k));
    if (extra.length) errors.push(`${at} has unknown field(s): ${extra.join(', ')}`);
    for (const k of ['part', 'name', 'kind', 'seen', 'evidence']) if (typeof c[k] !== 'string' || !c[k]) errors.push(`${at}.${k} is required`);
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(c.part || '')) errors.push(`${at}.part is not a short lower-case name`);
    if (seen.has(c.part)) errors.push(`${at}.part "${c.part}" is listed twice`);
    seen.add(c.part);
    if (!['host', 'agent', 'os', 'tool'].includes(c.kind)) errors.push(`${at}.kind must be host, agent, os or tool`);
    if (c.version !== null && (typeof c.version !== 'string' || !/^[A-Za-z0-9.:+~-]{1,80}$/.test(c.version))) errors.push(`${at}.version must be a short version string or null`);
    if (PARTS[c.part] && c.version !== null && !PARTS[c.part].version.test(c.version)) errors.push(`${at}.version does not match the pattern for ${c.part}`);
    if (c.digest !== null && (typeof c.digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(c.digest))) errors.push(`${at}.digest must be sha256:<64 hex> or null`);
    if (c.version === null && !c.note) errors.push(`${at} has no version and no note saying why`);
    if (c.digest === null && !c.note) errors.push(`${at} has no digest and no note saying why`);
    if (c.source !== undefined && (typeof c.source !== 'string' || !/^[a-z0-9.-]+(\/[A-Za-z0-9._-]+){1,3}$/.test(c.source))) errors.push(`${at}.source must look like host/owner/name`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.seen || '')) errors.push(`${at}.seen must be a date`);
    if (c.room !== undefined && c.room !== null && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(c.room)) errors.push(`${at}.room is not a sandbox name`);
  });
  return errors;
}

// One component per line, keys in a fixed order: a change shows in git as one changed line.
export function manifestText(m) {
  const line = c => JSON.stringify(Object.fromEntries(LINE_KEYS.filter(k => k in c).map(k => [k, c[k]])));
  const head = [`  "$schema": ${JSON.stringify(m.$schema || './manifest.schema.json')},`, `  "about": ${JSON.stringify(m.about)},`];
  return `{\n${head.join('\n')}\n  "components": [\n${m.components.map(c => `    ${line(c)}`).join(',\n')}\n  ]\n}\n`;
}

export const lineOf = (m, part) => m.components.find(c => c.part === part) || null;

// ---- the fixed steps, kept outside the room ------------------------------------------------------

export function readSteps(part, dir = join(UPKEEP, 'steps')) {
  if (!PARTS[part]) throw new Error('not a part Upkeep knows');
  const s = JSON.parse(readFileSync(join(dir, `${part}.json`), 'utf8'));
  const errors = checkSteps(s, part);
  // Host parts share one snapshot and one way back (a whole-distribution export and import).
  if (PARTS[part].kind === 'host') {
    s.snapshot = JSON.parse(readFileSync(join(dir, 'snapshot.json'), 'utf8'));
    for (const k of ['take', 'restore']) errors.push(...checkSteps({ ...s, steps: s.snapshot[k] }, part).filter(e => /step|word/.test(e)).map(e => `snapshot.${k}: ${e}`));
  }
  if (errors.length) throw new Error(`steps/${part}.json is not valid: ${errors.join('; ')}`);
  return s;
}

export function checkSteps(s, part) {
  const errors = [];
  if (s.part !== part) errors.push('part does not match the file name');
  if (!['owner', 'script'].includes(s.whoRuns)) errors.push('whoRuns must be owner or script');
  if (PARTS[part]?.kind === 'host' && s.whoRuns !== 'owner') errors.push('a host part is always run by the owner (Level 1)');
  if (!Array.isArray(s.steps) || !s.steps.length) errors.push('steps must be a non-empty list');
  for (const st of [...(s.steps || []), ...(s.afterPass || []), ...(s.afterFail || []), ...(s.goBack || [])]) {
    if (!/^[a-z0-9-]{1,40}$/.test(st.id || '')) errors.push('a step has no short id');
    if (!Array.isArray(st.argv) || !st.argv.length || st.argv.some(w => typeof w !== 'string')) errors.push(`step ${st.id}: argv must be a list of words`);
    for (const w of st.argv || []) if (!st.explain || !(w in st.explain)) errors.push(`step ${st.id}: the word "${w}" is not explained`);
    if (!st.why) errors.push(`step ${st.id}: no plain-words reason`);
  }
  for (const k of ['stops', 'wayBack', 'source', 'channel']) if (!s[k]) errors.push(`${k} is missing`);
  if (s.wayBack && !Array.isArray(s.wayBack.rows)) errors.push('wayBack.rows must list the rows it rests on');
  return errors;
}

// Fill {placeholders} in a step's words. Every value must match its strict pattern.
export const PLACEHOLDERS = {
  distro: /^[A-Za-z0-9._-]{1,64}$/,
  room: /^[a-z0-9][a-z0-9-]{0,62}$/,
  oldRoom: /^[a-z0-9][a-z0-9-]{0,62}$/,
  image: /^[a-z0-9.-]+(?::\d+)?(?:\/[a-z0-9._-]+)+@sha256:[0-9a-f]{64}$/,
  policyFile: /^\/[A-Za-z0-9._/-]{1,200}\.yaml$/,
  version: /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:\.\d{1,4})?$/,
  tag: /^v?\d{1,4}\.\d{1,4}\.\d{1,4}$/,
  snapshotFile: /^[A-Za-z]:\\(?:[A-Za-z0-9 ._()-]{1,64}\\){0,8}[A-Za-z0-9._-]{1,80}\.tar$/,
  aptVersion: /^[0-9A-Za-z.:+~-]{1,64}$/,
  installDir: /^[A-Za-z]:\\(?:[A-Za-z0-9 ._()-]{1,64}\\){0,8}[A-Za-z0-9._-]{1,80}$/,
};
// ownerFills: placeholders the owner types in themselves (e.g. a package version copied from the
// step before); when printing, these stay as {name} and the screen says where the value comes from.
export function fill(argv, values, ownerFills = []) {
  return argv.map(w => w.replace(/\{([a-zA-Z]+)\}/g, (all, k) => {
    if (ownerFills.includes(k) && values[k] === undefined) return all;
    const v = values[k];
    if (!PLACEHOLDERS[k]) throw new Error(`no pattern for the placeholder {${k}}`);
    if (typeof v !== 'string' || !PLACEHOLDERS[k].test(v)) throw new Error(`the value for {${k}} is missing or does not match its pattern`);
    return v;
  }));
}

// ---- writing: nothing that looks like a secret is ever written -------------------------------------

// Approvals, records and second opinions: refuse to write at all if the scan trips.
export function guardedWrite(file, text) {
  const hits = scanText(text);
  if (hits.length) throw new Error(`refused to write ${file.replace(/\\/g, '/').split('/').slice(-2).join('/')}: it tripped the secret scan (${hits.length})`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// Logs: a line that trips the scan is replaced, never written.
export function scrubLines(text) {
  return String(text).split(/\r?\n/).map(l => (scanText(l).length ? '[line removed: it looked like a secret or a personal path]' : l)).join('\n');
}

// Strings that come from outside (feeds, command output) are shortened and stripped of control
// characters before they are shown or stored.
export const clean = (s, n = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, n);

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

export function latestFile(dir, re) {
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).filter(n => re.test(n)).sort();
  return f.length ? join(dir, f[f.length - 1]) : null;
}

// The state directories. Tests point these at a scratch folder.
export function paths(base = UPKEEP) {
  return {
    base,
    inbox: join(base, 'inbox'),
    approvals: join(base, 'approvals'),
    records: join(base, 'records'),
    log: join(base, 'log'),
    manifest: join(base, 'manifest.json'),
    steps: join(base, 'steps'),
    knownBad: join(base, 'known-bad.json'),
    policyDir: join(base, 'policy'),
  };
}
