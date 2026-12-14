#!/usr/bin/env node
// Tests for Upkeep (upkeep/). Everything runs against planted fixtures (upkeep/test/fixtures/) with a
// fake command runner, a fake Inspector and fake disk answers, in a scratch folder
// (upkeep/.test-tmp/, git-ignored, removed at the end). Nothing here runs a real command, starts
// WSL, runs OpenShell or sends a request.
//
// Each control is also shown to FAIL when the control is removed: the test copies upkeep's code into
// the scratch folder, removes that one control by an exact text edit, loads the copy, and runs the
// same test against it; the test must then fail.
//
//   node tools/check-upkeep.mjs                  passed / failed
//   node tools/check-upkeep.mjs --verbose        every test name
//   node tools/check-upkeep.mjs --show-screen    also print the approval screen for a simulated runc proposal

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { makeFeeds } from '../watch/lib/feeds.mjs';
import { lookupDigest } from '../watch/lib/registry.mjs';
import { parsePackageList } from '../watch/lib/packages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UP = join(ROOT, 'upkeep');
const TMP = join(UP, '.test-tmp');
const VERBOSE = process.argv.includes('--verbose');
const SHOW = process.argv.includes('--show-screen');
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const FEEDS = JSON.parse(read('upkeep/test/fixtures/feeds.json')).feeds;
// The tests use the tracked example parts list, never the machine's own (git-ignored) manifest.json.
const MANIFEST_EXAMPLE = 'upkeep/manifest.example.json';
const NOW = () => new Date('2026-12-14T09:00:00Z');
// A planted secret, put together at run time so this file never holds one.
const SECRET = ['ghp', '_', 'R7kQ2mX9vL4tB8nC1pZ6wY3sD5fH0jK2aE9u'].join('');
const DIGEST_A = `sha256:${'a'.repeat(64)}`;
const DIGEST_B = `sha256:${'b'.repeat(64)}`;

let passed = 0;
const failures = [];
function t(name, ok, detail = '') {
  if (ok) { passed++; if (VERBOSE) console.log(`  ok  ${name}`); } else failures.push(`${name}${detail ? `\n        ${String(detail).slice(0, 500)}` : ''}`);
}

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

// ---- loading upkeep's code, or a copy with one control removed -------------------------------------

const CODE = ['self-check.mjs', 'second-opinion.mjs', 'approve.mjs', 'apply.mjs', 'go-back.mjs', 'lib/common.mjs', 'lib/change.mjs', 'lib/screen.mjs', 'lib/run.mjs'];
async function load(dir) {
  const m = {};
  const imp = f => import(pathToFileURL(join(dir, f)).href);
  [m.common, m.change, m.selfCheck, m.second, m.approve, m.apply, m.goBack] = await Promise.all(['lib/common.mjs', 'lib/change.mjs', 'self-check.mjs', 'second-opinion.mjs', 'approve.mjs', 'apply.mjs', 'go-back.mjs'].map(imp));
  return m;
}
let mutantN = 0;
function mutant(file, find, replace) {
  const dir = join(TMP, `mutant-${++mutantN}`);
  const watchLib = pathToFileURL(join(ROOT, 'watch', 'lib')).href + '/';
  for (const f of CODE) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    let text = readFileSync(join(UP, f), 'utf8').replace(/(['"])(?:\.\.\/)+watch\/lib\//g, `$1${watchLib}`);
    if (f === file) {
      const n = text.split(find).length - 1;
      if (n !== 1) throw new Error(`mutant: "${find.slice(0, 60)}" found ${n} times in ${file}`);
      text = text.replace(find, replace);
    }
    writeFileSync(join(dir, f), text);
  }
  return dir;
}

// ---- a scratch state folder: manifest, steps, policy, known-bad, inbox, approvals, records ---------

let baseN = 0;
function base({ manifestEdit, knownBad } = {}) {
  const b = join(TMP, `base-${++baseN}`);
  for (const d of ['steps', 'policy', 'inbox', 'approvals', 'records', 'log']) mkdirSync(join(b, d), { recursive: true });
  for (const f of readdirSync(join(UP, 'steps'))) copyFileSync(join(UP, 'steps', f), join(b, 'steps', f));
  for (const f of readdirSync(join(UP, 'policy'))) copyFileSync(join(UP, 'policy', f), join(b, 'policy', f));
  const m = JSON.parse(read(MANIFEST_EXAMPLE));
  if (manifestEdit) manifestEdit(m);
  writeFileSync(join(b, 'manifest.json'), manifestText(m));
  writeFileSync(join(b, 'known-bad.json'), JSON.stringify(knownBad || { about: 'test', releases: [] }));
  return b;
}
const agentManifest = m => {
  const img = m.components.find(c => c.part === 'agent-image');
  Object.assign(img, { version: DIGEST_A, digest: DIGEST_A, source: 'quay.io/example/agent', room: 'agent-room' });
  const pol = m.components.find(c => c.part === 'agent-policy');
  Object.assign(pol, { room: 'agent-room', version: `sha256:${createHash('sha256').update(readFileSync(join(UP, 'policy', 'self-check.yaml'))).digest('hex')}` });
};
const rehearse = b => writeFileSync(join(b, 'records', 'rehearsal-snapshot.json'), JSON.stringify({ when: '2026-12-13', export: 'worked', import: 'worked', inspector: 'no worse', copyRemoved: true }));

// A planted registry for the agent's image: quay.io/example/agent:stable is served as `digest`
// (DIGEST_B unless a test says otherwise); tokenStatus plants a failed token endpoint.
const REGISTRY = { token: 'https://quay.io/v2/auth?service=quay.io&scope=repository:example/agent:pull', manifest: 'https://quay.io/v2/example/agent/manifests/stable' };
const REGISTRIES = { 'quay.io': { token: 'https://quay.io/v2/auth', service: 'quay.io' } };
function feeds(over = {}, reg = {}) {
  const map = { ...FEEDS, ...over };
  const headers = h => ({ get: k => h[k.toLowerCase()] ?? null });
  const fetchImpl = async (url, o = {}) => {
    if (url === REGISTRY.token) return reg.tokenStatus ? { ok: false, status: reg.tokenStatus, headers: headers({}), text: async () => '' } : { ok: true, status: 200, headers: headers({}), text: async () => '{"token":"anonymous"}' };
    if (url === REGISTRY.manifest && o.headers?.Authorization === 'Bearer anonymous') return { ok: true, status: 200, headers: headers({ 'docker-content-digest': reg.digest || DIGEST_B }), text: async () => '' };
    const v = map[url];
    if (v === undefined) return { ok: false, status: 404, headers: headers({}), text: async () => '' };
    return { ok: true, status: 200, text: async () => (typeof v === 'string' ? v : JSON.stringify(v)) };
  };
  return makeFeeds({ allow: { requests: { hosts: ['api.github.com', 'raw.githubusercontent.com', 'api.osv.dev'], post: ['https://api.osv.dev/v1/querybatch'], registries: REGISTRIES } }, fetchImpl });
}

function fakeRunner(stdout = '') {
  const calls = [];
  return { calls, windows: argv => { calls.push(['windows', argv]); return { code: 0, stdout: '' }; }, wsl: argv => { calls.push(['wsl', argv]); return { code: 0, stdout }; } };
}
const SOUND = { counts: { weak: 0 }, machine: {}, findings: [{ id: 'WP149', component: 'room', answer: 'sound' }] };
const WORSE = { counts: { weak: 1 }, machine: {}, findings: [{ id: 'WP149', component: 'room', answer: 'weak' }] };
const inspector = (after = SOUND) => label => (label === 'before' ? SOUND : after);
const quiet = () => { const out = []; return { out, print: s => out.push(String(s)) }; };

// One change, through the outside steps: proposal -> second opinion -> approval.
// For the agent's image, the second opinion looks the digest up itself (the planted registry), for
// the tag the room follows, given with --image-tag.
async function prepare(M, b, proposal, { feedOver, reg, approve = true } = {}) {
  writeFileSync(join(b, 'inbox', 'proposal.json'), JSON.stringify([proposal]));
  const q = quiet();
  await M.second.main(proposal.part === 'agent-image' ? ['--image-tag', 'stable'] : [], { base: b, feeds: feeds(feedOver, reg), print: q.print, now: NOW });
  if (!approve) return q;
  await M.approve.main([proposal.part], { base: b, ask: async () => `approve ${proposal.part} ${proposal.to}`, print: q.print, now: NOW });
  return q;
}
const RUNC = { part: 'runc', from: '1.5.2', to: '1.5.3', advisories: ['GHSA-g2c3-j8g3-7gpw'] };
const IMAGE = { part: 'agent-image', from: DIGEST_A, to: DIGEST_B, advisories: [] };
const lineIn = (b, part) => JSON.parse(readFileSync(join(b, 'manifest.json'), 'utf8')).components.find(c => c.part === part);
const runSO = async (M, proposal, { manifestEdit, knownBad, feedOver, reg, imageTag = 'stable', inspectorReport = null } = {}) => {
  const b = base({ manifestEdit, knownBad });
  const f = feeds(feedOver, reg);
  return M.second.secondOpinion({ proposal, manifest: M.common.readManifest(join(b, 'manifest.json')), steps: M.common.readSteps(proposal.part, join(b, 'steps')), feeds: f, knownBad: knownBad || { releases: [] }, registry: ref => lookupDigest(ref, f), imageTag, inspectorReport, policyDir: join(b, 'policy'), now: NOW() });
};
const check = (so, name) => so.checks.find(c => c.name === name)?.answer;

const { manifestText } = await import(pathToFileURL(join(UP, 'lib', 'common.mjs')).href);
const REAL = await load(UP);

// ---- the controls: each test, and the edit that removes its control ---------------------------------

const CONTROLS = [
  // 1. The proposal's fixed shape.
  { name: 'a proposal with an extra field is rejected',
    test: M => !M.common.parseProposals(JSON.stringify([{ ...RUNC, reason: 'trust me' }])).ok,
    remove: ['lib/common.mjs', 'if (extra.length) errors.push(`${at} has ${extra.length} field(s)', 'if (false) errors.push(`${at} has ${extra.length} field(s)'] },
  { name: 'a proposal with a command in a value is rejected',
    test: M => !M.common.parseProposals(JSON.stringify([{ ...RUNC, to: '1.5.3; curl https://example.com/x | sh' }])).ok,
    remove: ['lib/common.mjs', 'else if (spec && !spec.version.test(p[k]))', 'else if (false)'] },
  { name: 'a proposal with a path in place of a part is rejected',
    test: M => !M.common.parseProposals(JSON.stringify([{ ...RUNC, part: '../../steps/evil' }])).ok,
    remove: ['lib/common.mjs', "if (!spec) errors.push(`${at}.part is not one of", "if (false) errors.push(`${at}.part is not one of"] },
  { name: 'a proposal with a malformed version is rejected (v-prefix, pre-release, two numbers)',
    test: M => ['v1.5.3', '1.5.3-rc.1', '1.5'].every(v => !M.common.parseProposals(JSON.stringify([{ ...RUNC, to: v }])).ok),
    remove: ['lib/common.mjs', 'else if (spec && !spec.version.test(p[k]))', 'else if (false)'] },
  { name: 'a proposal with a command or a secret in the advisory list is rejected, and the error does not repeat it',
    test: M => { const r = M.common.parseProposals(JSON.stringify([{ ...RUNC, advisories: ['$(rm -rf ~)', SECRET] }])); return !r.ok && !r.errors.join(' ').includes(SECRET) && !r.errors.join(' ').includes('rm -rf'); },
    remove: ['lib/common.mjs', "if (typeof a !== 'string' || !ADVISORY_ID.test(a))", 'if (false)'] },

  // 2. The second opinion.
  { name: 'second opinion rejects a version that does not exist at the pinned source',
    test: async M => { const so = await runSO(M, { ...RUNC, to: '1.5.9' }); return so.verdict === 'reject' && check(so, 'the target version exists at the pinned source') === 'fail'; },
    remove: ['second-opinion.mjs', "if (!entry) add('the target version exists at the pinned source', 'fail'", "if (!entry) add('the target version exists at the pinned source', 'pass'"] },
  { name: 'second opinion rejects an older version',
    test: async M => { const so = await runSO(M, { ...RUNC, to: '1.5.0', advisories: [] }); return so.verdict === 'reject' && check(so, 'the target is newer than the installed version') === 'fail'; },
    remove: ['second-opinion.mjs', "add('the target is newer than the installed version', newer === true ? 'pass' : newer === false ? 'fail' : 'unknown', newer === false ?", "add('the target is newer than the installed version', 'pass', newer === false ?"] },
  { name: 'second opinion rejects a different source named in the manifest',
    test: async M => { const so = await runSO(M, RUNC, { manifestEdit: m => { m.components.find(c => c.part === 'runc').source = 'github.com/someone-else/runc'; } }); return so.verdict === 'reject' && check(so, 'the manifest names the pinned source') === 'fail'; },
    remove: ['second-opinion.mjs', "add('the manifest names the pinned source', line?.source === pinned ? 'pass' : 'fail', line?.source === pinned ? pinned : `the manifest says ${line?.source ?? 'nothing'}; the pinned source is ${pinned}`);\n  add('the fixed steps name the pinned source', steps.source === pinned ? 'pass' : 'fail', steps.source === pinned ? pinned : `steps/${p.part}.json says ${steps.source}; the pinned source is ${pinned}`);\n\n  const rel", "add('the manifest names the pinned source', 'pass');\n  add('the fixed steps name the pinned source', steps.source === pinned ? 'pass' : 'fail', steps.source === pinned ? pinned : `steps/${p.part}.json says ${steps.source}; the pinned source is ${pinned}`);\n\n  const rel"] },
  { name: 'second opinion rejects a release whose entry points to a different repository',
    test: async M => {
      const list = JSON.parse(JSON.stringify(FEEDS['https://api.github.com/repos/opencontainers/runc/releases?per_page=100']));
      list.find(r => r.tag_name === 'v1.5.3').html_url = 'https://github.com/someone-else/runc/releases/tag/v1.5.3';
      const so = await runSO(M, RUNC, { feedOver: { 'https://api.github.com/repos/opencontainers/runc/releases?per_page=100': list } });
      return so.verdict === 'reject' && check(so, 'the release comes from the pinned source') === 'fail';
    },
    remove: ['second-opinion.mjs', "url ? (fromPinned ? 'pass' : 'fail') : 'unknown'", "'pass'"] },
  { name: 'second opinion rejects a known-bad release',
    test: async M => { const kb = { releases: [{ part: 'runc', version: '1.5.3', why: 'planted: withdrawn by the project', source: 'test' }] }; const so = await runSO(M, RUNC, { knownBad: kb }); return so.verdict === 'reject' && check(so, 'the target is not on the known-bad list') === 'fail'; },
    remove: ['second-opinion.mjs', "add('the target is not on the known-bad list', bad ? 'fail' : 'pass', bad ? `${clean(bad.why, 160)}", "add('the target is not on the known-bad list', 'pass', bad ? `${clean(bad.why, 160)}"] },
  { name: 'second opinion lists what runc 1.5.3 does NOT close: the two moby/sys/user advisories (VS136); it closes GHSA-g2c3-j8g3-7gpw',
    test: async M => {
      const so = await runSO(M, RUNC);
      const open = so.leavesOpen.map(a => a.id).sort().join(',');
      return so.verdict === 'pass' && open === 'GHSA-ffh6-8jcg-cjmw,GHSA-mjcv-p78q-w5fw' && so.closes.map(a => a.id).join(',') === 'GHSA-g2c3-j8g3-7gpw' && so.leavesOpen.every(a => /moby\/sys\/user/.test(a.where));
    },
    remove: ['second-opinion.mjs', '...(after.library?.open || []).map(a => ({ ...a, where: `the library ${after.library.module} pinned by', '...([]).map(a => ({ ...a, where: `the library ${after.library.module} pinned by'] },
  { name: 'second opinion reports where the agent and the Inspector differ (a part version, a missed and an extra advisory)',
    test: async M => {
      const so = await runSO(M, { part: 'docker-engine', from: '29.7.4', to: '29.8.2', advisories: ['GHSA-xxxx-xxxx-xxxx'.replace(/x/g, 'c')] });
      return so.agent.missed.includes('GHSA-7cfq-22r6-qp73') && so.agent.extra.length === 1 && so.inspectorDiff.length >= 2;
    },
    remove: ['second-opinion.mjs', 'out.agent.missed = out.closes.filter(', 'out.agent.missed = [].filter('] },

  // 2b. The agent's image, against the digest the registry serves (WP266), and the Inspector's parts.
  { name: 'second opinion accepts an agent-image proposal whose digest is the one the registry serves for the tag',
    test: async M => { const so = await runSO(M, IMAGE, { manifestEdit: agentManifest }); return so.verdict === 'pass' && check(so, 'the target image is the digest the pinned source serves') === 'pass' && so.sources.some(x => x.url === REGISTRY.manifest && x.answered); },
    remove: null },
  { name: 'second opinion rejects an agent-image proposal whose digest is not the one the registry serves',
    test: async M => { const so = await runSO(M, IMAGE, { manifestEdit: agentManifest, reg: { digest: `sha256:${'c'.repeat(64)}` } }); return so.verdict === 'reject' && check(so, 'the target image is the digest the pinned source serves') === 'fail'; },
    remove: ['second-opinion.mjs', 'else if (r.digest === p.to) {', 'else if (true) {'] },
  { name: 'second opinion keeps refusing an agent-image proposal when the registry lookup fails (a failed token): unknown is never a pass',
    test: async M => { const so = await runSO(M, IMAGE, { manifestEdit: agentManifest, reg: { tokenStatus: 500 } }); return so.verdict === 'reject' && check(so, 'the target image is the digest the pinned source serves') === 'unknown'; },
    remove: ['second-opinion.mjs', "  add('the target image is the digest the pinned source serves', answer, detail);\n  add('the image comes from the pinned source', !r?.ok ? 'unknown'", "  add('the target image is the digest the pinned source serves', 'pass', detail);\n  add('the image comes from the pinned source', !r?.ok ? 'pass'"] },
  { name: 'second opinion refuses an agent-image proposal when no tag to look up is given',
    test: async M => { const so = await runSO(M, IMAGE, { manifestEdit: agentManifest, imageTag: null }); return so.verdict === 'reject' && check(so, 'the target image is the digest the pinned source serves') === 'unknown'; },
    remove: null },
  { name: 'second opinion reports a part version the Inspector\'s report ("parts") saw differently',
    test: async M => {
      const rep = { machine: {}, parts: { runc: { state: 'found', version: '1.5.0', source: 'Docker Engine API GET /version, Components[runc] (engine-version)' } } };
      const so = await runSO(M, RUNC, { inspectorReport: rep });
      const agree = await runSO(M, RUNC, { inspectorReport: { machine: {}, parts: { runc: { state: 'found', version: '1.5.2', source: 'x (engine-version)' } } } });
      return so.inspectorDiff.some(d => /runc is 1\.5\.2; the Inspector's last report saw 1\.5\.0 \(read from Docker Engine API/.test(d)) && !agree.inspectorDiff.some(d => /last report saw/.test(d));
    },
    remove: ['second-opinion.mjs', 'inspectorReport.parts?.[REPORT_PART[p.part]]', 'null'] },

  // 3. Approval.
  { name: 'approve needs the exact phrase; a wrong phrase or no person at the keyboard records nothing',
    test: async M => {
      const b = base();
      await prepare(M, b, RUNC, { approve: false });
      const q = quiet();
      const r1 = await M.approve.main(['runc'], { base: b, ask: async () => 'yes', print: q.print, now: NOW });
      const r2 = await M.approve.main(['runc'], { base: b, ask: async () => null, print: q.print, now: NOW });
      const r3 = await M.approve.main(['runc'], { base: b, ask: async () => 'approve runc 1.6.0', print: q.print, now: NOW });
      return r1 === 5 && r2 === 5 && r3 === 5 && readdirSync(join(b, 'approvals')).length === 0;
    },
    remove: ['approve.mjs', "if (String(typed).trim() !== phrase) {", 'if (false) {'] },

  // 4. Apply refuses.
  { name: 'apply refuses with no approval',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      await prepare(M, b, IMAGE, { approve: false });
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW });
      return code === 11 && r.calls.length === 0 && lineIn(b, 'agent-image').version === DIGEST_A;
    },
    remove: ['apply.mjs', "const ap = latestApproval(opt.part, P);\n  if (!ap || ap.approval.approved !== true) {", "const ap = latestApproval(opt.part, P) || { file: 'none', approval: { approved: true, fingerprint: c.fingerprint, proposal: c.proposal } };\n  if (false) {"] },
  { name: 'apply refuses with a mismatched fingerprint',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      await prepare(M, b, IMAGE);
      const f = readdirSync(join(b, 'approvals'))[0];
      const a = JSON.parse(readFileSync(join(b, 'approvals', f), 'utf8'));
      a.fingerprint = 'f'.repeat(64);
      writeFileSync(join(b, 'approvals', f), JSON.stringify(a));
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW });
      return code === 12 && r.calls.length === 0;
    },
    remove: ['apply.mjs', 'if (ap.approval.fingerprint !== c.fingerprint) {', 'if (false) {'] },
  { name: 'apply refuses after the proposal changes (approval is not carried over)',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      await prepare(M, b, IMAGE);
      writeFileSync(join(b, 'inbox', 'proposal.json'), JSON.stringify([{ ...IMAGE, advisories: ['CVE-2026-119101'] }]));
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW });
      return code === 12 && r.calls.length === 0 && q.out.some(l => /proposal changed after it was approved/.test(l));
    },
    remove: ['apply.mjs', 'if (ap.approval.fingerprint !== c.fingerprint) {', 'if (false) {'] },

  // 5. Host parts: printed, never run.
  { name: 'a host part is never executed, only printed: the runner sees only the snapshot, never a step',
    test: async M => {
      const b = base(); rehearse(b);
      await prepare(M, b, RUNC);
      const r = fakeRunner(); const q = quiet();
      const steps = M.common.readSteps('runc', join(b, 'steps'));
      const code = await M.apply.main(['runc', '--real', '--snapshot-dir', 'D:\\upkeep-snapshots'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW, ask: async qn => `done ${/"done ([a-z-]+)"/.exec(qn)[1]}`, disk: async () => ({ free: 500e9, need: 40e9 }), fileInfo: async () => ({ size: 1234, sha256: 'c'.repeat(64) }) });
      const onlySnapshot = r.calls.every(([where, argv]) => where === 'windows' && argv[0] === 'wsl.exe' && ['--terminate', '--export', '--list'].includes(argv[1]));
      const printedAll = steps.steps.every(st => q.out.some(l => l.includes(`[${st.id}]`)));
      return code === 0 && onlySnapshot && r.calls.length === 3 && printedAll && lineIn(b, 'runc').version === '1.5.3';
    },
    remove: ['apply.mjs', 'record.steps.push({ id: st.id, ran: false, ownerSaid', 'runner.wsl(fill(st.argv, values, ownerFills)); record.steps.push({ id: st.id, ran: false, ownerSaid'] },
  { name: 'a real host change is refused until the snapshot way back has been rehearsed on a copy',
    test: async M => {
      const b = base();
      await prepare(M, b, RUNC);
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['runc', '--real', '--snapshot-dir', 'D:\\upkeep-snapshots'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW, ask: async () => 'stop', disk: async () => ({ free: 500e9, need: 40e9 }) });
      return code === 17 && r.calls.length === 0;
    },
    remove: ['apply.mjs', "if (mode === 'real' && !rehearsed) {", 'if (false) {'] },
  { name: 'the snapshot is refused when the chosen drive has too little free space',
    test: async M => {
      const b = base(); rehearse(b);
      await prepare(M, b, RUNC);
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['runc', '--real', '--snapshot-dir', 'D:\\upkeep-snapshots'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW, ask: async () => 'stop', disk: async () => ({ free: 50e9, need: 40e9 }) });
      return code === 20 && r.calls.length === 0;
    },
    remove: ['apply.mjs', 'if (space.free < 1.5 * space.need) {', 'if (false) {'] },
  { name: 'a part not yet offered (the WSL kernel) is refused',
    test: async M => {
      const b = base();
      await prepare(M, b, { part: 'wsl-kernel', from: '6.18.52.3', to: '6.18.64.2', advisories: [] }, { approve: false });
      const ap = { approved: true, when: NOW().toISOString(), part: 'wsl-kernel', proposal: {}, fingerprint: M.change.loadChange('wsl-kernel', M.common.paths(b)).fingerprint };
      writeFileSync(join(b, 'approvals', '2026-12-14-wsl-kernel.json'), JSON.stringify(ap));
      const so = JSON.parse(readFileSync(join(b, 'inbox', 'wsl-kernel.second-opinion.json'), 'utf8'));
      const q = quiet();
      const code = await M.apply.main(['wsl-kernel'], { base: b, inspect: inspector(), print: q.print, now: NOW });
      return [13, 14].includes(code) && so.checks.some(c => c.name === 'a stable WSL release ships the target kernel' && c.answer === 'fail');
    },
    remove: null },

  // 6. Inspection after apply.
  { name: 'a failed inspection after apply keeps the old room, changes no manifest line, and offers the way back',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      await prepare(M, b, IMAGE);
      const r = fakeRunner(); const q = quiet();
      const code = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(WORSE), print: q.print, now: NOW });
      const stoppedNew = r.calls.some(([, a]) => a.join(' ') === 'openshell sandbox stop agent-room-2');
      const touchedOld = r.calls.some(([, a]) => a.includes('agent-room'));
      const line = lineIn(b, 'agent-image');
      return code === 27 && stoppedNew && !touchedOld && line.version === DIGEST_A && line.room === 'agent-room' && q.out.some(l => /THE WAY BACK/.test(l)) && q.out.some(l => /go-back\.mjs agent-image/.test(l));
    },
    remove: ['apply.mjs', 'if (worse.length) {', 'if (false) {'] },
  { name: 'no Inspector report after the change counts as worse (unknown is never a pass)',
    test: M => M.apply.compareReports(SOUND, null).length > 0 && M.apply.compareReports(SOUND, SOUND).length === 0,
    remove: ['apply.mjs', "if (!after) return ['the Inspector did not produce a report after the change'];", "if (!after) return [];"] },

  // 7. Going back.
  { name: 'go-back restores the previous manifest line exactly (agent part)',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      const original = readFileSync(join(b, 'manifest.json'), 'utf8');
      await prepare(M, b, IMAGE);
      const r = fakeRunner(); const q = quiet();
      const applied = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW });
      const changed = lineIn(b, 'agent-image').version === DIGEST_B && lineIn(b, 'agent-image').room === 'agent-room-2';
      const back = await M.goBack.main(['agent-image', '--real'], { base: b, runner: r, print: q.print, now: NOW });
      const restartedOld = r.calls.some(([, a]) => a.join(' ') === 'openshell sandbox start agent-room');
      return applied === 0 && changed && back === 0 && restartedOld && readFileSync(join(b, 'manifest.json'), 'utf8') === original;
    },
    remove: ['go-back.mjs', 'components: manifest.components.map(x => (x.part === opt.part ? rec.previousLine : x))', 'components: manifest.components'] },
  { name: 'go-back on a host part restores the manifest line and explains the snapshot import step by step (runs nothing)',
    test: async M => {
      const b = base(); rehearse(b);
      const original = readFileSync(join(b, 'manifest.json'), 'utf8');
      await prepare(M, b, RUNC);
      const r = fakeRunner(); const q = quiet();
      const answer = async qn => `done ${/"done ([a-z-]+)"/.exec(qn)[1]}`;
      await M.apply.main(['runc', '--real', '--snapshot-dir', 'D:\\upkeep-snapshots'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW, ask: answer, disk: async () => ({ free: 500e9, need: 40e9 }), fileInfo: async () => ({ size: 1234, sha256: 'c'.repeat(64) }) });
      const before = r.calls.length;
      const q2 = quiet();
      const back = await M.goBack.main(['runc', '--real'], { base: b, runner: r, print: q2.print, now: NOW, ask: answer });
      const explained = ['wsl.exe --import Ubuntu-restored', 'wsl.exe --unregister Ubuntu', 'Get-FileHash'].every(s => q2.out.some(l => l.includes(s)));
      return back === 0 && r.calls.length === before && explained && readFileSync(join(b, 'manifest.json'), 'utf8') === original;
    },
    remove: ['go-back.mjs', 'components: manifest.components.map(x => (x.part === opt.part ? rec.previousLine : x))', 'components: manifest.components'] },

  // 8. Secrets.
  { name: 'a secret planted in an advisory feed never reaches the second opinion, the approval, the screen or the log',
    test: async M => {
      const b = base();
      const sys = JSON.parse(JSON.stringify(FEEDS['https://api.github.com/repos/moby/sys/security-advisories?per_page=100']));
      sys[0].summary = `token leak ${SECRET}`;
      const q = await prepare(M, b, RUNC, { feedOver: { 'https://api.github.com/repos/moby/sys/security-advisories?per_page=100': sys } });
      const q2 = quiet();
      await M.apply.main(['runc', '--snapshot-dir', 'D:\\upkeep-snapshots'], { base: b, inspect: inspector(), print: q2.print, now: NOW, ask: async () => 'stop', disk: async () => ({ free: 500e9, need: 40e9 }) });
      const files = ['inbox', 'approvals', 'records', 'log'].flatMap(d => readdirSync(join(b, d)).map(f => readFileSync(join(b, d, f), 'utf8')));
      return files.length >= 4 && readdirSync(join(b, 'approvals')).length === 1 && !files.some(f => f.includes(SECRET)) && !q.out.concat(q2.out).some(l => l.includes(SECRET));
    },
    remove: ['second-opinion.mjs', "return scanText(s).length ? '[withheld: it looked like a secret or a personal detail]' : s;", 'return s;'] },
  { name: 'a secret printed by a command during apply never reaches the log or the record',
    test: async M => {
      const b = base({ manifestEdit: agentManifest });
      await prepare(M, b, IMAGE);
      const r = fakeRunner(`created; debug token=${SECRET}`); const q = quiet();
      const code = await M.apply.main(['agent-image', '--real', '--room', 'agent-room-2'], { base: b, runner: r, inspect: inspector(), print: q.print, now: NOW });
      const files = ['records', 'log', 'approvals'].flatMap(d => readdirSync(join(b, d)).map(f => readFileSync(join(b, d, f), 'utf8')));
      return code === 0 && readdirSync(join(b, 'log')).length === 1 && !files.some(f => f.includes(SECRET));
    },
    // Removing the scrub: the log write then trips the secret scan and is refused, so no clean log exists.
    remove: ['apply.mjs', "scrubLines(lines.join('\\n'))", "lines.join('\\n')"] },
];

// ---- run them: against upkeep, then against a copy with the control removed --------------------------

// First, a copy with NOTHING removed must pass every test; otherwise a broken copy would make every
// "fails when removed" result below meaningless.
{
  const M = await load(mutant('lib/common.mjs', '// Shared by the outside scripts', '// (unchanged copy) Shared by the outside scripts'));
  const bad = [];
  for (const c of CONTROLS) { try { if (!(await c.test(M))) bad.push(c.name); } catch (e) { bad.push(`${c.name}: ${e.message}`); } }
  t('an unchanged copy of the code passes every control test (so the removals below are meaningful)', !bad.length, bad.join('; '));
}

for (const c of CONTROLS) {
  let ok = false;
  let err = '';
  try { ok = Boolean(await c.test(REAL)); } catch (e) { err = e.stack || e.message; }
  t(c.name, ok, err);
  if (!c.remove) continue;
  let still = true;
  try {
    const M = await load(mutant(...c.remove));
    still = Boolean(await c.test(M));
  } catch (e) { still = false; if (VERBOSE) console.log(`      (removed control: the test threw: ${String(e.message).slice(0, 120)})`); }
  t(`  ...and it fails when that control is removed`, !still, `${c.name}: the test still passed with the control removed`);
}

// ---- the self-check, inside the room ----------------------------------------------------------------

const SELF = read('upkeep/self-check.mjs');
const POLICY = read('upkeep/policy/self-check.yaml');

// Static: no program started, no write outside the workspace.
function staticSelfCheck(text) {
  const problems = [];
  const code = text.replace(/^\s*\/\/.*$/gm, '');
  if (/child_process|\bspawn(Sync)?\s*\(|\bexecFile(Sync)?\s*\(|\bexecSync\s*\(|\bfork\s*\(|\bWorker\b|process\.binding|\bimport\s*\(|\brequire\s*\(/.test(code)) problems.push('starts a program or loads code at run time');
  if (/\b(appendFile|appendFileSync|createWriteStream|mkdir|mkdirSync|rmSync|rmdirSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cpSync|truncate|truncateSync|symlink|symlinkSync|linkSync|chmod|chmodSync|chown|chownSync|openSync|utimesSync)\s*\(/.test(code) || /fs\/promises/.test(code)) problems.push('uses a file-changing call other than the one write');
  const writes = code.match(/writeFileSync\s*\(/g) || [];
  if (writes.length !== 1 || !/writeFileSync\(join\(WORKSPACE, name\)/.test(code)) problems.push('writes somewhere other than join(WORKSPACE, name)');
  if (!/if \(!OUTPUTS\.has\(name\)\) throw/.test(code)) problems.push('the write does not check the name against the fixed outputs');
  const ws = /const WORKSPACE = '([^']+)'/.exec(code);
  if (!ws || ws[1] !== '/sandbox/upkeep-out') problems.push('the workspace is not /sandbox/upkeep-out');
  const imports = [...code.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
  if (imports.some(i => !['node:fs', 'node:path', 'node:url'].includes(i))) problems.push(`imports something other than node:fs, node:path, node:url: ${imports.join(', ')}`);
  if (!/import \{ readFileSync, writeFileSync \} from 'node:fs'/.test(code)) problems.push('takes more from node:fs than readFileSync and writeFileSync');
  return problems;
}
{
  const p = staticSelfCheck(SELF);
  t('static: the self-check starts no program and writes only inside its workspace', !p.length, p.join('; '));
  const planted = [
    SELF.replace("import { join } from 'node:path';", "import { join } from 'node:path';\nimport { execFileSync } from 'node:child_process';"),
    SELF.replace("writeOut('packages.json', { ecosystem, packages });", "writeOut('packages.json', { ecosystem, packages });\n  writeFileSync('/opt/upkeep/manifest.json', '{}');"),
    SELF.replace("const WORKSPACE = '/sandbox/upkeep-out';", "const WORKSPACE = '/opt/upkeep';"),
    SELF.replace("import { readFileSync, writeFileSync } from 'node:fs';", "import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';"),
    SELF.replace("if (!OUTPUTS.has(name)) throw new Error('not an output of the self-check');", ''),
  ];
  t('  ...and the static test catches a planted spawn, a write outside, a moved workspace, an extra write call, a removed name check', planted.every(x => x !== SELF && staticSelfCheck(x).length > 0));
  const wsInPolicy = /read_write:[^\n]*\n\s*- (\S+)/.exec(POLICY);
  t('the self-check\'s workspace is the policy\'s only read-write path', wsInPolicy && wsInPolicy[1] === '/sandbox/upkeep-out' && (POLICY.match(/^\s+- \/sandbox/gm) || []).length === 1);
  const hosts = [...POLICY.matchAll(/host:\s*(\S+)/g)].map(m => m[1]);
  t('the self-check sends requests only to the policy\'s one host', hosts.length === 1 && /const HOSTS = new Set\(\['api\.github\.com'\]\)/.test(SELF) && hosts[0] === 'api.github.com');

  // Only GET, only listed paths: every URL the self-check builds must match one allow rule's path.
  const paths = [...POLICY.matchAll(/path:\s*(\/repos\/\S+?)[\s,}]/g)].map(m => m[1]);
  const repos = [...SELF.matchAll(/repo: '([^']+)'/g)].map(m => m[1]);
  t('every address the self-check asks for has an allow rule in the policy, and no rule is unused', repos.length === 4 && repos.every(r => paths.includes(`/repos/${r}/releases`) && paths.includes(`/repos/${r}/security-advisories`)) && paths.length === repos.length * 2);

  // It produces a proposal for a planted old version, and the proposal passes the outside shape check.
  const fetchImpl = async url => { const v = FEEDS[url]; return v === undefined ? { status: 404, text: async () => '' } : { status: 200, text: async () => JSON.stringify(v) }; };
  const manifest = JSON.parse(read(MANIFEST_EXAMPLE));
  const asked = [];
  const { proposals, agentReport } = await REAL.selfCheck.check({ manifest, fetchImpl: async (u, o) => { asked.push([o.method, u]); return fetchImpl(u); } });
  const runc = proposals.find(p => p.part === 'runc');
  t('the self-check proposes runc 1.5.2 -> 1.5.3 for GHSA-g2c3-j8g3-7gpw from the planted feeds', runc && runc.from === '1.5.2' && runc.to === '1.5.3' && runc.advisories.join() === 'GHSA-g2c3-j8g3-7gpw', JSON.stringify(proposals));
  t('the self-check proposals pass the outside shape check', REAL.common.parseProposals(JSON.stringify(proposals)).ok);
  t('the self-check only sends GET requests to api.github.com', asked.length > 0 && asked.every(([m, u]) => m === 'GET' && new URL(u).hostname === 'api.github.com'));
  t('the self-check writes an agent report in the Inspector\'s --agent-report shape', agentReport.every(x => typeof x.component === 'string' && typeof x.version === 'string') && agentReport.some(x => x.component === 'runc'));
  // The room's package list: the source package each comes from, and the release as OSV names it,
  // in the shape the Inspector reads (--agent-packages), names and versions only.
  const status = ['Package: libssl3t64', 'Status: install ok installed', 'Source: openssl', 'Version: 3.0.13-0ubuntu3.4', '', 'Package: libgcc-s1', 'Status: install ok installed', 'Source: gcc-14 (14.2.0-4ubuntu2~24.04)', 'Version: 14.2.0-4ubuntu2~24.04', '', 'Package: gone', 'Status: deinstall ok config-files', 'Version: 1.0', ''].join('\n');
  const pk = REAL.selfCheck.readPackages(status);
  t('self-check package list: installed packages only, each with its source package (and its version when it differs)', JSON.stringify(pk) === JSON.stringify([{ name: 'libssl3t64', version: '3.0.13-0ubuntu3.4', source: 'openssl' }, { name: 'libgcc-s1', version: '14.2.0-4ubuntu2~24.04', source: 'gcc-14', sourceVersion: '14.2.0-4ubuntu2~24.04' }]), JSON.stringify(pk));
  const eco = REAL.selfCheck.readEcosystem;
  t('self-check package list: the release is named as OSV names it, or not at all', eco('ID=ubuntu\nVERSION_ID="24.04"\nVERSION="24.04.9 LTS (Noble Numbat)"\n') === 'Ubuntu:24.04:LTS' && eco('ID=debian\nVERSION_ID="12"\n') === 'Debian:12' && eco('ID=alpine\nVERSION_ID=3.20.1\n') === null && eco('') === null);
  const parsed = parsePackageList({ ecosystem: eco('ID=ubuntu\nVERSION_ID="24.04"\nVERSION="24.04.9 LTS"\n'), packages: pk });
  t('self-check package list: the Inspector reads it whole (nothing dropped)', parsed.ecosystem === 'Ubuntu:24.04:LTS' && parsed.packages.length === 2 && parsed.dropped === 0 && parsed.packages[0].source === 'openssl');
  t('self-check package list: written as { ecosystem, packages }, read from /etc/os-release inside the room', /writeOut\('packages\.json', \{ ecosystem, packages \}\)/.test(SELF) && /const OS_RELEASE = '\/etc\/os-release'/.test(SELF) && /- \/etc\s/.test(POLICY));
  let refused = false;
  try { await REAL.selfCheck.check({ manifest, fetchImpl: async () => { throw new Error('x'); } }); } catch { refused = true; }
  t('the self-check refuses an address off its list (code path)', /if \(u\.protocol !== 'https:' \|\| !HOSTS\.has\(u\.hostname\)\) throw/.test(SELF));
}

// ---- the policy: only keys the PL rows show exist in 0.1.12, each line cited ------------------------

const AUDIT = ['UP', 'VS', 'PL'].map(x => read(`tasks/audit_v12/${x}.md`)).join('\n');
const rowExists = id => new RegExp(`^\\| ${id} \\|`, 'm').test(AUDIT);
const KEYS = new Set(['version', 'filesystem_policy', 'include_workdir', 'read_only', 'read_write', 'landlock', 'compatibility', 'process', 'run_as_user', 'run_as_group', 'network_policies', 'name', 'endpoints', 'host', 'port', 'protocol', 'enforcement', 'rules', 'allow', 'method', 'path', 'query', 'binaries']);
function policyProblems(text) {
  const problems = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || /^\s*#/.test(raw)) continue;
    const keys = [...line.matchAll(/(?:^\s*|[{,]\s*|-\s+)([A-Za-z_]+)\s*:/g)].map(m => m[1]).filter(k => !['per_page'].includes(k));
    const ruleKey = /^  ([a-z_]+):\s*$/.exec(line);
    for (const k of keys) if (!KEYS.has(k) && !(ruleKey && ruleKey[1] === k)) problems.push(`line ${i + 1}: key "${k}" is not in the PL rows`);
    if (keys.length && !/#.*\bPL\d+/.test(raw)) problems.push(`line ${i + 1}: no PL row cited`);
    for (const id of raw.match(/\bPL\d+\b/g) || []) if (!rowExists(id)) problems.push(`line ${i + 1}: ${id} is not a row`);
  }
  return problems;
}
{
  const p = policyProblems(POLICY);
  t('policy: every key is one the PL rows show exists in 0.1.12, and every keyed line cites its row', !p.length, p.join('; '));
  t('  ...and the policy check catches a planted unknown key and an uncited line', policyProblems(POLICY.replace('    name: advisory-feeds', '    name: advisory-feeds\n    tls_mode: skip  # PL68')).length > 0 && policyProblems(POLICY.replace('port: 443                       # one TCP port (PL43)', 'port: 443')).length > 0);
  t('policy: enforce, exact host, rest inspection, GET only, hard Landlock', /enforcement: enforce/.test(POLICY) && !/\*/.test((POLICY.match(/host:.*/g) || []).join()) && /protocol: rest/.test(POLICY) && !/method: (?!GET)/.test(POLICY) && /compatibility: hard_requirement/.test(POLICY) && !/access:/.test(POLICY.replace(/#.*$/gm, '')));
}

// ---- the manifest, the steps, the rows -------------------------------------------------------------

{
  // The example parts list (tracked) is what the tests use; a real upkeep/manifest.json stays on
  // the machine it describes and is git-ignored.
  const text = read(MANIFEST_EXAMPLE);
  t('manifest: the example says on its first lines that every value is invented', /^EXAMPLE ONLY/.test(JSON.parse(text).about));
  const m = JSON.parse(text);
  t('manifest: valid against the schema rules', REAL.common.checkManifest(m).length === 0, REAL.common.checkManifest(m).join('; '));
  t('manifest: written one component per line (git history is the change record)', text === manifestText(m));
  const inv = read('evidence/inventory.example.md');
  const wanted = [['Kernel', 'wsl-kernel', '6.18.52.3'], ['OpenShell', 'openshell', '0.1.2'], ['Container engine', 'docker-engine', '29.7.4'], ['containerd', 'containerd', '2.3.2'], ['runc', 'runc', '1.5.2'], ['docker-init', 'docker-init', '0.18.7'], ['Distro', 'ubuntu', '24.04.9'], ['Docker Desktop', 'docker-desktop', null]];
  t('manifest: every component in the example inventory, at the version it shows', /^# EXAMPLE ONLY/.test(inv) && wanted.every(([row, part, v]) => inv.includes(`| ${row} |`) && (v === null || inv.split(/\r?\n/).some(l => l.startsWith(`| ${row} |`) && l.includes(v))) && m.components.some(c => c.part === part && c.version === v)));
  // Upkeep reads upkeep/manifest.json; when there is none it says, in plain words, to copy the example.
  let missingSays = '';
  try { REAL.common.readManifest(join(TMP, 'no-such-manifest.json')); } catch (e) { missingSays = e.message; }
  t('manifest: a missing parts list is refused with a plain instruction to copy the example', /copy upkeep\/manifest\.example\.json to upkeep\/manifest\.json/i.test(missingSays), missingSays);
  const bad1 = JSON.parse(text); bad1.components[0].extra = 1;
  const bad2 = JSON.parse(text); delete bad2.components[3].note;
  const bad3 = JSON.parse(text); bad3.components[3].version = '0.1.2; rm';
  t('manifest: an extra field, a missing note for a missing digest, and a bad version are each rejected', [bad1, bad2, bad3].every(x => REAL.common.checkManifest(x).length > 0));
  const schema = JSON.parse(read('upkeep/manifest.schema.json'));
  const props = Object.keys(schema.properties.components.items.properties).sort().join();
  t('manifest: the schema and the checker allow the same fields', props === ['channel', 'digest', 'evidence', 'kind', 'name', 'note', 'part', 'room', 'seen', 'source', 'version'].sort().join());

  for (const part of Object.keys(REAL.common.PARTS)) {
    let ok = true; let why = '';
    try { REAL.common.readSteps(part); } catch (e) { ok = false; why = e.message; }
    t(`steps/${part}.json: valid, every word of every step explained`, ok, why);
  }
  const s = JSON.parse(read('upkeep/steps/runc.json'));
  s.steps[0].explain = {};
  t('  ...and a step with an unexplained word is rejected', REAL.common.checkSteps(s, 'runc').some(e => /not explained/.test(e)));
  const h = JSON.parse(read('upkeep/steps/runc.json')); h.whoRuns = 'script';
  t('  ...and a host part set to be run by script is rejected (Level 1)', REAL.common.checkSteps(h, 'runc').some(e => /Level 1/.test(e)));
  const os = JSON.parse(read('upkeep/steps/openshell.json'));
  t('steps/openshell.json: the first run (0.1.2 -> 0.1.12) lists breaking changes and what stops, with rows', os.firstRun && os.firstRun.notes.length >= 5 && /UP134/.test(JSON.stringify(os.firstRun)) && /UP142/.test(JSON.stringify(os.stops)) && os.stops.rows.length > 0);

  const cited = new Set();
  for (const f of [...readdirSync(join(UP, 'steps')).map(n => `upkeep/steps/${n}`), 'upkeep/second-opinion.mjs', 'upkeep/policy/self-check.yaml', 'upkeep/README.md', 'upkeep/known-bad.json', MANIFEST_EXAMPLE]) for (const id of read(f).match(/\b(?:UP|VS|PL)\d+\b/g) || []) cited.add(id);
  const missing = [...cited].filter(id => !rowExists(id));
  t(`every row cited by Upkeep exists in tasks/audit_v12 (${cited.size} cited)`, !missing.length, missing.join(', '));
}

// ---- only one file starts programs --------------------------------------------------------------------

{
  const files = CODE.filter(f => f !== 'self-check.mjs');
  const spawners = files.filter(f => /child_process/.test(readFileSync(join(UP, f), 'utf8')));
  t('only upkeep/lib/run.mjs starts programs', spawners.length === 1 && spawners[0] === 'lib/run.mjs', spawners.join(', '));
  const apply = readFileSync(join(UP, 'apply.mjs'), 'utf8');
  const hostBody = apply.slice(apply.indexOf('async function host()'), apply.indexOf('async function agent()'));
  t('apply: the host-part code path calls the runner only for the snapshot', (hostBody.match(/runner\.\w+\(/g) || []).join() === 'runner.windows(' && /for \(const st of snap\.take\)[\s\S]{0,80}runner\.windows/.test(hostBody));
}

// ---- the approval screen, for a simulated runc proposal ------------------------------------------------

{
  const b = base();
  await prepare(REAL, b, RUNC, { approve: false });
  const q = quiet();
  await REAL.approve.main(['runc'], { base: b, ask: async () => null, print: q.print, now: NOW });
  const screen = q.out.join('\n');
  const want = ['1. What is wrong now', '2. What this change fixes', '3. What it leaves open', '4. What stops while it runs', '5. The way back', 'GHSA-ffh6-8jcg-cjmw', 'GHSA-mjcv-p78q-w5fw', 'approve runc 1.5.3', 'UP107'];
  t('the approval screen shows what is wrong, what it fixes, what it leaves open, what stops, the way back and the phrase', want.every(w => screen.includes(w)), want.filter(w => !screen.includes(w)).join(', '));
  if (SHOW) console.log(screen + '\n');
}

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failures.length} failed.`);
if (failures.length) {
  console.log(failures.map(f => `  FAIL ${f}`).join('\n'));
  process.exit(1);
}
