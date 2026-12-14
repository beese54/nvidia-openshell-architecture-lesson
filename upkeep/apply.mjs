#!/usr/bin/env node
// Applies ONE approved change, and only that. In order:
//   1. refuses unless there is a recorded approval whose fingerprint matches the proposal, second
//      opinion and steps as they are NOW (a change after approval needs approval again);
//   2. runs the Inspector for a "before" picture;
//   3. host parts: takes the whole-distribution snapshot (simulated unless --real AND the way back
//      has been rehearsed), then prints each fixed step with every word explained and WAITS for you
//      to type that you ran it. It never runs a host step itself (Level 1).
//      agent parts: builds the new room beside the running one with the fixed steps;
//   4. runs the Inspector again. Anything worse than before: the change is not kept. For agent parts
//      the old room was never touched; for host parts the way back is printed;
//   5. kept: the manifest line is changed and the previous line is saved in the apply record, so
//      go-back.mjs can restore it.
//
//   node upkeep/apply.mjs <part> [--real] [--distro Ubuntu] [--snapshot-dir D:\upkeep-snapshots]
//                                [--room <new-room-name>]
//
// Without --real nothing on the machine is touched: the snapshot and every step are shown, not run,
// and the manifest is not changed. Writes upkeep/records/<date>-<part>-apply.json and
// upkeep/log/<date>-<part>.log.

import { existsSync, readFileSync, readdirSync, statSync, statfsSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLACEHOLDERS, canonical, fill, guardedWrite, manifestText, paths, scrubLines, sha256, today } from './lib/common.mjs';
import { askOwner, latestApproval, loadChange } from './lib/change.mjs';
import { makeRunner, runInspector } from './lib/run.mjs';

// Anything that was sound and is now weak or unknown, or a weak count that grew, is "worse".
// No report at all is worse: unknown is never a pass.
export function compareReports(before, after, { part, to } = {}) {
  if (!before) return ['there is no Inspector report from before the change'];
  if (!after) return ['the Inspector did not produce a report after the change'];
  const key = f => `${f.id}|${f.component || ''}`;
  const was = new Map((before.findings || []).map(f => [key(f), f.answer]));
  const worse = [];
  for (const f of after.findings || []) {
    const b = was.get(key(f));
    if (b === 'sound' && f.answer !== 'sound') worse.push(`${f.id}${f.component ? ` (${f.component})` : ''} was sound and is now ${f.answer}`);
    if (b === undefined && f.answer === 'weak') worse.push(`${f.id}${f.component ? ` (${f.component})` : ''} is a new weak finding`);
  }
  if ((after.counts?.weak ?? 0) > (before.counts?.weak ?? 0)) worse.push(`weak findings went from ${before.counts?.weak ?? 0} to ${after.counts?.weak}`);
  if (part === 'openshell' && after.machine && after.machine.openshell !== to) worse.push(`the Inspector reads OpenShell ${after.machine.openshell ?? 'as unknown'}, not ${to}`);
  return worse;
}

const explainStep = (st, argv, n, total) => [
  ``,
  `Step ${n} of ${total} [${st.id}]`,
  `   ${argv.join(' ')}`,
  ...st.argv.map((w, i) => `      ${argv[i]}  =  ${st.explain[w]}`),
  `   Why: ${st.why}${st.rows && st.rows.length ? ` (${st.rows.join(', ')})` : ''}`,
];

async function hashFile(file) {
  const h = createHash('sha256');
  await new Promise((res, rej) => createReadStream(file).on('data', d => h.update(d)).on('end', res).on('error', rej));
  return h.digest('hex');
}

export async function main(argv, deps = {}) {
  const P = paths(deps.base);
  const lines = [];
  const print = (...ss) => { for (const s of ss) { lines.push(s); (deps.print || console.log)(s); } };
  const ask = deps.ask || askOwner;
  const now = deps.now ? deps.now() : new Date();
  const opt = { part: null, real: false, distro: 'Ubuntu', snapshotDir: null, room: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--real') opt.real = true;
    else if (a === '--distro') opt.distro = argv[++i];
    else if (a === '--snapshot-dir') opt.snapshotDir = argv[++i];
    else if (a === '--room') opt.room = argv[++i];
    else if (!opt.part && !a.startsWith('--')) opt.part = a;
    else { print(`unknown argument: ${String(a).slice(0, 40)}`); return 2; }
  }
  const finish = (code, record) => {
    const day = today(now);
    if (record) {
      let name = `${day}-${opt.part}-apply.json`;
      for (let n = 2; existsSync(join(P.records, name)); n++) name = `${day}-${opt.part}-apply-${n}.json`;
      guardedWrite(join(P.records, name), JSON.stringify(record, null, 1) + '\n');
      print(`Record: upkeep/records/${name}`);
    }
    if (opt.part && /^[a-z-]+$/.test(opt.part)) guardedWrite(join(P.log, `${day}-${opt.part}.log`), scrubLines(lines.join('\n')) + '\n');
    return code;
  };

  // ---- 1. the approval ---------------------------------------------------------------------------
  const c = loadChange(opt.part, P);
  if (!c.ok) { print(`REFUSED: ${c.why}`); return finish(10); }
  const ap = latestApproval(opt.part, P);
  if (!ap || ap.approval.approved !== true) { print(`REFUSED: there is no recorded approval for ${opt.part}. Run node upkeep/approve.mjs ${opt.part}.`); return finish(11); }
  if (ap.approval.fingerprint !== c.fingerprint) {
    const proposalChanged = canonical(ap.approval.proposal) !== canonical(c.proposal);
    print(`REFUSED: the approval's fingerprint does not match what would be applied now. ${proposalChanged ? 'The proposal changed after it was approved.' : 'The second opinion or the fixed steps changed after approval.'} Approve again with node upkeep/approve.mjs ${opt.part}.`);
    return finish(12);
  }
  if (c.so.verdict !== 'pass') { print('REFUSED: the second opinion rejected this change.'); return finish(13); }
  if (c.steps.offered === false) { print(`REFUSED: ${c.steps.notOfferedWhy}`); return finish(14); }
  if (!c.line || c.line.version !== c.proposal.from) { print(`REFUSED: the manifest says ${opt.part} is ${c.line?.version ?? 'not set'}, not ${c.proposal.from}. Something changed since the proposal.`); return finish(15); }
  const mode = opt.real ? 'real' : 'simulate';
  print(`Applying ${opt.part} ${c.proposal.from} -> ${c.proposal.to} (${mode === 'real' ? 'REAL' : 'SIMULATED: nothing on the machine is touched'}). Approval ${ap.file.replace(/\\/g, '/').split('/').pop()}, fingerprint ${c.fingerprint}.`);

  const inspect = deps.inspect || (label => runInspector(label, P.log, { distro: opt.distro }));
  const runner = deps.runner || makeRunner({ distro: opt.distro });
  const record = { when: now.toISOString(), part: opt.part, from: c.proposal.from, to: c.proposal.to, mode, approval: ap.file.replace(/\\/g, '/').split('/').pop(), fingerprint: c.fingerprint, previousLine: c.line, newLine: null, snapshot: null, steps: [], outcome: null, wayBack: null };

  // ---- 2. before --------------------------------------------------------------------------------
  const before = await inspect('before');
  if (!before) { print('REFUSED: the Inspector gave no "before" report, so a change could not be judged afterwards.'); record.outcome = 'refused-no-before-report'; return finish(16, record); }

  const values = { distro: opt.distro, version: c.proposal.to };
  if (c.kind === 'host') return host();
  return agent();

  // ---- 3a. host parts: snapshot, then the owner runs each step ------------------------------------
  async function host() {
    const snap = c.steps.snapshot;
    const rehearsed = existsSync(join(P.records, 'rehearsal-snapshot.json'));
    if (mode === 'real' && !rehearsed) { print('REFUSED: the snapshot way back has not been shown working on a copy (no upkeep/records/rehearsal-snapshot.json). Run without --real to see every step.'); record.outcome = 'refused-not-rehearsed'; return finish(17, record); }
    if (!opt.snapshotDir || !PLACEHOLDERS.installDir.test(opt.snapshotDir)) { print('REFUSED: choose where the snapshot goes with --snapshot-dir, a folder on a drive with room (for example D:\\upkeep-snapshots).'); record.outcome = 'refused-no-snapshot-dir'; return finish(18, record); }
    values.snapshotFile = `${opt.snapshotDir.replace(/\\$/, '')}\\${opt.distro}-${today(now)}-before-${opt.part}-${c.proposal.to}.tar`;
    print('', '---- The snapshot (taken by this script; it stops the whole Linux side) ----', snap.about);
    const space = deps.disk ? await deps.disk(opt.snapshotDir, opt.distro) : diskSpace(opt.snapshotDir);
    if (!space || !Number.isFinite(space.free) || !Number.isFinite(space.need)) { print('REFUSED: the free space on the chosen drive, or the size of the distribution, could not be read.'); record.outcome = 'refused-free-space-unknown'; return finish(19, record); }
    print(`Free space on the chosen drive: ${(space.free / 1e9).toFixed(1)} GB. The distribution uses about ${(space.need / 1e9).toFixed(1)} GB; at least ${(1.5 * space.need / 1e9).toFixed(1)} GB is needed.`);
    if (space.free < 1.5 * space.need) { print('REFUSED: not enough free space for the snapshot. Choose another drive with --snapshot-dir.'); record.outcome = 'refused-free-space'; return finish(20, record); }
    snap.take.forEach((st, i) => print(...explainStep(st, fill(st.argv, values), i + 1, snap.take.length)));
    if (mode === 'simulate') {
      print('   SIMULATED: the snapshot was not taken.');
      record.snapshot = { simulated: true, file: values.snapshotFile };
    } else {
      for (const st of snap.take) {
        const r = runner.windows(fill(st.argv, values));
        record.steps.push({ id: `snapshot:${st.id}`, ran: true, code: r.code });
        if (r.code !== 0) { print(`REFUSED: the snapshot step ${st.id} failed (exit ${r.code}). Nothing was changed.`); record.outcome = 'snapshot-failed'; return finish(21, record); }
      }
      const exists = deps.fileInfo ? await deps.fileInfo(values.snapshotFile) : existsSync(values.snapshotFile) ? { size: statSync(values.snapshotFile).size, sha256: await hashFile(values.snapshotFile) } : null;
      if (!exists || !exists.size) { print('REFUSED: the snapshot file is missing or empty. Nothing was changed.'); record.outcome = 'snapshot-missing'; return finish(22, record); }
      record.snapshot = { file: values.snapshotFile, size: exists.size, sha256: exists.sha256 };
      print(`Snapshot taken: ${exists.size} bytes, SHA-256 ${exists.sha256}.`);
    }

    print('', '---- Your steps. Run each one yourself, in a terminal on the Linux side. This script runs none of them. ----');
    const ownerFills = ['aptVersion'];
    for (const [i, st] of c.steps.steps.entries()) {
      print(...explainStep(st, fill(st.argv, values, ownerFills), i + 1, c.steps.steps.length));
      if (st.argv.some(w => w.includes('{aptVersion}'))) print('   {aptVersion}: type the exact version string you copied in the step before.');
      const typed = await ask(`   Type "done ${st.id}" when you have run it, or "stop": `);
      const ok = typeof typed === 'string' && typed.trim() === `done ${st.id}`;
      record.steps.push({ id: st.id, ran: false, ownerSaid: ok ? 'done' : 'stopped' });
      if (!ok) {
        print('', `Stopped at step ${st.id}. Nothing more is asked.`);
        record.outcome = 'stopped-by-owner';
        record.wayBack = wayBackText();
        print(record.wayBack);
        return finish(23, record);
      }
    }
    return judge();
  }

  // ---- 3b. agent parts: the new room is built beside the running one ------------------------------
  async function agent() {
    const imageLine = c.manifest.components.find(x => x.part === 'agent-image');
    values.oldRoom = c.line.room;
    values.room = opt.room || `${c.line.room || 'agent'}-${today(now).replace(/-/g, '')}`;
    if (!PLACEHOLDERS.room.test(values.room) || values.room === values.oldRoom) { print('REFUSED: the new room needs a name different from the running one (--room).'); record.outcome = 'refused-room-name'; return finish(24, record); }
    values.image = c.proposal.part === 'agent-image' ? `${imageLine?.source}@${c.proposal.to}` : `${imageLine?.source}@${imageLine?.version}`;
    // The policy file: for a policy change, the approved file; otherwise the reviewed file whose
    // SHA-256 is the agent-policy line's version. Both live outside the room, in upkeep/policy/.
    const policyLine = c.manifest.components.find(x => x.part === 'agent-policy');
    const wantPolicy = c.proposal.part === 'agent-policy' ? c.proposal.to : policyLine?.version;
    const policyName = existsSync(P.policyDir) ? readdirSync(P.policyDir).find(n => /\.ya?ml$/.test(n) && `sha256:${sha256(readFileSync(join(P.policyDir, n)))}` === wantPolicy) : undefined;
    values.policyFile = deps.policyFileWsl || (policyName ? wslPath(join(P.policyDir, policyName)) : undefined);
    record.room = { old: values.oldRoom, new: values.room };
    print('', `---- The old room (${values.oldRoom}) keeps running and is not touched. The new room (${values.room}) is built beside it. ----`);
    for (const [i, st] of c.steps.steps.entries()) {
      let argvFilled;
      try { argvFilled = fill(st.argv, values); } catch (e) { print(`REFUSED: ${e.message}. Nothing was changed.`); record.outcome = 'refused-placeholder'; return finish(25, record); }
      print(...explainStep(st, argvFilled, i + 1, c.steps.steps.length));
      if (mode === 'simulate') { print('   SIMULATED: not run.'); record.steps.push({ id: st.id, ran: false, simulated: true }); continue; }
      const r = runner.wsl(argvFilled);
      print(`   exit ${r.code}${r.stdout ? `\n   ${String(r.stdout).trim().split('\n').slice(0, 20).join('\n   ')}` : ''}`);
      record.steps.push({ id: st.id, ran: true, code: r.code });
      if (r.code !== 0) {
        print(`Step ${st.id} failed. The new room is not switched in; the old room is still running.`);
        runAll(c.steps.afterFail || []);
        record.outcome = 'step-failed';
        return finish(26, record);
      }
    }
    if (mode === 'simulate') { print('', 'SIMULATED: no room was built, the manifest is unchanged.'); record.outcome = 'simulated'; return finish(0, record); }
    return judge();
  }

  function runAll(list) {
    for (const st of list) {
      const a = fill(st.argv, values);
      print(...explainStep(st, a, 1, 1));
      if (mode === 'simulate') { print('   SIMULATED: not run.'); continue; }
      const r = runner.wsl(a);
      record.steps.push({ id: st.id, ran: true, code: r.code });
      print(`   exit ${r.code}`);
    }
  }

  function wayBackText() {
    if (c.kind === 'host') return [
      '', 'THE WAY BACK',
      `OpenShell's own: ${c.steps.wayBack.openshell} (${c.steps.wayBack.rows.join(', ')})`,
      `Ours: ${c.steps.wayBack.ours}`,
      `Run: node upkeep/go-back.mjs ${opt.part}   It restores the previous manifest line and explains the import of the snapshot (${record.snapshot?.file || 'the snapshot file'}) step by step.`,
    ].join('\n');
    return ['', 'THE WAY BACK', `The old room ${values.oldRoom} was never changed. ${c.steps.wayBack.ours}`, `If the new room was switched in: node upkeep/go-back.mjs ${opt.part}`].join('\n');
  }

  // ---- 4 and 5. inspect, then keep or go back ------------------------------------------------------
  async function judge() {
    if (mode === 'simulate') { print('', 'SIMULATED: the Inspector is not run again and the manifest is unchanged.'); record.outcome = 'simulated'; return finish(0, record); }
    const after = await inspect('after');
    const worse = compareReports(before, after, { part: opt.part, to: c.proposal.to });
    record.inspection = { worse };
    if (worse.length) {
      print('', 'THE INSPECTION AFTER THE CHANGE FAILED. The change is NOT kept:', ...worse.map(w => `   - ${w}`));
      if (c.kind === 'agent') { print(`The new room is not switched in; the old room ${values.oldRoom} is still the one in use.`); runAll(c.steps.afterFail || []); }
      record.outcome = 'inspection-failed';
      record.wayBack = wayBackText();
      print(record.wayBack);
      return finish(27, record);
    }
    if (c.kind === 'agent') runAll(c.steps.afterPass || []);
    const newLine = { ...c.line, version: c.proposal.to, seen: today(now), evidence: `upkeep/approvals/${record.approval}`, note: `changed by Upkeep from ${c.proposal.from}; the Inspector found nothing worse` };
    if (c.kind === 'agent') newLine.room = values.room;
    const m = { ...c.manifest, components: c.manifest.components.map(x => (x.part === opt.part ? newLine : x)) };
    guardedWrite(P.manifest, manifestText(m));
    record.newLine = newLine;
    record.outcome = 'kept';
    print('', `Kept. The manifest line for ${opt.part} now says ${c.proposal.to}. The previous line is in the apply record; node upkeep/go-back.mjs ${opt.part} restores it.`);
    return finish(0, record);
  }
}

// Free space on the chosen drive, and the size the distribution's disk file takes (an over-estimate
// of the export). Reads only.
function diskSpace(dir) {
  try {
    const s = statfsSync(dir);
    const base = join(process.env.LOCALAPPDATA || '', 'wsl');
    let need = NaN;
    if (existsSync(base)) {
      for (const d of readdirSync(base)) { const f = join(base, d, 'ext4.vhdx'); if (existsSync(f)) need = Math.max(Number.isFinite(need) ? need : 0, statSync(f).size); }
    }
    return { free: s.bavail * s.bsize, need };
  } catch { return null; }
}

const wslPath = p => (/^[A-Za-z]:/.test(p) ? `/mnt/${p[0].toLowerCase()}${p.slice(2).replace(/\\/g, '/')}` : p);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); });
}
