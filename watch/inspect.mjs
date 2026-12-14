#!/usr/bin/env node
// The Inspector: an independent, read-only look at an OpenShell setup, run on the owner's own
// machine, outside any sandbox. It reads register/weak-points.json, runs one check per entry a
// machine can check, and writes watch/reports/<date>.json and .txt. See watch/README.md.
//
//   node watch/inspect.mjs                      run, asking the advisory feeds live
//   node watch/inspect.mjs --offline            use the saved copy in watch/cache/ only
//   node watch/inspect.mjs --agent-report f.json   compare with an agent's self-check
//                                               ([{ "component": "runc", "version": "1.5.2" }, ...])
//   --distro <name>   the WSL distribution (default: the default one)
//   --start-wsl       if the distribution is stopped, start it (by running the first read inside
//                     it). Without this flag a stopped distribution is left alone and every
//                     check that needs it answers "unknown". Starting it starts OpenShell's
//                     gateway, which rewrites its client certificate files; the report says so.
//   --room <name>     limit the room-level checks to that one sandbox (Upkeep's "inspect
//                     afterwards" step). Still never starts a stopped distribution without --start-wsl.
//   --agent-packages f.json   the room's package list from Upkeep's self-check (packages.json):
//                     looked up at OSV by name and version only; an advisory the agent does not
//                     name becomes a finding
//   --manifest <file> the parts list to compare with (default: upkeep/manifest.json)
//   --out <dir>       where reports go (default: watch/reports)
//
// Exit codes: 0 written; 2 bad arguments; 3 refused to write (the report tripped the secret
// scan); 4 could not start (allow-list or register problem).

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { join, dirname, relative, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAllowList, makeRunner } from './lib/runner.mjs';
import { makeFeeds } from './lib/feeds.mjs';
import { gather, makeRedactor } from './lib/gather.mjs';
import { evaluateAll } from './lib/evaluate.mjs';
import { CHECKS, REGISTER_VERSION, LOCAL, withLocal } from './lib/local.mjs';
import { buildJson, buildText, counts } from './lib/report.mjs';
import { scanText } from './lib/secrets.mjs';
import { compareAgent, readAgentReport } from './lib/agent.mjs';
import { openshellVersion, files } from './lib/facts.mjs';
import { readParts, readRooms, readManifestFile, compareManifest } from './lib/parts.mjs';
import { readPackageList, lookupPackages, comparePackages, packageSummary } from './lib/packages.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const sha = b => createHash('sha256').update(b).digest('hex');

// Every file in watch/ except what a run writes (reports, cache, the fingerprint log), and the
// local add-on's files when it is loaded (watch/lib/local.mjs), since they change what is checked.
export function codeFingerprint(dir = HERE, extra = []) {
  const filesHashed = {};
  const walk = d => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const rel = relative(dir, p).replace(/\\/g, '/');
      if (/^(reports|cache)(\/|$)/.test(rel) || rel === 'fingerprints.txt') continue;
      if (statSync(p).isDirectory()) walk(p);
      else filesHashed[`watch/${rel}`] = sha(readFileSync(p));
    }
  };
  walk(dir);
  for (const p of extra) filesHashed[relative(ROOT, p).replace(/\\/g, '/')] = sha(readFileSync(p));
  const code = sha(Object.entries(filesHashed).map(([k, v]) => `${v}  ${k}`).join('\n'));
  return { code, files: filesHashed };
}

export function previousRuns(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split(/\r?\n/).map(l => (/^(\d{4}-\d{2}-\d{2}T\S+)\s/.exec(l) || [])[1]).filter(Boolean);
}

const localStamp = d => {
  const off = -d.getTimezoneOffset();
  const pad = n => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${off >= 0 ? '+' : '-'}${pad(off / 60)}:${pad(off % 60)}`;
};

function couldNotSee(ctx, findings) {
  const s = [];
  s.push('The contents of key, certificate and token files: by rule only their names, modes, owners and times were read, so nothing inside them (such as a certificate\'s end date) is known.');
  if (ctx.meta.notStarted) s.push(`Everything inside the Linux distribution: it was ${String(ctx.meta.distroStateBefore).toLowerCase()}, and the Inspector does not start it unless given --start-wsl. OpenShell, its gateway, its files and the container engine were not read; only the Windows side (WSL's own version and kernel, Docker Desktop) and the public advisory sources were.`);
  if (ctx.meta.startedByInspector) s.push('The state inside the distribution before the Inspector started it: nothing inside it can be read from Windows without starting it, so no before-state could be captured.');
  if (ctx.meta.room) s.push(ctx.meta.roomFound === false ? `The room "${ctx.meta.room}" named with --room: the gateway does not list it, so no room-level check could read it.` : `Rooms other than "${ctx.meta.room}" (named with --room)${ctx.meta.otherRooms ? `: ${ctx.meta.otherRooms} more exist` : ''}: their policies and settings were not read this run.`);
  if (ctx.results['sandbox-list']?.ok && !Object.keys(ctx.sandboxes).length) s.push('No sandbox was running and no global policy is set, so no sandbox policy, image, mount, limit or setting was read. Every policy check says "unknown" until a sandbox exists.');
  const failed = Object.entries(ctx.results).filter(([id, r]) => !r.ok && !['policy-global', 'snap-openshell', 'desktop-version', 'profile-vars', 'repo-stat', 'gateway-env-keys', 'gateway-env-values', 'gateway-toml-keys', 'gateway-toml-values'].includes(id));
  for (const [id, r] of failed) s.push(`The command "${id}" ${r.why}${r.detail ? `: ${r.detail}` : ''}.`);
  for (const l of ctx.feeds.log.filter(x => x.error || (x.status && x.status >= 400))) s.push(`The source ${l.url} did not answer (${l.error || `HTTP ${l.status}`}).`);
  s.push('Whether any flaw "in the stated range" of an advisory can actually be reached on this machine: only version numbers were compared.');
  s.push('Which security fixes lie between the installed WSL kernel and newer ones: no list of them is published (VS36, VS99); "not known" is not "none".');
  s.push('Variables set by hand in an open terminal: only shell profile files and gateway.env were read.');
  s.push('Docker Desktop beyond its installed version: its own distribution was not started or read.');
  const people = findings.filter(f => f.answer === 'cannot-be-checked' && !f.withdrawn).length;
  s.push(`People and process: ${people} entries are questions for you, listed above.`);
  const nw = findings.filter(f => f.answer === 'unknown' && !f.implemented).length;
  s.push(`${nw} register entries a machine could check have no check that can answer them here (listed under UNKNOWN).`);
  s.push('Anything changed and changed back between two runs.');
  s.push('Weak points the register does not list: see "What this register cannot see" in tasks/audit_v12/WP.md.');
  return s;
}

export async function main(argv, deps = {}) {
  const opt = { offline: false, agent: null, packages: null, room: null, distro: null, manifest: deps.manifestPath || join(ROOT, 'upkeep', 'manifest.json'), out: join(HERE, 'reports'), fingerprints: join(HERE, 'fingerprints.txt') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--offline') opt.offline = true;
    else if (a === '--agent-report') opt.agent = argv[++i];
    else if (a === '--distro') opt.distro = argv[++i];
    else if (a === '--start-wsl') opt.startWsl = true;
    else if (a === '--room') {
      opt.room = argv[++i];
      if (typeof opt.room !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(opt.room)) { console.error('--room: not a sandbox name (lower-case letters, digits and "-")'); return 2; }
    }
    else if (a === '--agent-packages') opt.packages = argv[++i];
    else if (a === '--manifest') opt.manifest = resolve(argv[++i]);
    else if (a === '--out') opt.out = resolve(argv[++i]);
    else if (a === '--fingerprints') opt.fingerprints = resolve(argv[++i]);
    else { console.error(`unknown argument: ${a}`); return 2; }
  }
  const log = deps.log || console.log;
  let allow;
  let register;
  try {
    allow = loadAllowList(deps.allow || join(HERE, 'commands.json'));
    register = withLocal(JSON.parse(readFileSync(deps.registerPath || join(ROOT, 'register', 'weak-points.json'), 'utf8')));
  } catch (e) { console.error(`Cannot start: ${e.message}`); return 4; }
  const registerSha = sha(readFileSync(deps.registerPath || join(ROOT, 'register', 'weak-points.json')));
  const fp = codeFingerprint(deps.codeDir || HERE, LOCAL.files);

  const now = deps.now ? deps.now() : new Date();
  const when = localStamp(now);
  const runner = makeRunner({ allow, exec: deps.exec, timeoutMs: deps.timeoutMs || 30000 });
  const feeds = makeFeeds({ allow, offline: opt.offline, cacheDir: deps.cacheDir || join(HERE, 'cache'), fetchImpl: deps.fetch });
  const repoWsl = /^[A-Za-z]:/.test(ROOT) ? `/mnt/${ROOT[0].toLowerCase()}${ROOT.slice(2).replace(/\\/g, '/')}/watch` : undefined;
  const g = await gather(runner, { distro: opt.distro, repoWsl: deps.repoWsl ?? repoWsl, winUser: deps.winUser, wait: deps.wait, startWsl: opt.startWsl, now: deps.now, room: opt.room });
  // Started by this run: which files changed since the start, by modification time only.
  if (g.meta.startedByInspector) {
    try {
      const since = g.meta.startedAt / 1000 - 2;
      g.meta.changedSinceStart = Object.values(files({ results: g.results, meta: g.meta })).filter(f => Number(f.mtime) >= since).map(f => f.path).sort();
    } catch { g.meta.changedSinceStart = null; }
  }

  const ctx = {
    results: g.results, sandboxes: g.sandboxes, meta: g.meta, feeds, offline: opt.offline, now: now.toISOString(),
    inspector: {
      reportDir: relative(ROOT, opt.out).replace(/\\/g, '/') || '.',
      reportsIgnored: existsSync(join(ROOT, '.gitignore')) && /^\/?watch\/reports\/?$/m.test(readFileSync(join(ROOT, '.gitignore'), 'utf8')),
      previousRuns: previousRuns(opt.fingerprints),
    },
  };
  // The reports folder's full path, for the cloud-sync test, without naming the account.
  ctx.inspector.reportDir = (deps.reportDirLabel ?? opt.out).replace(/\\/g, '/').replace(/^([A-Za-z]:\/Users\/)[^/]+/i, '$1<you>');
  if (opt.agent) {
    try { ctx.agentReport = compareAgent(readAgentReport(opt.agent), ctx); } catch (e) { console.error(`--agent-report: ${e.message}`); return 2; }
  }
  // The room's own packages, looked up at OSV by name and version only.
  if (opt.packages) {
    let list;
    try { list = readPackageList(opt.packages); } catch (e) { console.error(`--agent-packages: ${e.message}`); return 2; }
    const lookup = await lookupPackages(list, feeds);
    ctx.agentReport ||= { items: 0, disagreements: [] };
    ctx.agentReport.disagreements.push(...comparePackages(list, lookup));
    ctx.agentReport.packages = packageSummary(list, lookup);
  }

  // Every part read, with where each value came from; and the parts list compared with it.
  const parts = readParts(ctx);
  let manifestCmp;
  const manifestRel = relative(ROOT, opt.manifest).replace(/\\/g, '/');
  const manifestLabel = /^\.\.(\/|$)/.test(manifestRel) || /^[A-Za-z]:/.test(manifestRel) ? basename(opt.manifest) : manifestRel;
  try {
    const lines = readManifestFile(opt.manifest);
    manifestCmp = { file: manifestLabel, lines: lines.length, items: compareManifest(lines, parts, readRooms(ctx)) };
  } catch (e) {
    manifestCmp = { file: manifestLabel, lines: 0, items: [{ part: 'parts list', kind: 'unknown', answer: 'unknown', text: `The parts list ${manifestLabel} could not be read (${e.code === 'ENOENT' ? 'no such file' : e instanceof SyntaxError ? 'not valid JSON' : String(e.message).split('\n')[0].slice(0, 120)}), so no part could be compared with it.` }] };
  }
  const findings = await evaluateAll(register, ctx, { timeoutMs: deps.checkTimeoutMs || 60000 });
  if (ctx.agentReport) {
    for (const d of ctx.agentReport.disagreements) {
      findings.push({ id: 'WP257', stage: 7, stageName: 'Change', component: `Agent self-check: ${d.component}`, kind: 'process', answer: d.answer, seen: d.text, means: 'The agent\'s own check and the Inspector disagree. Trust neither until the difference is explained; a hijacked agent may hide a part or a version.', fix: d.fix || 'Read the version yourself on the machine, and find out why the agent reported something else.', serious: 1, family: 'agent', implemented: true, agentDisagreement: true });
    }
  }
  const wp261 = register.find(e => e.id === 'WP261');
  for (const m of manifestCmp.items) {
    findings.push({ id: 'WP261', stage: wp261?.stage ?? 7, stageName: wp261?.stageName ?? 'Change', component: `Parts list: ${m.part}`, kind: 'process', answer: m.answer, seen: m.text,
      means: m.kind === 'unlisted' ? 'Something runs that the parts list (the record Upkeep changes and you approve) does not show; nobody is watching it for updates.' : m.kind === 'missing' ? 'The parts list records a part the machine does not have; Upkeep would propose changes to something that is not there, or the part was removed without a record.' : m.kind === 'differs' ? 'The parts list and the machine disagree; either it changed outside Upkeep or the list is out of date. Trust neither until the difference is explained.' : undefined,
      fix: m.answer === 'weak' ? 'Read the part on the machine yourself; then correct the parts list in a reviewed change (git history is the record), or find out what changed the machine.' : g.meta.notStarted ? 'Run the Inspector again with the distribution running (or --start-wsl) to read the part.' : 'Read the part on the machine yourself; the Inspector could not.',
      serious: 2, family: 'manifest', implemented: true, manifestFinding: true });
  }
  let installed = null;
  try { installed = openshellVersion(ctx); } catch { /* reported as unknown in the findings */ }
  const implemented = register.filter(e => e.check.canRun !== 'no' && CHECKS[e.id]).length;
  const controls = register.filter(e => e.inspector?.control === 'positive').length;
  const j = buildJson({
    when, findings, meta: g.meta, registerVersion: REGISTER_VERSION, installed,
    parts, manifest: manifestCmp,
    requests: feeds.log.map(({ method, url, from, status, error }) => ({ method, url, from, status, error })),
    commandLog: runner.log.map(({ id, result }) => ({ id, result })),
    // One "hash  path" string per file (a "name": hash pair would look like a secret to the scan).
    fingerprints: { code: fp.code, register: registerSha, files: [...Object.entries(fp.files), ['register/weak-points.json', registerSha], ...(existsSync(opt.manifest) ? [[manifestCmp.file, sha(readFileSync(opt.manifest))]] : [])].map(([k, v]) => `${v}  ${k}`) },
    couldNotSee: couldNotSee(ctx, findings), agent: ctx.agentReport ? { items: ctx.agentReport.items, disagreements: ctx.agentReport.disagreements, packages: ctx.agentReport.packages } : null,
    implemented, controls,
  });

  // Last safety: redact the account once more, then refuse anything that looks like a secret.
  const red = makeRedactor({ winUser: deps.winUser ?? process.env.USERNAME });
  const jsonText = red(JSON.stringify(j, null, 1)) + '\n';
  const text = red(buildText(j));
  const hits = [...scanText(jsonText, deps.markers).map(h => `JSON ${h}`), ...scanText(text, deps.markers).map(h => `text ${h}`)];
  if (hits.length) {
    console.error(`Refused to write the report: it tripped the secret scan (${hits.length}):\n  ${hits.slice(0, 20).join('\n  ')}`);
    return 3;
  }
  mkdirSync(opt.out, { recursive: true });
  const day = when.slice(0, 10);
  let base = day;
  for (let n = 2; existsSync(join(opt.out, `${base}.json`)); n++) base = `${day}-${n}`;
  writeFileSync(join(opt.out, `${base}.json`), jsonText);
  writeFileSync(join(opt.out, `${base}.txt`), text);
  const line = `${when}  report=${sha(jsonText)}  text=${sha(text)}  code=${fp.code}  register=${registerSha}  file=${base}.json\n`;
  appendFileSync(opt.fingerprints, line);
  const c = counts(findings);
  log(`Wrote ${relative(ROOT, join(opt.out, base + '.json'))} and .txt: ${c.weak} weak, ${c.unknown} unknown, ${c['cannot-be-checked']} cannot be checked, ${c.sound} sound. ` +
    `Distribution ${g.meta.distro || '(none)'} was ${(g.meta.distroStateBefore || 'not found').toLowerCase()}${g.meta.startedByInspector ? ' and was started by this run (--start-wsl)' : g.meta.notStarted ? ' and was left stopped: everything inside it is unknown (see --start-wsl)' : ''}. ` +
    `${feeds.log.filter(l => l.from === 'network').length} outgoing requests. Fingerprint appended to ${relative(ROOT, opt.fingerprints).replace(/\\/g, '/')}.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e.stack || e); process.exit(1); });
}
