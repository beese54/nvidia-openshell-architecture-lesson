#!/usr/bin/env node
// Goes back from the last applied change to a part, and restores the previous manifest line from
// the apply record.
//   Host parts: explains, step by step and word by word, how to import the snapshot taken before
//   the change, and waits for you to say you ran each step. It runs none of them. This way back is
//   OUR design, not OpenShell's: OpenShell documents no way back for host parts or for its own
//   binaries (see each steps file, "wayBack"), and it is not offered for a real change until it has
//   been shown working once on a copy.
//   Agent parts: starts the old room again (it was stopped, never deleted) and stops the new one.
//
//   node upkeep/go-back.mjs <part> [--real] [--distro Ubuntu] [--install-dir D:\wsl\Ubuntu-restored]

import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PARTS, PLACEHOLDERS, canonical, fill, guardedWrite, lineOf, manifestText, paths, readManifest, readSteps, scrubLines, today } from './lib/common.mjs';
import { askOwner, latestApply } from './lib/change.mjs';
import { makeRunner } from './lib/run.mjs';

export async function main(argv, deps = {}) {
  const P = paths(deps.base);
  const lines = [];
  const print = (...ss) => { for (const s of ss) { lines.push(s); (deps.print || console.log)(s); } };
  const ask = deps.ask || askOwner;
  const now = deps.now ? deps.now() : new Date();
  const opt = { part: null, real: false, distro: 'Ubuntu', installDir: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--real') opt.real = true;
    else if (a === '--distro') opt.distro = argv[++i];
    else if (a === '--install-dir') opt.installDir = argv[++i];
    else if (!opt.part && !a.startsWith('--')) opt.part = a;
    else { print(`unknown argument: ${String(a).slice(0, 40)}`); return 2; }
  }
  const finish = (code, record) => {
    const day = today(now);
    if (record) {
      let name = `${day}-${opt.part}-goback.json`;
      for (let n = 2; existsSync(join(P.records, name)); n++) name = `${day}-${opt.part}-goback-${n}.json`;
      guardedWrite(join(P.records, name), JSON.stringify(record, null, 1) + '\n');
    }
    if (PARTS[opt.part]) guardedWrite(join(P.log, `${day}-${opt.part}-goback.log`), scrubLines(lines.join('\n')) + '\n');
    return code;
  };
  if (!PARTS[opt.part]) { print('Usage: node upkeep/go-back.mjs <part>'); return 2; }

  const last = latestApply(opt.part, P);
  if (!last) { print(`Nothing to go back from: there is no apply record for ${opt.part}.`); return finish(30); }
  const rec = last.record;
  const steps = readSteps(opt.part, P.steps);
  const manifest = readManifest(P.manifest);
  const current = lineOf(manifest, opt.part);
  const kept = rec.outcome === 'kept';
  if (kept && canonical(current) !== canonical(rec.newLine)) {
    print(`REFUSED: the manifest line for ${opt.part} has changed since the apply recorded in ${last.file.replace(/\\/g, '/').split('/').pop()}. Restoring the older line would hide that change; look at git history first.`);
    return finish(31);
  }
  const mode = opt.real ? 'real' : 'simulate';
  const record = { when: now.toISOString(), part: opt.part, mode, from: rec.to, backTo: rec.from, applyRecord: last.file.replace(/\\/g, '/').split('/').pop(), restoredLine: null, steps: [], outcome: null };
  print(`Going back on ${opt.part}: ${rec.to} -> ${rec.from} (${mode === 'real' ? 'REAL' : 'SIMULATED'}). Apply outcome was "${rec.outcome}".`);
  print(`OpenShell's own way back: ${steps.wayBack.openshell} (${steps.wayBack.rows.join(', ')})`);
  print(`Ours: ${steps.wayBack.ours}`);

  const values = { distro: opt.distro };
  if (PARTS[opt.part].kind === 'host') {
    const snap = steps.snapshot;
    if (!rec.snapshot || rec.snapshot.simulated) print('', 'NOTE: the snapshot for this change was only simulated, so there is no file to import. The steps are shown as they would be.');
    values.snapshotFile = rec.snapshot?.file;
    values.installDir = opt.installDir || (rec.snapshot?.file ? rec.snapshot.file.replace(/\\[^\\]+$/, `\\${opt.distro}-restored`) : undefined);
    if (!PLACEHOLDERS.snapshotFile.test(values.snapshotFile || '') || !PLACEHOLDERS.installDir.test(values.installDir || '')) { print('REFUSED: the snapshot file or the folder for the restored copy is missing or not a plain Windows path (--install-dir).'); record.outcome = 'refused-paths'; return finish(32, record); }
    if (rec.snapshot?.sha256) print(`Before you import, check the file is the one taken: in PowerShell, Get-FileHash "${values.snapshotFile}" must print SHA-256 ${rec.snapshot.sha256}.`);
    print('', '---- Your steps. Run each one yourself, in PowerShell on Windows. This script runs none of them. ----');
    for (const [i, st] of snap.restore.entries()) {
      const a = fill(st.argv, values);
      print('', `Step ${i + 1} of ${snap.restore.length} [${st.id}]`, `   ${a.join(' ')}`, ...st.argv.map((w, k) => `      ${a[k]}  =  ${st.explain[w]}`), `   Why: ${st.why}`);
      if (st.id === 'remove-changed') { print('   This last step is for later, when you are sure. It is not asked for now.'); record.steps.push({ id: st.id, ownerSaid: 'later' }); continue; }
      const typed = await ask(`   Type "done ${st.id}" when you have run it, or "stop": `);
      const ok = typeof typed === 'string' && typed.trim() === `done ${st.id}`;
      record.steps.push({ id: st.id, ownerSaid: ok ? 'done' : 'stopped' });
      if (!ok) { print('', `Stopped at ${st.id}. The manifest is not changed.`); record.outcome = 'stopped-by-owner'; return finish(33, record); }
    }
  } else {
    values.oldRoom = rec.room?.old;
    values.room = rec.room?.new;
    const runner = deps.runner || makeRunner({ distro: opt.distro });
    for (const st of steps.goBack || []) {
      let a;
      try { a = fill(st.argv, values); } catch (e) { print(`REFUSED: ${e.message}.`); record.outcome = 'refused-placeholder'; return finish(34, record); }
      print('', `[${st.id}] ${a.join(' ')}`, ...st.argv.map((w, k) => `      ${a[k]}  =  ${st.explain[w]}`), `   Why: ${st.why}`);
      if (mode === 'simulate') { print('   SIMULATED: not run.'); record.steps.push({ id: st.id, ran: false }); continue; }
      const r = runner.wsl(a);
      record.steps.push({ id: st.id, ran: true, code: r.code });
      print(`   exit ${r.code}`);
      if (r.code !== 0) { print(`Step ${st.id} failed. The manifest is not changed.`); record.outcome = 'step-failed'; return finish(35, record); }
    }
  }

  if (mode === 'simulate') { print('', 'SIMULATED: the manifest is unchanged.'); record.outcome = 'simulated'; return finish(0, record); }
  if (!kept) { print('', `The change was never kept (${rec.outcome}), so the manifest still has the previous line; nothing to restore there.`); record.outcome = 'nothing-to-restore'; return finish(0, record); }
  const m = { ...manifest, components: manifest.components.map(x => (x.part === opt.part ? rec.previousLine : x)) };
  guardedWrite(P.manifest, manifestText(m));
  record.restoredLine = rec.previousLine;
  record.outcome = 'restored';
  print('', `Restored the previous manifest line: ${opt.part} ${rec.previousLine.version}.`);
  return finish(0, record);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); });
}
