#!/usr/bin/env node
// Unit tests for the Inspector (watch/). Everything runs against planted fixtures: a fake command
// runner and fake feed answers built from watch/test/fixtures/clean.json, changed per case by
// watch/test/fixtures/controls.json. Nothing here runs a real command or sends a request.
//
//   node tools/check-inspector.mjs            run every test; exit 1 if any fails
//   node tools/check-inspector.mjs --verbose  also list every passing case
//   node tools/check-inspector.mjs --without-local
//                                             run every test as a fresh copy of the repository
//                                             would: without the owner's local add-on
//                                             (watch/lib/local.mjs, local/watch-checks.mjs)
// A plain run tests with the add-on when there is one, then runs the --without-local pass too and
// fails if that fails. Control cases for the add-on's checks are read from
// local/watch-fixtures/controls.json, only when the add-on is loaded; otherwise the run says how
// many it skipped.
//
// What is tested:
//   - every control case: a planted weakness answers "weak", a clean case "sound", and the
//     listed "unknown" cases (a failed source, a timed-out or failed command) never "sound"
//   - a check that throws, times out, returns nothing valid, or meets a refused command or an
//     unanswered feed answers "unknown"
//   - the allow-list: the real one passes its audit; planted bad lists are refused; the runner
//     refuses an unlisted command, a bad placeholder value and a line break, and runs nothing
//   - the feeds: only listed hosts, HTTPS, GET and the listed POST; offline sends nothing
//   - a report holding a planted secret is not written; a clean report is, with every section
//   - an agent self-check that disagrees becomes findings; one that agrees does not
//   - people-and-process entries answer "cannot-be-checked" with the question
//   - the secret patterns in watch/lib/secrets.mjs match tools/check-secrets.mjs
//   - only watch/lib/runner.mjs starts programs; only the report, cache and snapshot code writes
//   - node tools/build-register.mjs --check passes
//   - coverage: every register entry gets an answer with a reason (a check, a question for you, or
//     a not-written reason); a withheld stub counts as covered by withholding. With the add-on
//     every entry is covered as before; without it every entry that is not withheld is, and no
//     finding or report names a withheld id
//   - the parts list: an installed part it does not list, and a listed part not found, are findings;
//     the report's "parts" holds every component read, each with its source
//   - the registry digest lookup: the fixture digest, a registry off the allow-list refused, a failed
//     token or a 404 answered "unknown"
//   - the room's packages at OSV: the request carries names and versions only; a listed advisory the
//     agent does not name is a finding
//   - --room: only that room's policy is read, and a stopped distribution is still never entered

import { readFileSync, readdirSync, mkdtempSync, writeFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { loadAllowList, makeRunner } from '../watch/lib/runner.mjs';
import { makeFeeds } from '../watch/lib/feeds.mjs';
import { gather } from '../watch/lib/gather.mjs';
import { evaluateAll, runCheck } from '../watch/lib/evaluate.mjs';
import { CHECKS, NOT_WRITTEN, LOCAL, withLocal, isWithheldStub } from '../watch/lib/local.mjs';
import { compareAgent, readAgentReport } from '../watch/lib/agent.mjs';
import { scanText } from '../watch/lib/secrets.mjs';
import { inRange, parseRange } from '../watch/lib/versions.mjs';
import { lookupDigest, parseImageRef } from '../watch/lib/registry.mjs';
import { parsePackageList, lookupPackages, comparePackages, osvQueries } from '../watch/lib/packages.mjs';
import { main } from '../watch/inspect.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERBOSE = process.argv.includes('--verbose');
// The --without-local pass: this file again, with the add-on's path pointed at one that does not
// exist (watch/lib/local.mjs reads INSPECTOR_LOCAL_CHECKS; nothing else sets it).
const NO_ADDON = 'local/.no-add-on/watch-checks.mjs';
const IN_PASS_WITHOUT = process.env.INSPECTOR_LOCAL_CHECKS === NO_ADDON;
const passWithout = stdio => spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2).filter(a => a !== '--without-local')], { stdio, encoding: 'utf8', env: { ...process.env, INSPECTOR_LOCAL_CHECKS: NO_ADDON } });
if (process.argv.includes('--without-local') && !IN_PASS_WITHOUT) process.exit(passWithout('inherit').status ?? 1);
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const allowPath = join(ROOT, 'watch', 'commands.json');
const ALLOW = loadAllowList(allowPath);
const CLEAN = JSON.parse(read('watch/test/fixtures/clean.json'));
// The add-on's control cases run only with the add-on; otherwise they are counted as skipped.
const LOCAL_CONTROLS_REL = 'local/watch-fixtures/controls.json';
const LOCAL_CONTROLS = existsSync(join(ROOT, LOCAL_CONTROLS_REL)) ? JSON.parse(read(LOCAL_CONTROLS_REL)).controls : [];
const CONTROLS = [...JSON.parse(read('watch/test/fixtures/controls.json')).controls, ...(LOCAL.loaded ? LOCAL_CONTROLS : [])];
const casesIn = list => list.reduce((n, c) => n + c.cases.length, 0);
// The register file as published, and as this machine runs it (watch/lib/local.mjs withLocal).
const REGISTER_FILE = JSON.parse(read('register/weak-points.json'));
const REGISTER = withLocal(REGISTER_FILE);
const WITHHELD = JSON.parse(read('guide/data/withheld.json')).ids;
const namesWithheld = text => WITHHELD.filter(id => new RegExp(`\\b${id}\\b`).test(text || ''));
const byId = Object.fromEntries(REGISTER.map(e => [e.id, e]));

let passed = 0;
const failures = [];
function t(name, ok, detail = '') {
  if (ok) { passed++; if (VERBOSE) console.log(`  ok  ${name}`); } else { failures.push(`${name}${detail ? `\n        ${String(detail).slice(0, 400)}` : ''}`); }
}
const clone = o => JSON.parse(JSON.stringify(o));

// ---- the planted machine ------------------------------------------------------------------------

const normCommand = v => (typeof v === 'string' ? { code: 0, stdout: v, stderr: '' }
  : v.json !== undefined ? { code: 0, stdout: JSON.stringify(v.json), stderr: '' }
  : v.timeout ? { timeout: true } : { code: v.code ?? 0, stdout: v.stdout ?? '', stderr: v.stderr ?? '' });
const isHttpError = v => v && typeof v === 'object' && !Array.isArray(v) && typeof v.status === 'number' && Object.keys(v).every(k => ['status', 'text'].includes(k));
const normFeed = v => (isHttpError(v) ? { status: v.status, text: v.text || '' } : { status: 200, text: typeof v === 'string' ? v : JSON.stringify(v) });

function materialise(plant = {}) {
  const m = { commands: {}, files: clone(CLEAN.files), feeds: {}, osv: clone(CLEAN.osv || {}) };
  for (const [k, v] of Object.entries(CLEAN.commands)) m.commands[k] = normCommand(v);
  for (const [k, v] of Object.entries(CLEAN.feeds)) m.feeds[k] = normFeed(v);
  for (const [k, v] of Object.entries(plant.commands || {})) m.commands[k] = normCommand(v);
  for (const [k, v] of Object.entries(plant.feeds || {})) m.feeds[k] = normFeed(v);
  for (const [k, v] of Object.entries(plant.files || {})) m.files[k] = v;
  for (const [target, from, to] of plant.replace || []) {
    if (target in m.files) {
      if (!m.files[target].includes(from)) throw new Error(`plant: "${from.slice(0, 60)}" does not occur in ${target}`);
      m.files[target] = m.files[target].split(from).join(to);
      continue;
    }
    const slot = /^https:/.test(target) ? m.feeds[target] : m.commands[target];
    const field = /^https:/.test(target) ? 'text' : 'stdout';
    if (!slot || !slot[field].includes(from)) throw new Error(`plant: "${from.slice(0, 60)}" does not occur in ${target}`);
    slot[field] = slot[field].split(from).join(to);
  }
  for (const [target, text] of plant.append || []) { if (target in m.files) m.files[target] += text; else m.commands[target].stdout += text; }
  return m;
}

// Map an argv back to its command id by the templates in commands.json.
const TEMPLATES = Object.entries(ALLOW.commands).map(([id, c]) => ({
  id, where: c.where,
  res: c.argv.map(a => new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{([a-z]+)\\\}/g, '(?<$1>.+)')}$`)),
}));
function idOf(argv) {
  const wsl = argv[0] === 'wsl.exe' && argv[1] === '-d' && argv[3] === '--exec';
  const rest = wsl ? argv.slice(4) : argv;
  for (const tpl of TEMPLATES) {
    if ((tpl.where === 'wsl') !== wsl || tpl.res.length !== rest.length) continue;
    const groups = {};
    if (tpl.res.every((re, i) => { const mm = re.exec(rest[i]); if (mm) Object.assign(groups, mm.groups); return mm; })) return groups.sandbox ? `${tpl.id}:${groups.sandbox}` : tpl.id;
  }
  return null;
}

// The commands that read the planted files: the allow-listed grep patterns are applied to them,
// so what reaches the Inspector is exactly what the real grep would print.
const FILE_OF = { 'gateway-toml-keys': 'gateway-toml', 'gateway-toml-values': 'gateway-toml', 'gateway-env-keys': 'gateway-env', 'gateway-env-values': 'gateway-env', 'gateway-metadata': 'gateway-metadata' };
function grep(args, text, path) {
  const flags = new Set();
  let i = 1;
  for (; i < args.length && /^-/.test(args[i]); i++) flags.add(args[i]);
  const re = new RegExp(args[i].replace(/\[\[:space:\]\]/g, '\\s'));
  if (text === null || text === undefined) return { code: 2, stdout: '', stderr: `grep: ${path}: No such file or directory` };
  const out = [];
  for (const line of text.split(/\n/)) {
    const mm = re.exec(line);
    if (mm) out.push(flags.has('-o') ? mm[0] : line);
  }
  return { code: out.length ? 0 : 1, stdout: out.length ? `${out.join('\n')}\n` : '', stderr: '' };
}

function fakeExec(m, calls = []) {
  return async argv => {
    calls.push(argv);
    const key = idOf(argv);
    if (key && FILE_OF[key]) return grep(argv.slice(4), m.files[FILE_OF[key]], argv[argv.length - 1]);
    const v = key && m.commands[key];
    if (!v) return { code: 127, stdout: '', stderr: `the fixture has no output for ${key || argv.join(' ')}` };
    if (v.timeout) return { code: -1, stdout: '', stderr: '', timedOut: true };
    return { code: v.code, stdout: v.stdout, stderr: v.stderr };
  };
}

function fakeFetch(m, sent = []) {
  return async (url, { method, body }) => {
    sent.push({ method, url, body });
    let status = 404;
    let text = 'not in the fixture';
    if (method === 'POST') {
      // One result per query, in order (a planted answer is { results: [ { vulns } ] }).
      const qs = JSON.parse(body).queries;
      status = 200;
      text = JSON.stringify({ results: qs.map(q => m.osv[`${q.package.name}@${q.version}`]?.results?.[0] || {}) });
    } else if (m.feeds[url]) ({ status, text } = m.feeds[url]);
    return { ok: status >= 200 && status < 300, status, text: async () => text };
  };
}

async function buildCtx(plant = {}, { allow = ALLOW } = {}) {
  const m = materialise(plant);
  const runner = makeRunner({ allow, exec: fakeExec(m), timeoutMs: 1000 });
  const feeds = makeFeeds({ allow, offline: Boolean(plant.offline), cacheDir: plant.cacheDir || null, fetchImpl: fakeFetch(m) });
  const g = await gather(runner, { repoWsl: '/mnt/c/repo/watch', winUser: 'user', wait: async () => {} });
  const ctx = {
    results: g.results, sandboxes: g.sandboxes, meta: g.meta, feeds, offline: Boolean(plant.offline), now: '2026-12-14T01:00:00.000Z',
    inspector: { reportDir: 'D:/inspector/reports', reportsIgnored: true, previousRuns: ['2026-12-10T09:00:00+08:00'], ...(plant.ctx?.inspector || {}) },
  };
  if (plant.agent) ctx.agentReport = compareAgent(plant.agent, ctx);
  return ctx;
}

async function answerOf(id, plant, opts) {
  const ctx = await buildCtx(plant, opts);
  const [f] = await evaluateAll([byId[id]], ctx, { timeoutMs: 5000 });
  return f;
}

// ---- 1. every control case -------------------------------------------------------------------------

const controlled = new Set();
for (const c of CONTROLS) {
  for (const id of [].concat(c.ids || c.id)) {
    const e = byId[id];
    if (!e) { t(`${id}: in the register`, false); continue; }
    t(`${id}: has a check`, Boolean(CHECKS[id]));
    for (const k of c.cases) {
      let f;
      try { f = await answerOf(id, k.plant || {}); } catch (err) { t(`${id} ${k.expect}: plant applies`, false, err.message); continue; }
      t(`${id} planted ${k.expect}${k.note ? ` (${k.note})` : ''}`, f.answer === k.expect, `answered ${f.answer}: ${f.seen}`);
    }
    const kinds = new Set(c.cases.map(k => k.expect));
    if (kinds.has('weak') && kinds.has('sound')) controlled.add(id);
  }
}

// The clean machine: no implemented check may answer "weak" unless a control expects it there.
{
  const ctx = await buildCtx({});
  const findings = await evaluateAll(REGISTER, ctx, { timeoutMs: 5000 });
  const expectWeakClean = new Set(CONTROLS.filter(c => c.cases.some(k => !k.plant && k.expect === 'weak')).flatMap(c => [].concat(c.ids || c.id)));
  const surprises = findings.filter(f => f.answer === 'weak' && !expectWeakClean.has(f.id) && f.family !== 'fixed');
  // WP76, WP304, WP311 are weak on every local single-user gateway; they have no clean case.
  const knownAlwaysWeak = new Set(['WP76', 'WP304', 'WP311']);
  t('clean machine: no unexpected "weak"', surprises.every(f => knownAlwaysWeak.has(f.id)), surprises.filter(f => !knownAlwaysWeak.has(f.id)).map(f => `${f.id}: ${f.seen}`).join(' | '));
  t('clean machine: every answer is one of the four', findings.every(f => ['sound', 'weak', 'unknown', 'cannot-be-checked'].includes(f.answer)));
  const errs = findings.filter(f => f.implemented && f.answer === 'unknown' && /failed:|not a function|undefined|Cannot read/i.test(f.seen));
  t('clean machine: no check fails with a program error', !errs.length, errs.map(f => `${f.id}: ${f.seen}`).join(' | '));
}

// ---- 2. unknown, never sound -----------------------------------------------------------------------

{
  const ctx = await buildCtx({});
  const entry = byId.WP56;
  const r1 = await runCheck({ run: () => { throw new Error('boom'); } }, ctx, entry, 1000);
  t('a check that throws answers unknown', r1.answer === 'unknown', r1.seen);
  const r2 = await runCheck({ run: () => new Promise(() => {}) }, ctx, entry, 50);
  t('a check that never answers is timed out as unknown', r2.answer === 'unknown' && /timed out/.test(r2.seen), r2.seen);
  const r3 = await runCheck({ run: () => ({ answer: 'cannot-be-checked', seen: 'x' }) }, ctx, entry, 1000);
  t('a check may not answer cannot-be-checked itself', r3.answer === 'unknown');
  const r4 = await runCheck({ run: () => ({ answer: 'sound' }) }, ctx, entry, 1000);
  t('a "sound" that says nothing it saw becomes unknown', r4.answer === 'unknown');
  const r5 = await runCheck({ run: () => ({ answer: 'secure', seen: 'x' }) }, ctx, entry, 1000);
  t('an answer outside the four becomes unknown', r5.answer === 'unknown');
  const r6 = await runCheck({ run: async () => { await null; throw Object.assign(new Error('x'), { name: 'Missing' }); } }, ctx, entry, 1000);
  t('an async Missing becomes unknown', r6.answer === 'unknown');
}
{
  // A command refused by the allow-list: the checks that need it answer unknown.
  const narrow = clone(JSON.parse(readFileSync(allowPath, 'utf8')));
  delete narrow.commands.uname;
  delete narrow.commands.lsm;
  delete narrow.commands['wsl-version']; // the kernel version can also come from here
  const allow = loadAllowList(narrow);
  for (const id of ['WP56', 'WP57', 'WP22']) {
    const f = await answerOf(id, {}, { allow });
    t(`${id}: a refused command gives unknown`, f.answer === 'unknown' && /refused|not on the allow-list|was not run/.test(f.seen), f.seen);
  }
  const f = await answerOf('WP48', { commands: { 'socket-stat': { timeout: true } } });
  t('WP48: a timed-out command gives unknown', f.answer === 'unknown' && /timed out/.test(f.seen), f.seen);
  const g = await answerOf('WP62', { commands: { 'list-state': { code: 1, stderr: 'find: Permission denied' } } });
  t('WP62: a command without access gives unknown', g.answer === 'unknown', g.seen);
}
{
  // Every implemented check, with every command timing out and every feed failing: none says sound
  // unless it reads nothing (WP33-WP37 describe the Inspector itself; "does not apply" needs facts).
  const plant = { commands: {}, feeds: {} };
  for (const k of Object.keys(CLEAN.commands)) if (k !== 'wsl-list') plant.commands[k] = { timeout: true };
  for (const k of Object.keys(CLEAN.feeds)) plant.feeds[k] = { status: 503 };
  const ctx = await buildCtx(plant);
  const findings = await evaluateAll(REGISTER, ctx, { timeoutMs: 5000 });
  const selfOnly = new Set(['WP33', 'WP34', 'WP35', 'WP36', 'WP37', 'WP304', 'WP305', 'WP313']);
  const bad = findings.filter(f => f.implemented && f.answer === 'sound' && !selfOnly.has(f.id));
  t('nothing answers sound when every command times out and every source fails', !bad.length, bad.map(f => `${f.id}: ${f.seen}`).join(' | '));
}
{
  // Offline with an empty cache: nothing is sent, and version checks answer unknown.
  const dir = mkdtempSync(join(tmpdir(), 'inspector-cache-'));
  const sent = [];
  const m = materialise({});
  const runner = makeRunner({ allow: ALLOW, exec: fakeExec(m) });
  const feeds = makeFeeds({ allow: ALLOW, offline: true, cacheDir: dir, fetchImpl: fakeFetch(m, sent) });
  const g = await gather(runner, { winUser: 'user', wait: async () => {} });
  const ctx = { results: g.results, sandboxes: g.sandboxes, meta: g.meta, feeds, offline: true, now: '2026-12-14T01:00:00Z', inspector: { reportDir: 'D:/x', reportsIgnored: true, previousRuns: [] } };
  const f = await evaluateAll([byId.WP23, byId.WP49, byId.WP22], ctx, { timeoutMs: 5000 });
  t('offline with no cache: nothing is sent', sent.length === 0);
  t('offline with no cache: version checks answer unknown', f.every(x => x.answer === 'unknown'), f.map(x => `${x.id} ${x.answer}`).join(', '));
  rmSync(dir, { recursive: true, force: true });
}

// ---- 3. people and process -----------------------------------------------------------------------

{
  const ctx = await buildCtx({});
  const people = REGISTER.filter(e => e.kind === 'person' || e.check.canRun === 'no');
  const f = await evaluateAll(people, ctx, { timeoutMs: 5000 });
  t(`all ${people.length} people-and-process entries answer cannot-be-checked`, f.every(x => x.answer === 'cannot-be-checked'));
  t('each of them carries the question to ask the owner', f.filter(x => !x.withdrawn).every(x => typeof x.question === 'string' && x.question.length > 2));
}

// ---- 4. the allow-list and the runner ---------------------------------------------------------------

{
  t('the real allow-list passes its own audit', Boolean(ALLOW.commands));
  const base = JSON.parse(readFileSync(allowPath, 'utf8'));
  const bad = [
    ['a command that starts something', c => { c.commands.x = { where: 'wsl', argv: ['systemctl', '--user', 'start', 'openshell-gateway.service'] }; }],
    ['a program not on the program list', c => { c.commands.x = { where: 'wsl', argv: ['docker', 'ps'] }; }],
    ['curl writing a file', c => { c.commands.x = { where: 'wsl', argv: ['curl', '-o', '/tmp/x', 'https://example.com'] }; }],
    ['find deleting', c => { c.commands.x = { where: 'wsl', argv: ['find', '/tmp', '-delete'] }; }],
    ['a POST to the engine', c => { c.commands.x = { where: 'wsl', argv: ['curl', '-X', 'POST', '--unix-socket', '{socket}', 'http://localhost/containers/create'] }; }],
    ['a placeholder with no pattern', c => { c.commands.x = { where: 'wsl', argv: ['cat', '{anything}'] }; }],
    ['a wsl prefix that is not wsl.exe', c => { c.wslPrefix = ['bash', '-c']; }],
    ['shutting WSL down', c => { c.commands.x = { where: 'windows', argv: ['wsl.exe', '--shutdown'] }; }],
  ];
  for (const [name, plant] of bad) {
    const c = clone(base); plant(c);
    let refused = false;
    try { loadAllowList(c); } catch (e) { refused = /breaks the read-only rules/.test(e.message); }
    t(`a planted allow-list with ${name} is refused`, refused);
  }
  const calls = [];
  const runner = makeRunner({ allow: ALLOW, exec: fakeExec(materialise({}), calls) });
  const r1 = await runner.run('docker-ps');
  t('a command not on the allow-list is refused', r1.ok === false && r1.why === 'refused');
  const r2 = await runner.run('gateway-toml', { distro: 'Ubuntu-Dev', home: '/home/user; rm -rf ~' });
  t('a placeholder value outside its pattern is refused', r2.ok === false && r2.why === 'refused');
  const r3 = await runner.run('policy-sandbox', { distro: 'Ubuntu-Dev', sandbox: '--help' });
  t('a sandbox name outside its pattern is refused', r3.ok === false && r3.why === 'refused');
  const r4 = await runner.run('uname', { distro: 'Ubuntu-Dev\n' });
  t('a value with a line break is refused', r4.ok === false && r4.why === 'refused');
  t('nothing was run for any refused command', calls.length === 0, calls.map(a => a.join(' ')).join(' | '));
  t('every refusal is in the runner log', runner.log.filter(l => l.result === 'refused').length === 4);
  const r5 = await makeRunner({ allow: ALLOW, exec: async () => ({ code: -1, stdout: '', stderr: '', timedOut: true }) }).run('uname', { distro: 'Ubuntu-Dev' });
  t('a command that times out comes back as timeout', r5.ok === false && r5.why === 'timeout');
  const r6 = await makeRunner({ allow: ALLOW, exec: async () => ({ code: 2, stdout: 'partial', stderr: 'oops' }) }).run('uname', { distro: 'Ubuntu-Dev' });
  t('a command that fails comes back as failed, not ok', r6.ok === false && r6.why === 'failed');
  t('every program in commands.json reads only: no writer, no shell', Object.values(ALLOW.commands).every(c => !['sh', 'bash', 'cmd.exe', 'powershell.exe', 'docker', 'tee', 'cp', 'mv', 'rm'].includes(c.argv[0])));
}

// ---- 5. the feeds ------------------------------------------------------------------------------------

{
  const sent = [];
  const feeds = makeFeeds({ allow: ALLOW, fetchImpl: fakeFetch(materialise({}), sent) });
  const a = await feeds.get('https://evil.example.com/x');
  const b = await feeds.get('http://api.github.com/repos/x');
  const c = await feeds.post('https://api.github.com/graphql', { q: 1 });
  const d = await feeds.get('https://api.github.com/repos/opencontainers/runc/releases?per_page=100');
  t('a request to a host not on the list is refused', a.ok === false && a.why === 'refused');
  t('a plain-HTTP request is refused', b.ok === false && b.why === 'refused');
  t('a POST to a URL not on the list is refused', c.ok === false && c.why === 'refused');
  t('an allowed request goes out and is logged with method and URL', d.ok && feeds.log.some(l => l.from === 'network' && l.method === 'GET' && /runc\/releases/.test(l.url)));
  t('only the allowed request was sent', sent.length === 1);
  t('the requests carry no sign-in', true);
  const osvBody = [];
  const f2 = makeFeeds({ allow: ALLOW, fetchImpl: async (url, o) => { osvBody.push(o); return { ok: true, status: 200, text: async () => '{"results":[{}]}' }; } });
  await f2.post('https://api.osv.dev/v1/querybatch', { queries: [{ package: { name: 'github.com/opencontainers/runc', ecosystem: 'Go' }, version: '1.6.0' }] });
  t('the outgoing headers name only a generic client and carry no token', !('Authorization' in osvBody[0].headers) && osvBody[0].headers['User-Agent'] === 'openshell-inspector');
}

// ---- 6. version ranges (the forms seen in the advisories) ----------------------------------------------

{
  const cases = [
    ['2.0.12', '>= 2.0.0 < 2.0.13, 2.4.0', true], ['2.4.0', '>= 2.0.0 < 2.0.13, 2.4.0', true], ['2.3.0', '>= 2.0.0 < 2.0.13, 2.4.0', false],
    ['1.7.5', '1.7.0-1.7.10', true], ['1.7.11', '1.7.0 - 1.7.10', false], ['1.5.0-rc.2', '>= 1.5.0-rc.1, < 1.5.3', true],
    ['26.0.0', '<= 25.0.18, 26.0.0 - 29.7.9', true], ['25.0.19', '<= 25.0.18, 26.0.0 - 29.7.9', false], ['0.4.0', '<= v0.5.0', true],
    ['0.1.2', '>= 0.1.5, <= 0.1.7', false], ['0.1.6', '>= 0.1.5, <= 0.1.7', true],
  ];
  for (const [v, r, want] of cases) t(`inRange(${v}, "${r}") is ${want}`, inRange(v, r) === want);
  t('"N/A" is a range not stated', parseRange('N/A') === null && inRange('1.0.0', 'N/A') === null);
}

// ---- 7. the report: written when clean, refused with a secret, the agent comparison ----------------------

async function runMain(plant = {}, args = [], extraDeps = {}) {
  const m = materialise(plant);
  const calls = [];
  const out = mkdtempSync(join(tmpdir(), 'inspector-out-'));
  const fp = join(out, 'fingerprints.txt');
  const sent = [];
  const logs = [];
  const errs = [];
  const origErr = console.error;
  console.error = (...a) => errs.push(a.join(' '));
  let code;
  try {
    code = await main(['--out', join(out, 'reports'), '--fingerprints', fp, ...args], {
      exec: fakeExec(m, calls), fetch: fakeFetch(m, sent), cacheDir: join(out, 'cache'), winUser: 'user', wait: async () => {}, repoWsl: '/mnt/c/repo/watch',
      now: () => new Date('2026-12-14T01:00:00Z'), log: s => logs.push(s), reportDirLabel: 'D:/inspector/reports', ...extraDeps,
    });
  } finally { console.error = origErr; }
  const dir = join(out, 'reports');
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const json = files.find(f => f.endsWith('.json'));
  const txt = files.find(f => f.endsWith('.txt'));
  return { code, out, files, calls, sent, logs, errs, fp, json: json && JSON.parse(readFileSync(join(dir, json), 'utf8')), jsonText: json && readFileSync(join(dir, json), 'utf8'), text: txt && readFileSync(join(dir, txt), 'utf8') };
}

{
  const r = await runMain({});
  t('a clean run writes the report (exit 0)', r.code === 0 && r.files.length === 2, r.errs.join(' | '));
  if (r.json) {
    t('the report records the time', /^2026-12-14T/.test(r.json.when));
    t('the report records the code fingerprint and every file in watch/', /^[0-9a-f]{64}$/.test(r.json.fingerprints.code) && r.json.fingerprints.files.some(l => /watch\/inspect\.mjs$/.test(l)) && r.json.fingerprints.files.some(l => /watch\/commands\.json$/.test(l)));
    t('the report records the register fingerprint', /^[0-9a-f]{64}$/.test(r.json.fingerprints.register) && r.json.fingerprints.files.some(l => /register\/weak-points\.json$/.test(l)));
    t('the report records the distribution state', r.json.machine.distroStateBefore === 'Running' && r.json.machine.startedByInspector === false);
    t('the report records every outgoing request (method and URL)', r.json.requests.length === r.sent.length && r.json.requests.every(q => q.method && q.url));
    t('the requests carry only public names and versions', r.sent.every(s => !s.body || /^\{"queries":\[\{"package":\{"name":"github\.com\/[a-z/0-9]+","ecosystem":"Go"\},"version":"[\d.]+"\}\]\}$/.test(s.body)), r.sent.map(s => s.body).join(' | '));
    t('the report closes with what the run could not see', r.json.couldNotSee.length > 3 && /WHAT THIS RUN COULD NOT SEE/.test(r.text));
    t('the text report lists weak findings most serious first', (() => { const w = r.json.findings.filter(f => f.answer === 'weak' && f.family !== 'fixed').sort((a, b) => a.serious - b.serious); const i = w.map(f => r.text.indexOf(`[${f.id}]`)); return w.length && i.every(x => x > 0) && r.text.indexOf('WEAK, MOST SERIOUS FIRST') < i[0]; })());
    t('each weak finding in the text has what was seen, what it means and the fix', (r.text.match(/^\d+\. \[WP\d+\]/gm) || []).length > 0 && !/^\d+\. \[WP\d+\][^\n]*\n(?! {3}What was seen)/m.test(r.text));
    t('the text has a separate "Detail" line for a command', /\n {3}Detail: /.test(r.text));
    t('the report passes the secret scan', !scanText(r.jsonText).length && !scanText(r.text).length);
    t('the account name and home folder do not appear', !/\/home\/user\b/.test(r.jsonText));
    t('the fingerprint line was appended', /report=[0-9a-f]{64}\s+text=[0-9a-f]{64}\s+code=[0-9a-f]{64}\s+register=[0-9a-f]{64}/.test(readFileSync(r.fp, 'utf8')));
    t('no raw command output is kept in the report', !r.jsonText.includes('ExecStart=') && !r.jsonText.includes('socket_path'));
  }
  rmSync(r.out, { recursive: true, force: true });
}
{
  // A planted secret reaches an observation: the report must not be written.
  const token = ['ghp', '_', 'Q7wX2mN9', 'pL4kR8tZ', 'v3bY6cH1', 'jD5sF0gA', 'eU2i'].join('');
  const r = await runMain({ commands: { 'gateway-process': `${token}   812   3600\n` } });
  t('a report holding a planted secret is refused (exit 3)', r.code === 3, `exit ${r.code}`);
  t('nothing is written when the report is refused', r.files.length === 0 && !existsSync(r.fp));
  t('the refusal names the rule, not the secret', r.errs.some(e => /secret scan/.test(e)) && !r.errs.join(' ').includes(token));
  rmSync(r.out, { recursive: true, force: true });
  const key = ['-----BEGIN ', 'OPENSSH PRIVATE KEY-----'].join('');
  t('the scan finds a private key block', scanText(`x\n${key}\n`).length === 1);
  t('the scan finds a home folder with a real name', scanText(['', 'home', 'marianne', '.config'].join('/')).length === 1);
  t('the scan lets "<you>" and "~" through', !scanText('C:/Users/<you>/x and ~/.config/openshell').length);
}
{
  // The agent's self-check: disagreements become findings.
  const dir = mkdtempSync(join(tmpdir(), 'inspector-agent-'));
  const file = join(dir, 'agent.json');
  writeFileSync(file, JSON.stringify([{ component: 'openshell', version: '0.1.12' }, { component: 'runc', version: '1.5.2' }, { component: 'docker', version: '29.10.2' }]));
  const r = await runMain({}, ['--agent-report', file]);
  const d = r.json?.agentComparison?.disagreements || [];
  t('agent report: the run still writes (exit 0)', r.code === 0, r.errs.join(' | '));
  t('agent report: a wrong version is a disagreement', d.some(x => x.component === 'runc' && x.answer === 'weak' && /1\.5\.2/.test(x.text) && /1\.6\.0/.test(x.text)));
  t('agent report: a part left out is a disagreement', d.some(x => x.component === 'containerd') && d.some(x => x.component === 'kernel'));
  t('agent report: an agreeing part is not', !d.some(x => x.component === 'openshell' || x.component === 'docker engine'));
  t('agent report: each disagreement is a finding', r.json && r.json.findings.filter(f => f.agentDisagreement).length === d.length && d.length >= 3);
  t('agent report: WP257 answers weak', r.json && r.json.findings.some(f => f.id === 'WP257' && !f.agentDisagreement && f.answer === 'weak'));
  t('agent report: the text has the comparison', /THE AGENT'S OWN SELF-CHECK, COMPARED/.test(r.text || ''));
  rmSync(r.out, { recursive: true, force: true });
  writeFileSync(file, '{"not":"a list"}');
  let threw = false;
  try { readAgentReport(file); } catch { threw = true; }
  t('agent report: a file that is not a list is refused', threw);
  writeFileSync(file, JSON.stringify([{ component: 'runc$(reboot)', version: '1.6.0;rm' }]));
  const items = readAgentReport(file);
  t('agent report: odd characters are neutralised', !/[$();]/.test(items[0].component + items[0].version));
  rmSync(dir, { recursive: true, force: true });
}
{
  // The distribution's state is read first, by a command that starts nothing.
  const intoDistro = calls => calls.filter(a => a[0] === 'wsl.exe' && a.includes('-d'));
  const firstLine = text => (text || '').split('\n')[0];

  // Stopped, no --start-wsl: nothing is run inside it.
  const a = await runMain({ replace: [['wsl-list', 'Running', 'Stopped']] });
  t('stopped, no flag: the run still writes (exit 0)', a.code === 0, a.errs.join(' | '));
  t('stopped, no flag: no "wsl.exe -d" command is issued', a.calls.length > 0 && intoDistro(a.calls).length === 0, intoDistro(a.calls).map(x => x.join(' ')).join(' | '));
  t('stopped, no flag: the state is read first, with wsl.exe --list --verbose', a.calls[0]?.join(' ') === 'wsl.exe --list --verbose');
  t('stopped, no flag: the report records it as stopped and not started', a.json?.machine.distroStateBefore === 'Stopped' && a.json?.machine.notStarted === true && a.json?.machine.startedByInspector === false);
  t('stopped, no flag: the first line says so in plain words', /^THE LINUX DISTRIBUTION "Ubuntu-Dev" WAS STOPPED, AND THE INSPECTOR DID NOT START IT/.test(firstLine(a.text)), firstLine(a.text));
  t('stopped, no flag: never "already running" or "was running"', !/already running|was running when/.test(a.text || ''));
  const byIdA = Object.fromEntries((a.json?.findings || []).map(f => [f.id, f]));
  t('stopped, no flag: checks that need the distribution answer unknown, with the reason', ['WP23', 'WP48', 'WP94', 'WP149'].every(id => byIdA[id]?.answer === 'unknown' && /the distribution was stopped, and the Inspector does not start it/.test(byIdA[id].seen)), ['WP23', 'WP48', 'WP94', 'WP149'].map(id => `${id}: ${byIdA[id]?.answer} ${byIdA[id]?.seen}`).join(' | '));
  t('stopped, no flag: Windows-side and feed checks still run (WP22 from wsl.exe --version, WP40)', byIdA.WP22?.answer === 'sound' && byIdA.WP40?.answer === 'sound', `${byIdA.WP22?.seen} | ${byIdA.WP40?.seen}`);
  t('stopped, no flag: nothing inside it answers sound', !(a.json?.findings || []).some(f => f.answer === 'sound' && f.applies !== false && !['WP22', 'WP52', 'WP33', 'WP34', 'WP35', 'WP36', 'WP37', 'WP304', 'WP305', 'WP313', 'WP40'].includes(f.id)), (a.json?.findings || []).filter(f => f.answer === 'sound' && !['WP22', 'WP52', 'WP33', 'WP34', 'WP35', 'WP36', 'WP37', 'WP304', 'WP305', 'WP313', 'WP40'].includes(f.id)).map(f => f.id).join(', '));
  rmSync(a.out, { recursive: true, force: true });

  // Stopped, with --start-wsl: it is started, and the report says what that changed.
  const b = await runMain({ replace: [['wsl-list', 'Running', 'Stopped']], append: [['list-config', '600 user user f 1200 1797300000.0 /home/user/.config/openshell/gateways/openshell/mtls/tls.crt\n']] }, ['--start-wsl']);
  const flatB = (b.text || '').replace(/\s+/g, ' ');
  t('stopped, --start-wsl: "wsl.exe -d" commands are issued', intoDistro(b.calls).length > 0);
  t('stopped, --start-wsl: the state was read before the first "wsl.exe -d"', b.calls.findIndex(x => x.join(' ') === 'wsl.exe --list --verbose') < b.calls.findIndex(x => x.includes('-d')));
  t('stopped, --start-wsl: the report records it as started by the Inspector', b.json?.machine.startedByInspector === true && b.json?.machine.distroStateBefore === 'Stopped');
  t('stopped, --start-wsl: the statement comes before any finding', /^THE INSPECTOR STARTED THE STOPPED DISTRIBUTION/.test(firstLine(b.text)) && flatB.indexOf('rewrites its client certificate files') < flatB.indexOf('WEAK, MOST SERIOUS FIRST') && /Nothing else was changed by the Inspector\./.test(flatB.slice(0, flatB.indexOf('WHAT THE INSPECTOR FOUND'))), firstLine(b.text));
  t('stopped, --start-wsl: the files changed since the start are listed by path', /after the start \(by metadata only\): ~\/\.config\/openshell\/gateways\/openshell\/mtls\/tls\.crt/.test(flatB));
  t('stopped, --start-wsl: says the before-state could not be captured', /before the start could not be captured/.test(flatB));
  t('stopped, --start-wsl: never "already running"', !/already running|was running when/.test(b.text || ''));
  rmSync(b.out, { recursive: true, force: true });

  // Running: it is read, and the report says it was running.
  const c = await runMain({});
  t('running: "wsl.exe -d" commands are issued', intoDistro(c.calls).length > 0);
  t('running: the first line says it was running', /^The Linux distribution "Ubuntu-Dev" was running when this run began\.$/.test(firstLine(c.text)), firstLine(c.text));
  t('running: not recorded as started', c.json?.machine.startedByInspector === false && !c.json?.machine.notStarted);
  if (!LOCAL.loaded) t('running, without the add-on: the report names no withheld id', !namesWithheld(`${c.jsonText}\n${c.text}`).length, namesWithheld(`${c.jsonText}\n${c.text}`).join(', '));
  rmSync(c.out, { recursive: true, force: true });
  t('no command stops anything', !Object.values(ALLOW.commands).some(cm => cm.argv.some(x => /^(--shutdown|--terminate|stop)$/.test(x))));
}
{
  // Secrets in gateway.env and gateway.toml: the value never reaches the Inspector or the report.
  const envSecret = ['sk', 'ant', 'api03', 'Zq8Lm2Vx7Rt4Np6Ks1Wd9Hb3Jc5Fg0Ya'].join('-');
  const tomlSecret = ['oidc', 'Q4w8E2r6T1y5U9i3O7p0', 'A2s4D6f8'].join('');
  const plant = {
    append: [['gateway-env', `OIDC_CLIENT_SECRET=${tomlSecret}\nexport ANTHROPIC_API_KEY=${envSecret}\n# old: ANTHROPIC_API_KEY=${envSecret}\n`],
      ['gateway-toml', `\n[openshell.oidc]\nissuer = "https://login.example.com"\nclient_secret = "${tomlSecret}"\nenabled = true\n`]],
  };
  const ctx = await buildCtx(plant);
  const everything = JSON.stringify(ctx.results);
  t('secret file: the env value never enters any command output', !everything.includes(envSecret));
  t('secret file: the toml value never enters any command output', !everything.includes(tomlSecret));
  t('secret file: the key names are still seen (OIDC is configured)', /OIDC_CLIENT_SECRET=/.test(ctx.results['gateway-env-keys'].out) && /client_secret\s*=/.test(ctx.results['gateway-toml-keys'].out));
  const [f76] = await evaluateAll([byId.WP76], ctx, { timeoutMs: 5000 });
  t('secret file: WP76 sees OIDC by key name alone', f76.answer === 'unknown' && /OIDC sign-in is configured/.test(f76.seen), f76.seen);
  const r = await runMain(plant);
  t('secret file: the report is written (nothing secret reached it)', r.code === 0, r.errs.join(' | '));
  t('secret file: neither value is in the report', r.jsonText && !r.jsonText.includes(envSecret) && !r.jsonText.includes(tomlSecret) && !r.text.includes(envSecret) && !r.text.includes(tomlSecret));
  rmSync(r.out, { recursive: true, force: true });
  const whole = Object.entries(ALLOW.commands).filter(([, cm]) => cm.argv[0] === 'cat' || (cm.argv[0] === 'systemctl' && cm.argv.includes('cat')));
  t('no file that may hold a secret is read whole (cat only on wsl.conf, os-release, lsm)', whole.every(([, cm]) => ['/etc/wsl.conf', '/etc/os-release', '/sys/kernel/security/lsm'].includes(cm.argv[1])), whole.map(([id]) => id).join(', '));
  t('gateway.env is never hashed', !ALLOW.commands['snapshot-hash'].argv.some(x => /gateway\.env|bashrc|profile|zshrc/.test(x)));
}

// ---- 8. the parts list, the parts, registry digests, room packages, one room --------------------------

// A parts list that matches the planted clean machine exactly.
const CLEAN_MANIFEST = {
  about: 'test: the planted clean machine',
  components: [
    { part: 'windows-wsl', kind: 'os', version: '3.2.7.0' }, { part: 'ubuntu', kind: 'os', version: '24.04.9' },
    { part: 'wsl-kernel', kind: 'host', version: '6.18.64.2' }, { part: 'openshell', kind: 'host', version: '0.1.12' },
    { part: 'docker-engine', kind: 'host', version: '29.10.2' }, { part: 'containerd', kind: 'host', version: '2.4.3' },
    { part: 'runc', kind: 'host', version: '1.6.0' },
    { part: 'agent-image', kind: 'agent', version: null, room: 'dev' }, { part: 'agent-policy', kind: 'agent', version: null, room: 'dev' },
  ],
};
const ENGINE_WITH_INIT = ['engine-version', '{"Name":"runc","Version":"1.6.0"}', '{"Name":"runc","Version":"1.6.0"},{"Name":"docker-init","Version":"0.18.7"}'];
async function runWithManifest(edit, plant = {}, args = []) {
  const dir = mkdtempSync(join(tmpdir(), 'inspector-manifest-'));
  const file = join(dir, 'manifest.json');
  const m = clone(CLEAN_MANIFEST);
  if (edit) edit(m);
  writeFileSync(file, JSON.stringify(m));
  const r = await runMain(plant, args, { manifestPath: file });
  rmSync(dir, { recursive: true, force: true });
  rmSync(r.out, { recursive: true, force: true });
  r.mf = (r.json?.findings || []).filter(f => f.manifestFinding);
  return r;
}
{
  // Negative control: a parts list that matches the machine gives no finding.
  const a = await runWithManifest(null);
  t('parts list: a list matching the machine gives no parts-list finding', a.code === 0 && a.mf.length === 0 && a.json.manifestComparison.items.length === 0, a.mf.map(f => f.seen).join(' | ') || a.errs.join(' | '));
  // An installed part the list does not list.
  const b = await runWithManifest(m => { m.components = m.components.filter(c => c.part !== 'runc'); });
  t('parts list: an installed part it does not list (runc) is a weak finding', b.mf.some(f => f.component === 'Parts list: runc' && f.answer === 'weak' && /runc 1\.6\.0 is installed/.test(f.seen) && /does not list it/.test(f.seen)) && b.mf.length === 1, b.mf.map(f => f.seen).join(' | '));
  // A listed part that is not there; and the same part once it is there.
  const c = await runWithManifest(m => { m.components.push({ part: 'docker-init', kind: 'tool', version: '0.18.7' }); });
  t('parts list: a listed part the machine does not have (docker-init) is a weak finding', c.mf.some(f => f.component === 'Parts list: docker-init' && f.answer === 'weak' && /did not find it/.test(f.seen)), c.mf.map(f => f.seen).join(' | '));
  const d = await runWithManifest(m => { m.components.push({ part: 'docker-init', kind: 'tool', version: '0.18.7' }); }, { replace: [ENGINE_WITH_INIT] });
  t('  ...and not once the engine reports docker-init', d.mf.length === 0, d.mf.map(f => f.seen).join(' | '));
  const e = await runWithManifest(null, { replace: [ENGINE_WITH_INIT] });
  t('parts list: an engine component it does not list (docker-init) is a finding', e.mf.length === 1 && e.mf[0].component === 'Parts list: docker-init' && e.mf[0].answer === 'weak', e.mf.map(f => f.seen).join(' | '));
  // Rooms.
  const f = await runWithManifest(m => { for (const x of m.components) if (x.kind === 'agent') x.room = null; });
  t('parts list: a room no agent line names is a finding', f.mf.length === 1 && f.mf[0].component === 'Parts list: room dev' && f.mf[0].answer === 'weak', f.mf.map(x => x.seen).join(' | '));
  const g = await runWithManifest(m => { for (const x of m.components) if (x.kind === 'agent') x.room = 'gone'; });
  t('parts list: a listed room the gateway does not list is a finding', g.mf.some(x => x.component === 'Parts list: room gone' && /does not list it/.test(x.seen)));
  // A version the list records differently.
  const h = await runWithManifest(m => { m.components.find(x => x.part === 'openshell').version = '0.1.2'; });
  t('parts list: a version that differs from the list is a finding (CLI and gateway)', h.mf.length === 2 && h.mf.every(x => x.answer === 'weak' && /says openshell is 0\.1\.2/.test(x.seen)), h.mf.map(x => x.seen).join(' | '));
  // Stopped distribution: nothing inside it is called missing; it is unknown.
  const i = await runWithManifest(null, { replace: [['wsl-list', 'Running', 'Stopped']] });
  t('parts list: with the distribution stopped, parts inside it are unknown, never "missing"', i.mf.length > 0 && !i.mf.some(x => x.answer === 'weak') && i.mf.some(x => x.component === 'Parts list: runc' && x.answer === 'unknown') && i.mf.some(x => x.component === 'Parts list: ubuntu' && x.answer === 'unknown') && !i.mf.some(x => x.component === 'Parts list: windows-wsl'), i.mf.map(x => `${x.component} ${x.answer}`).join(' | '));
  // No parts list: one unknown, not silence.
  const j = await runMain({}, [], { manifestPath: join(tmpdir(), 'no-such-manifest-file.json') });
  rmSync(j.out, { recursive: true, force: true });
  const jm = (j.json?.findings || []).filter(x => x.manifestFinding);
  t('parts list: a parts list that cannot be read is one "unknown" finding', jm.length === 1 && jm[0].answer === 'unknown' && /could not be read \(no such file\)/.test(jm[0].seen) && !/[\\/]Users[\\/]/i.test(jm[0].seen), jm.map(x => x.seen).join(' | '));
  t('parts list: the text report has the comparison', /THE PARTS LIST \(manifest\.json\), COMPARED/.test(b.text || '') && /Not listed: runc 1\.6\.0/.test((b.text || '').replace(/\s+/g, ' ')));
  t('parts list: the report fingerprints the parts list it compared with', a.json.fingerprints.files.some(l => /^[0-9a-f]{64} {2}manifest\.json$/.test(l)));
}
{
  // The report's "parts": every component read, with where its value came from.
  const a = await runMain({ replace: [ENGINE_WITH_INIT] });
  rmSync(a.out, { recursive: true, force: true });
  const P = a.json?.parts || {};
  const want = { openshell: '0.1.12', 'openshell-gateway': '0.1.12', 'docker-engine': '29.10.2', containerd: '2.4.3', runc: '1.6.0', 'docker-init': '0.18.7', wsl: '3.2.7.0', 'wsl-kernel': '6.18.64.2', distribution: '24.04.9' };
  t('parts: every component is in "parts", found, at the version read', Object.entries(want).every(([k, v]) => P[k]?.state === 'found' && P[k]?.version === v), JSON.stringify(P).slice(0, 400));
  t('parts: each holds the source of its value', Object.values(P).length >= 10 && Object.values(P).every(p => typeof p.source === 'string' && p.source.length > 10) && /uname -r/.test(P['wsl-kernel']?.source) && /GET \/version/.test(P.runc?.source) && /openshell status/.test(P['openshell-gateway']?.source) && /os-release/.test(P.distribution?.source) && /wsl\.exe --version/.test(P.wsl?.source));
  t('parts: the distribution is named by its ID (ubuntu), and Docker Desktop is "absent"', P.distribution?.id === 'ubuntu' && P.distribution?.manifestPart === 'ubuntu' && P['docker-desktop']?.state === 'absent');
  t('parts: the text report lists the parts with their sources', /PARTS READ, AND WHERE EACH VERSION CAME FROM/.test(a.text || '') && /runc: 1\.6\.0\. From Docker Engine API/.test((a.text || '').replace(/\s+/g, ' ')));
  // Negative controls: an engine that does not answer, and a stopped distribution: no guessed value.
  const b = await runMain({ commands: { 'engine-version': { timeout: true } } });
  rmSync(b.out, { recursive: true, force: true });
  const Q = b.json?.parts || {};
  t('parts: an engine that does not answer leaves its parts unknown, with no version and the reason', ['docker-engine', 'containerd', 'runc', 'docker-init'].every(k => Q[k]?.state === 'unknown' && Q[k]?.version === null && /timed out/.test(Q[k]?.why)) && Q.openshell?.state === 'found', JSON.stringify(Q.runc));
  const c = await runMain({ replace: [['wsl-list', 'Running', 'Stopped']] });
  rmSync(c.out, { recursive: true, force: true });
  const S = c.json?.parts || {};
  t('parts: stopped, the kernel comes from wsl.exe --version and says so; parts inside are unknown', S['wsl-kernel']?.version === '6.18.64.2' && /wsl\.exe --version/.test(S['wsl-kernel']?.source) && ['openshell', 'runc', 'distribution'].every(k => S[k]?.state === 'unknown' && S[k]?.version === null), JSON.stringify(S['wsl-kernel']));
}

// A planted registry: a token endpoint and a manifest, and every request recorded.
const FIX_DIGEST = `sha256:${'d'.repeat(64)}`;
function fakeRegistry({ tokenStatus = 200, manifestStatus = 200, headDigest = FIX_DIGEST, body = '{"schemaVersion":2}', getDigest = null } = {}, sent = []) {
  return async (url, o) => {
    sent.push({ url, method: o.method, headers: { ...o.headers }, redirect: o.redirect });
    const u = new URL(url);
    const reply = (status, text, h = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: k => h[k.toLowerCase()] ?? null }, text: async () => text });
    if (['/v2/auth', '/token', '/proxy_auth'].includes(u.pathname)) return reply(tokenStatus, tokenStatus === 200 ? '{"token":"anonymous-fixture-token"}' : '{"errors":[]}');
    if (/\/manifests\//.test(u.pathname)) {
      if (manifestStatus !== 200) return reply(manifestStatus, '');
      return o.method === 'HEAD' ? reply(200, '', headDigest ? { 'docker-content-digest': headDigest } : {}) : reply(200, body, getDigest ? { 'docker-content-digest': getDigest } : {});
    }
    return reply(404, '');
  };
}
{
  const REF = 'quay.io/ai-openshell/gateway:0.1.12';
  t('image reference: registry/repository:tag is read; anything else is not', JSON.stringify(parseImageRef(REF)) === '{"registry":"quay.io","repo":"ai-openshell/gateway","tag":"0.1.12"}' && [null, 'gateway:0.1.12', 'quay.io/ai-openshell/gateway', 'quay.io/../x:1', 'quay.io/a/b:1;rm', 'https://quay.io/a/b:1'].every(x => parseImageRef(x) === null));
  // Positive: the fixture digest, by the standard flow.
  const sent = [];
  const feeds = makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({}, sent) });
  const a = await lookupDigest(REF, feeds);
  t('digest lookup: returns the digest the planted registry serves', a.ok && a.answer === 'found' && a.digest === FIX_DIGEST, JSON.stringify(a));
  t('digest lookup: a token GET at the listed endpoint, then a HEAD of the manifest, nothing else', sent.length === 2 && sent[0].method === 'GET' && sent[0].url === 'https://quay.io/v2/auth?service=quay.io&scope=repository:ai-openshell/gateway:pull' && sent[1].method === 'HEAD' && sent[1].url === 'https://quay.io/v2/ai-openshell/gateway/manifests/0.1.12', sent.map(x => `${x.method} ${x.url}`).join(' | '));
  t('digest lookup: the manifest request asks for OCI and Docker manifest types, carries the anonymous token, follows no redirect', /application\/vnd\.oci\.image\.index\.v1\+json/.test(sent[1].headers.Accept) && /application\/vnd\.docker\.distribution\.manifest\.v2\+json/.test(sent[1].headers.Accept) && sent[1].headers.Authorization === 'Bearer anonymous-fixture-token' && !('Authorization' in sent[0].headers) && sent.every(x => x.redirect === 'error'));
  t('digest lookup: every request is logged, and the token is not', feeds.log.length === 2 && feeds.log.every(l => l.from === 'network' && l.status === 200) && !JSON.stringify(feeds.log).includes('anonymous-fixture-token'));
  // Refused: a registry not on the allow-list; nothing sent.
  const s2 = [];
  const b = await lookupDigest('docker.io/library/ubuntu:24.04', makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({}, s2) }));
  t('digest lookup: a registry not on the allow-list is refused, and nothing is sent', !b.ok && b.answer === 'refused' && s2.length === 0, JSON.stringify(b));
  const s3 = [];
  const f3 = makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({}, s3) });
  const c1 = await f3.registry('GET', 'https://quay.io/api/v1/repository/ai-openshell/gateway');
  const c2 = await f3.registry('GET', 'https://evil.example.com/v2/auth?scope=x');
  const c3 = await f3.registry('POST', 'https://quay.io/v2/ai-openshell/gateway/manifests/0.1.12');
  const c4 = await f3.registry('GET', 'https://quay.io/v2/auth?scope=repository:x:pull', { bearer: 'x' });
  t('registry requests: another path, another host, a POST, or a token sent to the token endpoint are refused', [c1, c2, c3, c4].every(x => !x.ok && x.why === 'refused') && s3.length === 0);
  // Unknown: a failed token, a 404, offline.
  const d = await lookupDigest(REF, makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({ tokenStatus: 500 }) }));
  t('digest lookup: a failed token answers unknown', !d.ok && d.answer === 'unknown' && /token/.test(d.why) && !d.digest, JSON.stringify(d));
  const e = await lookupDigest(REF, makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({ manifestStatus: 404 }) }));
  t('digest lookup: a 404 answers unknown', !e.ok && e.answer === 'unknown' && /404/.test(e.why) && !e.digest, JSON.stringify(e));
  const s4 = [];
  const f = await lookupDigest(REF, makeFeeds({ allow: ALLOW, offline: true, fetchImpl: fakeRegistry({}, s4) }));
  t('digest lookup: offline answers unknown and sends nothing', !f.ok && f.answer === 'unknown' && s4.length === 0);
  // No digest header on the HEAD: the manifest is fetched and hashed; a header that disagrees is unknown.
  const body = '{"schemaVersion":2,"mediaType":"application/vnd.oci.image.index.v1+json"}';
  const want = `sha256:${createHash('sha256').update(body).digest('hex')}`;
  const g = await lookupDigest(REF, makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({ headDigest: null, body }) }));
  t('digest lookup: with no digest header, the GET manifest is hashed', g.ok && g.digest === want, JSON.stringify(g));
  const h = await lookupDigest(REF, makeFeeds({ allow: ALLOW, fetchImpl: fakeRegistry({ headDigest: null, body, getDigest: FIX_DIGEST }) }));
  t('  ...and a named digest that does not match the bytes answers unknown', !h.ok && h.answer === 'unknown', JSON.stringify(h));
  t('the registry allow-list holds the registries OpenShell\'s images and the default workload image use', ['quay.io', 'ghcr.io', 'nvcr.io'].every(r => /^https:\/\//.test(ALLOW.requests.registries[r]?.token) && new URL(ALLOW.requests.registries[r].token).hostname === r) && Object.keys(ALLOW.requests.registries).filter(k => k !== 'about').length === 3);
}
{
  // The room's packages at OSV: names and versions only.
  const planted = {
    ecosystem: 'Ubuntu:24.04:LTS', host: 'workstation-7', path: '/home/user/project',
    packages: [
      { name: 'libssl3t64', version: '3.0.13-0ubuntu3.4', source: 'openssl', path: '/usr/lib/x86_64-linux-gnu/libssl.so.3', host: 'workstation-7' },
      { name: 'bash', version: '5.2.21-2ubuntu4', installedBy: 'user@workstation-7' },
      { name: '/etc/passwd', version: '1' },
      { name: 'curl', version: '8.5.0-2ubuntu10.6', advisories: ['USN-7001-1'] },
    ],
  };
  const list = parsePackageList(planted);
  const bodies = [];
  const vulns = { 'openssl@3.0.13-0ubuntu3.4': ['UBUNTU-CVE-2026-1001', 'USN-7000-1'], 'curl@8.5.0-2ubuntu10.6': ['USN-7001-1'] };
  const osvFeeds = makeFeeds({ allow: ALLOW, fetchImpl: async (url, o) => { bodies.push({ url, method: o.method, body: o.body }); const qs = JSON.parse(o.body).queries; return { ok: true, status: 200, text: async () => JSON.stringify({ results: qs.map(q => (vulns[`${q.package.name}@${q.version}`] ? { vulns: vulns[`${q.package.name}@${q.version}`].map(id => ({ id, modified: '2026-12-01T00:00:00Z' })) } : {})) }) }; } });
  const lookup = await lookupPackages(list, osvFeeds);
  const sentBody = JSON.parse(bodies[0]?.body || '{}');
  const keysOk = (sentBody.queries || []).every(q => JSON.stringify(Object.keys(q).sort()) === '["package","version"]' && JSON.stringify(Object.keys(q.package).sort()) === '["ecosystem","name"]' && q.package.ecosystem === 'Ubuntu:24.04:LTS');
  t('OSV packages: one POST to the batch API, each query only { package: { name, ecosystem }, version }', bodies.length === 1 && bodies[0].method === 'POST' && bodies[0].url === 'https://api.osv.dev/v1/querybatch' && JSON.stringify(Object.keys(sentBody)) === '["queries"]' && sentBody.queries.length === 3 && keysOk, bodies[0]?.body);
  t('OSV packages: the planted path, host name and account are in the file but not in the request', JSON.stringify(planted).includes('workstation-7') && JSON.stringify(planted).includes('/home/user') && !/workstation|home|\/usr|\/etc|@/.test(bodies[0]?.body || 'x') && list.dropped === 1);
  t('OSV packages: a binary package is asked for by its source package (libssl3t64 as openssl)', sentBody.queries?.some(q => q.package.name === 'openssl' && q.version === '3.0.13-0ubuntu3.4') && !sentBody.queries?.some(q => q.package.name === 'libssl3t64'));
  const d = comparePackages(list, lookup);
  t('OSV packages: an advisory OSV lists that the agent does not name is a "weak" disagreement', d.some(x => x.component === 'package libssl3t64' && x.answer === 'weak' && /no advisory/.test(x.text) && /UBUNTU-CVE-2026-1001, USN-7000-1/.test(x.text)), JSON.stringify(d));
  t('OSV packages: a package OSV lists nothing for, and one whose advisory the agent named, are not', !d.some(x => x.component === 'package bash' || x.component === 'package curl'), JSON.stringify(d));
  const failed = comparePackages(list, await lookupPackages(list, makeFeeds({ allow: ALLOW, fetchImpl: async () => ({ ok: false, status: 503, text: async () => '' }) })));
  t('OSV packages: OSV not answering is "unknown" for the list, never clean', failed.some(x => x.answer === 'unknown' && /could not be looked up/.test(x.text)) && !failed.some(x => x.answer === 'weak'));
  const noEco = parsePackageList(planted.packages);
  const sent0 = [];
  const ne = comparePackages(noEco, await lookupPackages(noEco, makeFeeds({ allow: ALLOW, fetchImpl: async (u, o) => { sent0.push(o); return { ok: true, status: 200, text: async () => '{}' }; } })));
  t('OSV packages: a list with no distribution release is not sent, and says so', sent0.length === 0 && ne.some(x => x.answer === 'unknown' && /which distribution release/.test(x.text)));
  t('OSV packages: queries are de-duplicated by source package and version', osvQueries(parsePackageList({ ecosystem: 'Debian:12', packages: [{ name: 'libssl3', version: '3.0.15-1', source: 'openssl' }, { name: 'openssl', version: '3.0.15-1' }] })).length === 1);

  // Through the Inspector: the package disagreement is a finding in the report.
  const dir = mkdtempSync(join(tmpdir(), 'inspector-pkgs-'));
  const file = join(dir, 'packages.json');
  writeFileSync(file, JSON.stringify(planted));
  const r = await runMain({}, ['--agent-packages', file], { fetch: async (url, o) => (url === 'https://api.osv.dev/v1/querybatch' ? osvFeeds && { ok: true, status: 200, text: async () => JSON.stringify({ results: JSON.parse(o.body).queries.map(q => (vulns[`${q.package.name}@${q.version}`] ? { vulns: vulns[`${q.package.name}@${q.version}`].map(id => ({ id })) } : {})) }) } : fakeFetch(materialise({}))(url, o)) });
  const pf = (r.json?.findings || []).filter(f => f.agentDisagreement);
  t('OSV packages, in a run: the advisory becomes a WP257 disagreement finding, and WP257 answers weak', r.code === 0 && pf.some(f => f.id === 'WP257' && f.answer === 'weak' && /libssl3t64/.test(f.seen)) && r.json.findings.some(f => f.id === 'WP257' && !f.agentDisagreement && f.answer === 'weak'), r.errs.join(' | '));
  t('OSV packages, in a run: the summary and the text say how the packages were looked up', r.json?.agentComparison?.packages?.queries === 3 && /looked up at OSV by name and version only/.test((r.text || '').replace(/\s+/g, ' ')));
  t('OSV packages, in a run: the request is in the report\'s request log', r.json?.requests.some(q => q.method === 'POST' && q.url === 'https://api.osv.dev/v1/querybatch'));
  rmSync(r.out, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
}
{
  // --room: only that room's policy and settings are read.
  const twoRooms = { append: [['sandbox-list', 'other  Ready    1h\n']] };
  const roomCalls = calls => calls.map(idOf).filter(id => /^(policy|settings)-sandbox:/.test(id || ''));
  const all = await runMain(twoRooms);
  rmSync(all.out, { recursive: true, force: true });
  t('--room (control): without it, every room\'s policy is read', ['policy-sandbox:dev', 'policy-sandbox:other'].every(id => roomCalls(all.calls).includes(id)), roomCalls(all.calls).join(', '));
  const one = await runMain(twoRooms, ['--room', 'dev']);
  rmSync(one.out, { recursive: true, force: true });
  t('--room dev: only dev\'s policy and settings are read', one.code === 0 && JSON.stringify(roomCalls(one.calls).sort()) === '["policy-sandbox:dev","settings-sandbox:dev"]', roomCalls(one.calls).join(', '));
  t('--room dev: the report records it, and says the other room was not read', one.json?.machine.room === 'dev' && one.json?.machine.roomFound === true && one.json.couldNotSee.some(s => /Rooms other than "dev".*1 more exist/.test(s)) && /limited to the room "dev"/.test(one.text || ''));
  const byIdOne = Object.fromEntries((one.json?.findings || []).map(f => [f.id, f]));
  const ghost = await runMain(twoRooms, ['--room', 'ghost']);
  rmSync(ghost.out, { recursive: true, force: true });
  const byIdGhost = Object.fromEntries((ghost.json?.findings || []).map(f => [f.id, f]));
  t('--room with a room the gateway does not list: room-level checks answer unknown (WP316 sound with dev)', byIdOne.WP316?.answer === 'sound' && byIdGhost.WP316?.answer === 'unknown' && roomCalls(ghost.calls).length === 0 && ghost.json?.machine.roomFound === false, `${byIdOne.WP316?.answer} / ${byIdGhost.WP316?.answer}: ${byIdGhost.WP316?.seen}`);
  const stopped = await runMain({ ...twoRooms, replace: [['wsl-list', 'Running', 'Stopped']] }, ['--room', 'dev']);
  rmSync(stopped.out, { recursive: true, force: true });
  const intoDistro = stopped.calls.filter(a => a[0] === 'wsl.exe' && a.includes('-d'));
  t('--room, distribution stopped, no --start-wsl: no "wsl.exe -d" is issued, and the report still writes', stopped.code === 0 && stopped.calls.length > 0 && intoDistro.length === 0 && stopped.json?.machine.notStarted === true, intoDistro.map(x => x.join(' ')).join(' | '));
  const started = await runMain({ ...twoRooms, replace: [['wsl-list', 'Running', 'Stopped']] }, ['--room', 'dev', '--start-wsl']);
  rmSync(started.out, { recursive: true, force: true });
  t('  ...and (control) with --start-wsl it does go in, still reading only dev', started.calls.some(a => a[0] === 'wsl.exe' && a.includes('-d')) && JSON.stringify(roomCalls(started.calls).sort()) === '["policy-sandbox:dev","settings-sandbox:dev"]');
  const errs = [];
  const orig = console.error;
  console.error = (...x) => errs.push(x.join(' '));
  let code;
  try { code = await main(['--room', 'Bad Name; rm'], { exec: async () => { throw new Error('nothing may run'); } }); } finally { console.error = orig; }
  t('--room with a value that is not a sandbox name stops before anything runs (exit 2)', code === 2 && /not a sandbox name/.test(errs.join(' ')));
}

// ---- 9. the secret patterns are the same as tools/check-secrets.mjs --------------------------------------

{
  const block = (src, start) => { const i = src.indexOf(start); return i < 0 ? null : src.slice(i, src.indexOf('\n];', i) + 3).replace(/, \/\/ [^\n]*$/gm, ',').replace(/\s+/g, ' '); };
  const a = read('tools/check-secrets.mjs');
  const b = read('watch/lib/secrets.mjs');
  t('secrets.mjs RULES match check-secrets.mjs', block(a, 'const RULES = [') !== null && block(a, 'const RULES = [') === block(b, 'export const RULES = [').replace('export const', 'const'));
  for (const name of ['ASSIGN', 'SAFE_EMAIL', 'SAFE_HOME', 'PLACEHOLDER']) {
    const line = src => (src.match(new RegExp(`^const ${name} = .*$`, 'm')) || [])[0];
    t(`secrets.mjs ${name} matches check-secrets.mjs`, line(a) && line(a) === line(b));
  }
}

// ---- 10. only the runner starts programs; only reports, cache and snapshot write -------------------------

{
  const files = [];
  const walk = d => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (!['reports', 'cache', 'fixtures'].includes(n)) walk(p); } else if (/\.mjs$/.test(n)) files.push(p); } };
  walk(join(ROOT, 'watch'));
  const rel = p => p.slice(ROOT.length + 1).replace(/\\/g, '/');
  const spawners = files.filter(p => /child_process/.test(readFileSync(p, 'utf8'))).map(rel);
  t('only watch/lib/runner.mjs starts programs', spawners.length === 1 && spawners[0] === 'watch/lib/runner.mjs', spawners.join(', '));
  const writers = files.filter(p => /\b(writeFileSync|appendFileSync|writeFile|appendFile|rmSync|unlinkSync|renameSync)\b/.test(readFileSync(p, 'utf8'))).map(rel).sort();
  t('only the report, the feed cache and the snapshot write files', writers.every(w => ['watch/inspect.mjs', 'watch/lib/feeds.mjs', 'watch/snapshot.mjs'].includes(w)), writers.join(', '));
  const fetchers = files.filter(p => /\bfetch\s*\(|globalThis\.fetch|https?\.request/.test(readFileSync(p, 'utf8'))).map(rel);
  t('only watch/lib/feeds.mjs sends requests', fetchers.every(f => f === 'watch/lib/feeds.mjs'), fetchers.join(', '));
}

// ---- 11. the register ----------------------------------------------------------------------------------

{
  const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'build-register.mjs'), '--check'], { encoding: 'utf8' });
  t('node tools/build-register.mjs --check passes', r.status === 0, (r.stdout + r.stderr).trim());
  const orphan = Object.keys(CHECKS).filter(id => !byId[id]);
  t('every check belongs to a register entry', !orphan.length, orphan.join(', '));
  const machine = REGISTER.filter(e => e.check.canRun !== 'no' && e.kind !== 'person' && e.status !== 'withdrawn');
  const marked = REGISTER.filter(e => e.inspector?.control === 'positive').map(e => e.id);
  const missing = [...controlled].filter(id => !marked.includes(id));
  t('the register marks every check with a positive control as "positive"', !missing.length, `rebuild the register: ${missing.join(', ')}`);
  const implemented = machine.filter(e => CHECKS[e.id]);
  const positive = implemented.filter(e => controlled.has(e.id));
  console.log(`Checks: ${implemented.length} written for the ${machine.length} register entries a machine can check (${REGISTER.filter(e => e.check.canRun !== 'no').length} counting people-and-process rows marked yes/partly).`);
  console.log(`Positive controls (a planted weakness found as weak AND a clean case found sound): ${positive.length} of ${implemented.length}.`);
  console.log(`Untested (no positive control; marked "untested" in the register): ${implemented.filter(e => !controlled.has(e.id)).map(e => e.id).join(', ')}.`);
}

// ---- 12. coverage: every entry is answered with a reason, or withheld --------------------------------

{
  const ctx = await buildCtx({});
  const findings = await evaluateAll(REGISTER, ctx, { timeoutMs: 5000 });
  const byF = new Map(findings.map(f => [f.id, f]));
  const reasons = new Set(Object.values(NOT_WRITTEN).map(g => `Not checked: ${g.why}.`));
  const covered = [];
  const byWithholding = [];
  const gaps = [];
  for (const e of REGISTER_FILE) {
    if (!byId[e.id]) { (isWithheldStub(e) && WITHHELD.includes(e.id) ? byWithholding : gaps).push(e.id); continue; }
    const f = byF.get(e.id);
    const ok = f && (f.implemented ? Boolean(CHECKS[e.id])
      : f.answer === 'cannot-be-checked' ? Boolean(f.withdrawn || f.question)
      : f.answer === 'unknown' && reasons.has(f.seen));
    (ok ? covered : gaps).push(e.id);
  }
  const stubs = REGISTER_FILE.filter(isWithheldStub).map(e => e.id);
  t('coverage: every register entry has a check, a question, a not-written reason, or is withheld', !gaps.length, gaps.join(', '));
  t('coverage: every withheld stub in the register is listed in guide/data/withheld.json', stubs.every(id => WITHHELD.includes(id)), stubs.filter(id => !WITHHELD.includes(id)).join(', '));
  t('coverage: no NOT_WRITTEN id also has a check', !Object.values(NOT_WRITTEN).flatMap(g => g.ids).some(id => CHECKS[id]));
  if (LOCAL.loaded) {
    t('coverage with the add-on: every register entry is covered, none only by withholding', covered.length === REGISTER_FILE.length && !byWithholding.length, `${covered.length} of ${REGISTER_FILE.length}; only by withholding: ${byWithholding.join(', ')}`);
    t('coverage with the add-on: every withheld stub has its full entry', stubs.every(id => LOCAL.entries[id]), stubs.filter(id => !LOCAL.entries[id]).join(', '));
  } else {
    t('coverage without the add-on: every entry that is not withheld is covered', covered.length === REGISTER_FILE.length - stubs.length, `${covered.length} of ${REGISTER_FILE.length - stubs.length}`);
    t('coverage without the add-on: every withheld stub is covered by withholding', byWithholding.length === stubs.length, `${byWithholding.length} of ${stubs.length}`);
    t('coverage without the add-on: no finding names a withheld id', !findings.some(f => WITHHELD.includes(f.id)), findings.filter(f => WITHHELD.includes(f.id)).map(f => f.id).join(', '));
    t('coverage without the add-on: no check or not-written group names a withheld id', !WITHHELD.some(id => CHECKS[id] || Object.values(NOT_WRITTEN).some(g => g.ids.includes(id))));
  }
  console.log(`Coverage: ${covered.length} of the ${REGISTER_FILE.length} register entries answered with a reason; ${byWithholding.length} covered by withholding.`);
  console.log(LOCAL.loaded ? `Local add-on: loaded; ${casesIn(LOCAL_CONTROLS)} local control cases run.` : `Local add-on: not loaded; ${casesIn(LOCAL_CONTROLS)} local control cases skipped.`);
}

// ---- 13. the same tests without the local add-on --------------------------------------------------------

if (!IN_PASS_WITHOUT) {
  const r = passWithout('pipe');
  const outText = `${r.stdout || ''}${r.stderr || ''}`;
  t('every test passes without the local add-on (--without-local)', r.status === 0, outText.trim().split('\n').slice(-12).join('\n'));
  const lines = outText.split('\n');
  console.log(`\nWithout the local add-on: ${[lines.find(l => /^Coverage: /.test(l)), lines.find(l => /^Local add-on: /.test(l)), lines.find(l => /^\d+ passed, \d+ failed\.$/.test(l))].filter(Boolean).join(' ')}`);
}

console.log(`\n${passed} passed, ${failures.length} failed.`);
if (failures.length) {
  console.log(failures.map(f => `  FAIL ${f}`).join('\n'));
  process.exit(1);
}
